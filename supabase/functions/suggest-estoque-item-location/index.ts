import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { normalize, resolveBrandLabel, suggestEstoqueLocationForBatch } from '../_shared/ai-estoque.ts'
import { serveWorkspaceMember, jsonResponse, corsHeaders } from '../_shared/workspace-member-handler.ts'

// Sugere localização por IA pra 1 item de estoque — mesmo espírito de
// suggest-estoque-item-category (1 chamada por clique/scan, ação opt-in).
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members.

serveWorkspaceMember('suggest-estoque-item-location', async ({ supabase: supabaseClient, workspaceId, body }) => {
  const name = (body.name ?? '').toString().trim()
  const brand = (body.brand ?? '').toString().trim()
  const notes = (body.notes ?? '').toString().trim()

  if (!name) return jsonResponse({ error: 'name é obrigatório' }, 400)


  const { data: locations } = await supabaseClient
    .from('estoque_locations')
    .select('id, name, ai_instructions')
    .eq('workspace_id', workspaceId)

  const locationList = locations ?? []
  if (locationList.length === 0) return jsonResponse({ locationId: null, locationName: null })

  const ai = await getWorkspaceAi(workspaceId)
  if (!ai.configured('classification')) return notConfiguredResponse(corsHeaders)

  const locationHints = locationList.map((l) => ({ name: l.name, aiInstructions: l.ai_instructions }))
  const suggestions = await suggestEstoqueLocationForBatch(
    [{ rowNumber: 1, id: 'single', name, brand: await resolveBrandLabel(supabaseClient, workspaceId, brand), notes }],
    locationHints,
    ai,
    workspaceId,
    'suggest-estoque-item-location',
  )

  const suggestedName = suggestions.get(1)
  if (!suggestedName) return jsonResponse({ locationId: null, locationName: null })

  const match = locationList.find((l) => normalize(l.name) === normalize(suggestedName))
  if (!match) return jsonResponse({ locationId: null, locationName: null })

  return jsonResponse({ locationId: match.id, locationName: match.name })
})
