import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { resolveOrCreateTags, suggestTagsForRows, type NewTagBudget } from '../_shared/ai-tags.ts'
import { serveWorkspaceMember, jsonResponse, corsHeaders } from '../_shared/workspace-member-handler.ts'

// Sugere tags por IA pra 1 transação avulsa — botão "IA" por linha na coluna
// de Tags do preview do import (Import.vue), mesmo espírito de
// suggest-transaction-category (1 chamada por clique, ação manual opt-in).
// Diferente de categoria: se nada da lista encaixar, pode CRIAR uma tag nova
// (ver resolveOrCreateTags em _shared/ai-tags.ts).
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members.

serveWorkspaceMember('suggest-transaction-tags', async ({ supabase: supabaseClient, workspaceId, body }) => {
  const description = (body.description ?? '').toString()
  const amount = Number(body.amount) || 0
  const type = body.type === 'income' ? 'income' : 'expense'
  const notes = (body.notes ?? '').toString()

  if (!description) {
    return jsonResponse({ error: 'description é obrigatório' }, 400)
  }


  const { data: tags } = await supabaseClient
    .from('tags')
    .select('id, name, ai_instructions')
    .eq('workspace_id', workspaceId)
  const tagList = tags ?? []

  const ai = await getWorkspaceAi(workspaceId)
  if (!ai.configured('classification')) {
    return notConfiguredResponse(corsHeaders)
  }

  const tagHints = tagList.map((t) => ({ name: t.name, aiInstructions: t.ai_instructions }))

  const suggestions = await suggestTagsForRows(
    [{ rowNumber: 1, description, amount, type, notes }],
    tagHints,
    ai,
    'suggest-transaction-tags',
  )

  const suggestedNames = suggestions.get(1)
  if (!suggestedNames?.length) {
    return jsonResponse({ tags: [] })
  }

  // 1 clique manual — orçamento pequeno (no máximo 2 tags novas por
  // sugestão) já é suficiente, evita a IA criar uma lista inteira de tags
  // de uma vez só numa transação.
  const newTagBudget: NewTagBudget = { remaining: 2 }
  const resolved = await resolveOrCreateTags(supabaseClient, workspaceId, suggestedNames, tagList, newTagBudget)

  return jsonResponse({ tags: resolved })
})
