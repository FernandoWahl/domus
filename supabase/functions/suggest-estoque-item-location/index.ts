import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { normalize, resolveBrandLabel, suggestEstoqueLocationForBatch } from '../_shared/ai-estoque.ts'

// Sugere localização por IA pra 1 item de estoque — mesmo espírito de
// suggest-estoque-item-category (1 chamada por clique/scan, ação opt-in).
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const body = await req.json().catch(() => ({}))
    const workspaceId = body.workspaceId?.toString()
    const name = (body.name ?? '').toString().trim()
    const brand = (body.brand ?? '').toString().trim()
    const notes = (body.notes ?? '').toString().trim()

    if (!workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    if (!name) return jsonResponse({ error: 'name é obrigatório' }, 400)

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)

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
  } catch (err) {
    console.error('Erro em suggest-estoque-item-location:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
