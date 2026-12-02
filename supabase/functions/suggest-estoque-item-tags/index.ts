import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { resolveBrandLabel, resolveOrCreateTags, suggestEstoqueTagsForBatch, type NewTagBudget, type Tag } from '../_shared/ai-estoque.ts'
import { serveWorkspaceMember, jsonResponse, corsHeaders } from '../_shared/workspace-member-handler.ts'

// Sugere tags por IA pra 1 item de estoque — botão "IA" ao lado do
// TagMultiSelect em ItemModal.vue, mesmo espírito de suggest-transaction-tags.
// Prompt/batch reusados de _shared/ai-estoque.ts (mesmo motor da versão em
// lote, suggest-tags-pending-estoque-items), só que com 1 item só.
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members.

serveWorkspaceMember('suggest-estoque-item-tags', async ({ supabase: supabaseClient, workspaceId, body }) => {
  const name = (body.name ?? '').toString().trim()
  const brand = (body.brand ?? '').toString().trim()
  const notes = (body.notes ?? '').toString().trim()

  if (!name) return jsonResponse({ error: 'name é obrigatório' }, 400)


  const { data: tags } = await supabaseClient
    .from('tags')
    .select('id, name, ai_instructions')
    .eq('workspace_id', workspaceId)
  const tagList: (Tag & { ai_instructions?: string | null })[] = tags ?? []

  const ai = await getWorkspaceAi(workspaceId)
  if (!ai.configured('classification')) return notConfiguredResponse(corsHeaders)

  const tagHints = tagList.map((t) => ({ name: t.name, aiInstructions: t.ai_instructions }))
  const suggestions = await suggestEstoqueTagsForBatch(
    [{ rowNumber: 1, id: 'single', name, brand: await resolveBrandLabel(supabaseClient, workspaceId, brand), notes }],
    tagHints,
    ai,
    workspaceId,
    'suggest-estoque-item-tags',
  )

  const suggestedNames = suggestions.get(1)
  if (!suggestedNames?.length) return jsonResponse({ tags: [] })

  // 1 clique manual — orçamento pequeno (no máximo 2 tags novas por
  // sugestão) já é suficiente, evita a IA criar uma lista inteira de tags
  // de uma vez só num item.
  const newTagBudget: NewTagBudget = { remaining: 2 }
  const resolved = await resolveOrCreateTags(supabaseClient, workspaceId, suggestedNames, tagList, newTagBudget)

  return jsonResponse({ tags: resolved })
})
