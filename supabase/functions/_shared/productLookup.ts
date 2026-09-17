// Lookup de produto por EAN — Open Food Facts (OFF), único fornecedor
// (Kodebar foi removido do projeto). Roda server-side (edge function
// estoque-product-lookup + cato-core.ts) em vez de fetch() direto do
// browser porque nem toda fonte libera CORS pra leitura da imagem (ver
// fetch-remote-image) — mantido mesmo só com OFF porque resolve um bug
// real (a foto do OFF às vezes falha do mesmo jeito dependendo do CDN).
//
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClient = any

export interface OffNutrition {
  nutriscore_grade?: string | null
  nova_group?: number | null
  nutriments?: Record<string, unknown> | null
  ingredients_text?: string | null
  allergens_hierarchy?: string[] | null
  labels_tags?: string[] | null
}

export interface NormalizedProduct {
  found: boolean
  source: 'openfoodfacts' | null
  name: string | null
  brand: string | null
  image_url: string | null
  quantity_value: number | null
  quantity_unit: 'g' | 'ml' | null
  categories_tags: string[] | null
  off_nutrition: OffNutrition | null
  product_catalog_id: string | null
}

interface OffResult {
  found: boolean
  name: string | null
  brand: string | null
  image_url: string | null
  quantity_value: number | null
  quantity_unit: 'g' | 'ml' | null
  categories_tags: string[] | null
  off_nutrition: OffNutrition | null
}

async function lookupOff(ean: string): Promise<OffResult> {
  const empty: OffResult = {
    found: false, name: null, brand: null, image_url: null,
    quantity_value: null, quantity_unit: null, categories_tags: null, off_nutrition: null,
  }

  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${ean}.json`)
    const json = await res.json()
    if (json.status !== 1 || !json.product) return empty

    const p = json.product
    const brandName = (p.brands || '').split(',')[0]?.trim() || null
    const quantityUnit = p.product_quantity_unit === 'g' || p.product_quantity_unit === 'ml' ? p.product_quantity_unit : null

    return {
      found: true,
      name: p.product_name || null,
      brand: brandName,
      image_url: p.image_url || null,
      quantity_value: p.product_quantity ?? null,
      quantity_unit: quantityUnit,
      categories_tags: p.categories_tags || null,
      off_nutrition: {
        nutriscore_grade: p.nutriscore_grade ?? null,
        nova_group: p.nova_group ?? null,
        nutriments: p.nutriments ?? null,
        ingredients_text: p.ingredients_text ?? null,
        allergens_hierarchy: p.allergens_hierarchy ?? null,
        labels_tags: p.labels_tags ?? null,
      },
    }
  } catch (err) {
    console.error('Erro ao chamar Open Food Facts:', err)
    return empty
  }
}

// Upsert no cache global product_catalog (select-by-ean → insert se não
// existir) — mesmo padrão hoje duplicado em ItemModal.vue/cato-core.ts,
// centralizado aqui. `createdBy` só faz sentido no caminho autenticado
// (edge function via anon+JWT do usuário); no cato-core.ts (service role,
// sem usuário "logado" na sessão) fica null.
async function upsertProductCatalog(
  supabase: SupabaseClient,
  ean: string,
  data: { name: string | null; brand: string | null; image_url: string | null; quantity_value: number | null; quantity_unit: string | null; categories_tags: string[] | null },
  createdBy: string | null,
): Promise<string | null> {
  const { data: existing } = await supabase.from('product_catalog').select('id').eq('ean', ean).maybeSingle()
  if (existing) return existing.id

  const { data: created, error } = await supabase
    .from('product_catalog')
    .insert({
      ean,
      product_name: data.name,
      brand: data.brand,
      quantity_value: data.quantity_value,
      quantity_unit: data.quantity_unit,
      categories_tags: data.categories_tags,
      image_url: data.image_url,
      created_by: createdBy,
    })
    .select('id')
    .single()

  if (error || !created) return null
  return created.id
}

export async function lookupProduct(
  supabase: SupabaseClient,
  ean: string,
  createdBy: string | null = null,
): Promise<NormalizedProduct> {
  const off = await lookupOff(ean)

  if (!off.found) {
    return {
      found: false, source: null, name: null, brand: null, image_url: null,
      quantity_value: null, quantity_unit: null, categories_tags: null,
      off_nutrition: null, product_catalog_id: null,
    }
  }

  const product_catalog_id = await upsertProductCatalog(
    supabase,
    ean,
    { name: off.name, brand: off.brand, image_url: off.image_url, quantity_value: off.quantity_value, quantity_unit: off.quantity_unit, categories_tags: off.categories_tags },
    createdBy,
  )

  return {
    found: true,
    source: 'openfoodfacts',
    name: off.name,
    brand: off.brand,
    image_url: off.image_url,
    quantity_value: off.quantity_value,
    quantity_unit: off.quantity_unit,
    categories_tags: off.categories_tags,
    off_nutrition: off.off_nutrition,
    product_catalog_id,
  }
}
