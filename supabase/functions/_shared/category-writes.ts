// Escrita em categoria respeitando a personalização por workspace
// (migration 20260926050000_category_overrides.sql):
//   - categoria própria do workspace → update direto em `categories`;
//   - categoria padrão (global) → upsert em `category_overrides` (só os campos
//     alterados; o resto continua vindo da global);
//   - categoria de outro workspace → erro (nunca grava).
// Categoria de sistema (system_key) não pode ser renomeada nem ocultada — o
// trigger do banco também barra, aqui só dá a mensagem antes.
//
// Usado pelo Cato (renomear/apagar categoria) e pela IA de cadastros
// (enrich-catalog: descrições e cores). Client service_role: o filtro de
// workspace é responsabilidade daqui.

export interface CategoryChanges {
  name?: string
  color?: string
  icon_slug?: string | null
  is_essential?: boolean
  ai_instructions?: string | null
}

export interface CategoryRef {
  id: string
  workspace_id: string | null
  system_key: string | null
}

// deno-lint-ignore no-explicit-any
type Supabase = any

export async function loadCategoryRef(supabase: Supabase, categoryId: string): Promise<CategoryRef> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, workspace_id, system_key')
    .eq('id', categoryId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Categoria não encontrada.')
  return data as CategoryRef
}

function assertVisible(ref: CategoryRef, workspaceId: string) {
  if (ref.workspace_id !== null && ref.workspace_id !== workspaceId) {
    throw new Error('Categoria não encontrada neste espaço.')
  }
}

export async function saveCategoryChanges(
  supabase: Supabase,
  workspaceId: string,
  categoryId: string,
  changes: CategoryChanges,
): Promise<'own' | 'override'> {
  const ref = await loadCategoryRef(supabase, categoryId)
  assertVisible(ref, workspaceId)
  if (ref.system_key && changes.name !== undefined) {
    throw new Error('Categoria de sistema não pode ser renomeada.')
  }

  if (ref.workspace_id === workspaceId) {
    const { error } = await supabase.from('categories').update(changes).eq('id', categoryId).eq('workspace_id', workspaceId)
    if (error) throw new Error(error.message)
    return 'own'
  }

  const { error } = await supabase
    .from('category_overrides')
    .upsert({ workspace_id: workspaceId, category_id: categoryId, ...changes }, { onConflict: 'workspace_id,category_id' })
  if (error) throw new Error(error.message)
  return 'override'
}

// "Excluir" categoria padrão = ocultar só neste workspace (reversível).
export async function hideGlobalCategory(supabase: Supabase, workspaceId: string, categoryId: string): Promise<void> {
  const ref = await loadCategoryRef(supabase, categoryId)
  assertVisible(ref, workspaceId)
  if (ref.workspace_id !== null) throw new Error('Só categorias padrão podem ser ocultadas — categorias próprias são apagadas.')
  if (ref.system_key) throw new Error('Categoria de sistema não pode ser ocultada.')
  const { error } = await supabase
    .from('category_overrides')
    .upsert({ workspace_id: workspaceId, category_id: categoryId, hidden_at: new Date().toISOString() }, { onConflict: 'workspace_id,category_id' })
  if (error) throw new Error(error.message)
}
