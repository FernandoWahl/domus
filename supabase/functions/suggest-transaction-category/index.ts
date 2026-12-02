import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { buildCategoryHints, loadCategoryExamples, resolveCategory, suggestCategoriesForBatch, type Category } from '../_shared/ai-categorize.ts'
import { serveWorkspaceMember, jsonResponse, corsHeaders } from '../_shared/workspace-member-handler.ts'

// Sugere categoria por IA pra 1 transação avulsa — botão "IA" por linha na
// tabela de preview do import (Import.vue), pra quando o usuário quer só
// aquela linha categorizada em vez de esperar a categorização automática em
// lote da validate (que já roda sozinha até AI_CATEGORIZE_IMPORT_ROW_LIMIT).
// Deliberadamente 1 chamada por clique — é ação manual, opt-in, baixo volume
// por natureza (usuário clicando linha a linha), diferente das rotinas em
// lote (import automático, categorize-pending-transactions).
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members.

serveWorkspaceMember('suggest-transaction-category', async ({ supabase: supabaseClient, workspaceId, body }) => {
  const description = (body.description ?? '').toString()
  const amount = Number(body.amount) || 0
  const type = body.type === 'income' ? 'income' : 'expense'
  const notes = (body.notes ?? '').toString()

  if (!description) {
    return jsonResponse({ error: 'description é obrigatório' }, 400)
  }


  const { data: categories } = await supabaseClient
    .from('categories_resolved')
    .select('id, name, type, ai_instructions, system_key')
    .eq('workspace_id', workspaceId).eq('is_hidden', false)

  const ai = await getWorkspaceAi(workspaceId)
  if (!ai.configured('classification')) {
    return notConfiguredResponse(corsHeaders)
  }

  const categoryHints = buildCategoryHints(categories ?? [])
  if (categoryHints.length === 0) {
    return jsonResponse({ categoryId: null, categoryName: null })
  }

  const suggestions = await suggestCategoriesForBatch(
    [{ rowNumber: 1, description, amount, type, notes }],
    categoryHints,
    ai,
    'suggest-transaction-category',
    await loadCategoryExamples(supabaseClient, workspaceId),
  )

  const suggestedName = suggestions.get(1)
  if (!suggestedName) {
    return jsonResponse({ categoryId: null, categoryName: null })
  }

  const resolved = resolveCategory(suggestedName, type, (categories ?? []) as Category[])
  if (!resolved.category) {
    return jsonResponse({ categoryId: null, categoryName: null })
  }

  return jsonResponse({ categoryId: resolved.category.id, categoryName: resolved.category.name })
})
