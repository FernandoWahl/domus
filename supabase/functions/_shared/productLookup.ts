// Lookup de produto por EAN — Kodebar como fonte primária de foto/marca/
// nome (kodebar.korvensistemas.com.br), Open Food Facts (OFF) sempre em
// paralelo como (1) fallback de foto/marca/nome quando o Kodebar não achar
// e (2) única fonte de nutrição (nutriscore/nova/nutrientes/ingredientes/
// alérgenos), que o Kodebar não tem. Usado tanto pela edge function
// estoque-product-lookup (ItemModal.vue, via callEdgeFunction) quanto
// direto pelo cato-core.ts (chat/Telegram, mesmo runtime Deno).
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
  source: 'kodebar' | 'openfoodfacts' | null
  name: string | null
  brand: string | null
  image_url: string | null
  quantity_value: number | null
  quantity_unit: 'g' | 'ml' | null
  categories_tags: string[] | null
  off_nutrition: OffNutrition | null
  product_catalog_id: string | null
}

interface KodebarResult {
  found: boolean
  name: string | null
  brand: string | null
  image_url: string | null
}

// Tenta as chaves em ordem — só pula pra próxima em 429 (cota estourada).
// 200/404/erro de rede encerram a tentativa (não é problema de cota, não
// faz sentido trocar de chave). Sem estado persistido entre chamadas: cada
// request tenta do zero pela ordem da lista em KODEBAR_API_KEYS.
async function lookupKodebar(ean: string): Promise<KodebarResult> {
  const keys = (Deno.env.get('KODEBAR_API_KEYS') ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)

  for (const key of keys) {
    try {
      const res = await fetch(`https://kodebar.korvensistemas.com.br/gtin/lookup?gtin=${ean}`, {
        headers: { 'X-API-Key': key },
      })

      if (res.status === 429) continue // cota dessa chave estourada, tenta a próxima

      if (res.status === 404) return { found: false, name: null, brand: null, image_url: null }

      if (!res.ok) {
        console.error(`Erro Kodebar (${res.status}):`, await res.text())
        return { found: false, name: null, brand: null, image_url: null }
      }

      const data = await res.json()
      return {
        found: true,
        name: data.nome || null,
        brand: data.marca || null,
        image_url: data.thumbnail || null,
      }
    } catch (err) {
      console.error('Erro ao chamar Kodebar:', err)
      return { found: false, name: null, brand: null, image_url: null }
    }
  }

  // Todas as chaves bateram 429 (ou não há nenhuma configurada) — conta
  // como miss silencioso, quem chama cai pro fallback do OFF.
  return { found: false, name: null, brand: null, image_url: null }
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
  const [kodebar, off] = await Promise.all([lookupKodebar(ean), lookupOff(ean)])

  const found = kodebar.found || off.found
  if (!found) {
    return {
      found: false, source: null, name: null, brand: null, image_url: null,
      quantity_value: null, quantity_unit: null, categories_tags: null,
      off_nutrition: null, product_catalog_id: null,
    }
  }

  // Kodebar ganha nome/marca/foto quando achou; OFF só cobre esses três
  // campos no miss do Kodebar. quantity_value/quantity_unit/categories_tags
  // e nutrição vêm sempre do OFF (Kodebar não tem equivalente).
  const name = kodebar.found ? kodebar.name : off.name
  const brand = kodebar.found ? kodebar.brand : off.brand
  const image_url = kodebar.found ? kodebar.image_url : off.image_url
  const source: 'kodebar' | 'openfoodfacts' = kodebar.found ? 'kodebar' : 'openfoodfacts'

  const product_catalog_id = await upsertProductCatalog(
    supabase,
    ean,
    { name, brand, image_url, quantity_value: off.quantity_value, quantity_unit: off.quantity_unit, categories_tags: off.categories_tags },
    createdBy,
  )

  return {
    found: true,
    source,
    name,
    brand,
    image_url,
    quantity_value: off.quantity_value,
    quantity_unit: off.quantity_unit,
    categories_tags: off.categories_tags,
    off_nutrition: off.found ? off.off_nutrition : null,
    product_catalog_id,
  }
}
