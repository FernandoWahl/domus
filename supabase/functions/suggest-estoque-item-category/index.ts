import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { normalize, resolveBrandLabel, suggestEstoqueCategoriesForBatch } from '../_shared/ai-estoque.ts'
import { serveWorkspaceMember, jsonResponse, corsHeaders } from '../_shared/workspace-member-handler.ts'

// Sugere categoria por IA pra 1 item de estoque — botão "IA" ao lado do
// CategoryPicker em ItemModal.vue, mesmo espírito de suggest-transaction-category
// (1 chamada por clique, ação manual opt-in). Prompt/batch reusados de
// _shared/ai-estoque.ts (mesmo motor da versão em lote, categorize-pending-
// estoque-items), só que com 1 item só.
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members.

serveWorkspaceMember('suggest-estoque-item-category', async ({ supabase: supabaseClient, workspaceId, body }) => {
  const name = (body.name ?? '').toString().trim()
  const brand = (body.brand ?? '').toString().trim()
  const notes = (body.notes ?? '').toString().trim()

  if (!name) return jsonResponse({ error: 'name é obrigatório' }, 400)


  const { data: categories } = await supabaseClient
    .from('categories_resolved')
    .select('id, name, ai_instructions')
    .eq('type', 'estoque')
    .eq('workspace_id', workspaceId).eq('is_hidden', false)

  const categoryList = categories ?? []
  if (categoryList.length === 0) return jsonResponse({ categoryId: null, categoryName: null })

  const ai = await getWorkspaceAi(workspaceId)
  if (!ai.configured('classification')) return notConfiguredResponse(corsHeaders)

  const categoryHints = categoryList.map((c) => ({ name: c.name, aiInstructions: c.ai_instructions }))
  const suggestions = await suggestEstoqueCategoriesForBatch(
    [{ rowNumber: 1, id: 'single', name, brand: await resolveBrandLabel(supabaseClient, workspaceId, brand), notes }],
    categoryHints,
    ai,
    workspaceId,
    'suggest-estoque-item-category',
  )

  const suggestedName = suggestions.get(1)
  if (!suggestedName) return jsonResponse({ categoryId: null, categoryName: null })

  const match = categoryList.find((c) => normalize(c.name) === normalize(suggestedName))
  if (!match) return jsonResponse({ categoryId: null, categoryName: null })

  return jsonResponse({ categoryId: match.id, categoryName: match.name })
})
