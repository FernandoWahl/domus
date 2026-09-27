// Leitura/gravação dos registros que a IA de cadastros (enrich-catalog)
// enriquece. Tags/localizações/marcas: tabela do próprio workspace.
// Categorias: versão resolvida por workspace (categories_resolved) na leitura
// e category-writes.ts na gravação — categoria padrão vira personalização do
// workspace, nunca altera a global.

import { categoryTypeLabel } from './ai-categorize.ts'
import { isBlank, type CatalogEntity, type CatalogRecordForEnrich } from './ai-catalog-enrich.ts'
import { saveCategoryChanges } from './category-writes.ts'

// deno-lint-ignore no-explicit-any
type Supabase = any

export type EnrichMode = 'descriptions' | 'colors'
export const CATEGORY_TYPES = ['expense', 'income', 'estoque', 'goal'] as const
export type CategoryType = typeof CATEGORY_TYPES[number]

export interface EnrichRecord extends CatalogRecordForEnrich {
  id: string
  color: string
}

function categoryLabel(type: string | null | undefined, systemKey: string | null | undefined): string | null {
  if (type === 'estoque') return 'estoque'
  if (type === 'goal') return 'objetivo'
  return categoryTypeLabel({ type, systemKey })
}

// Candidatos do modo, já indexados. Descrições: só quem está sem instrução.
// Cores: categorias só as principais (subcategoria herda a cor do pai).
export async function loadCatalogRecords(
  supabase: Supabase,
  workspaceId: string,
  entity: CatalogEntity,
  mode: EnrichMode,
  categoryType?: CategoryType,
): Promise<EnrichRecord[]> {
  if (entity !== 'categories') {
    const { data, error } = await supabase
      .from(entity)
      .select('id, name, color, ai_instructions')
      .eq('workspace_id', workspaceId)
      .order('name', { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? [])
      .filter((r: { ai_instructions: string | null }) => mode === 'colors' || isBlank(r.ai_instructions))
      .map((r: { id: string; name: string; color: string | null; ai_instructions: string | null }, index: number) => ({
        index, id: r.id, name: r.name, description: r.ai_instructions, color: (r.color || '').toLowerCase(),
      }))
  }

  if (!categoryType) throw new Error('categoryType é obrigatório para categorias')
  const { data, error } = await supabase
    .from('categories_resolved')
    .select('id, name, color, ai_instructions, parent_id, type, system_key')
    .eq('workspace_id', workspaceId)
    .eq('is_hidden', false)
    .eq('type', categoryType)
    .order('name', { ascending: true })
  if (error) throw new Error(error.message)

  const rows = (data ?? []) as {
    id: string; name: string; color: string | null; ai_instructions: string | null
    parent_id: string | null; type: string; system_key: string | null
  }[]
  const nameById = new Map(rows.map((r) => [r.id, r.name]))
  return rows
    .filter((r) => (mode === 'colors' ? r.parent_id === null : isBlank(r.ai_instructions)))
    .map((r, index) => ({
      index,
      id: r.id,
      name: r.name,
      description: r.ai_instructions,
      color: (r.color || '').toLowerCase(),
      typeLabel: categoryLabel(r.type, r.system_key),
      parentName: r.parent_id ? nameById.get(r.parent_id) ?? null : null,
    }))
}

// true = gravou; false = pulou (descrição preenchida por alguém enquanto a
// IA rodava). Lança em erro de gravação.
export async function saveCatalogRecord(
  supabase: Supabase,
  workspaceId: string,
  entity: CatalogEntity,
  recordId: string,
  mode: EnrichMode,
  value: string,
): Promise<boolean> {
  const changes = mode === 'colors' ? { color: value } : { ai_instructions: value }

  if (entity === 'categories') {
    if (mode === 'descriptions') {
      const { data: current } = await supabase
        .from('categories_resolved')
        .select('ai_instructions')
        .eq('id', recordId)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (!current || !isBlank(current.ai_instructions)) return false
    }
    await saveCategoryChanges(supabase, workspaceId, recordId, changes)
    return true
  }

  let query = supabase.from(entity).update(changes).eq('id', recordId).eq('workspace_id', workspaceId)
  // Descrição: só grava se continuar vazia (usuário pode ter salvo algo
  // enquanto a IA rodava).
  if (mode === 'descriptions') query = query.or('ai_instructions.is.null,ai_instructions.eq.')
  const { data: saved, error } = await query.select('id')
  if (error) throw new Error(error.message)
  return !!saved?.length
}
