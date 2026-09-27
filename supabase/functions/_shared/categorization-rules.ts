// Acesso a dados + chamada de IA da tela de Regras, compartilhado entre a
// edge function categorization-rules-ai e o Cato (propose_create_rule).
// Prompt/parse ficam em categorization-rules-ai.ts (puro).

import { aiChat, type WorkspaceAi } from './ai-client.ts'
import { buildTextPrompt, parseTextRule, TEXT_SCHEMA, type CategoryOption, type RuleDraft } from './categorization-rules-ai.ts'

// deno-lint-ignore no-explicit-any
type Supabase = any

export async function askRuleAi(ai: WorkspaceAi, source: string, prompt: string, schema: Record<string, unknown>): Promise<string | null> {
  const result = await aiChat(ai, 'classification', {
    messages: [{ role: 'user', content: prompt }],
    temperature: 0,
    response_format: { type: 'json_schema', json_schema: schema },
  }, { source, title: 'Domus Regras' })
  if (!result.ok) {
    console.error(`Erro IA ${source} (${result.status}):`, result.error)
    return null
  }
  return result.data?.choices?.[0]?.message?.content ?? null
}

// Categorias visíveis de receita/despesa, com o nome do pai (pro rótulo).
// "Ajuste de Saldo" nunca é destino de regra.
export async function loadRuleCategories(supabase: Supabase, workspaceId: string): Promise<CategoryOption[]> {
  const { data, error } = await supabase
    .from('categories_resolved')
    .select('id, name, type, parent_id, system_key')
    .eq('workspace_id', workspaceId)
    .eq('is_hidden', false)
    .in('type', ['income', 'expense', 'both'])
    .order('name')
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as { id: string; name: string; type: string; parent_id: string | null; system_key: string | null }[]
  const nameById = new Map(rows.map((r) => [r.id, r.name]))
  return rows
    .filter((r) => !r.system_key?.startsWith('balance_adjust'))
    .map((r) => ({ id: r.id, name: r.name, type: r.type, system_key: r.system_key, parent_name: r.parent_id ? nameById.get(r.parent_id) ?? null : null }))
}

// Pedido em linguagem natural → rascunho de regra (ou null se a IA não entendeu).
export async function ruleDraftFromText(supabase: Supabase, ai: WorkspaceAi, workspaceId: string, text: string, source: string): Promise<RuleDraft | null> {
  const categories = await loadRuleCategories(supabase, workspaceId)
  const { data: tags } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId).order('name')
  const tagList = (tags ?? []) as { id: string; name: string }[]
  const content = await askRuleAi(ai, source, buildTextPrompt(text, categories, tagList.map((t) => t.name)), TEXT_SCHEMA)
  return parseTextRule(content, categories, tagList)
}

export const MATCH_TYPE_LABELS: Record<string, string> = {
  contains: 'contém',
  starts_with: 'começa com',
  equals: 'é igual a',
}
