import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey, notConfiguredResponse } from '../_shared/openrouter.ts'
import { resolveOrCreateTags, suggestEstoqueTagsForBatch, type NewTagBudget, type Tag } from '../_shared/ai-estoque.ts'

// Sugere tags por IA pra 1 item de estoque — botão "IA" ao lado do
// TagMultiSelect em ItemModal.vue, mesmo espírito de suggest-transaction-tags.
// Prompt/batch reusados de _shared/ai-estoque.ts (mesmo motor da versão em
// lote, suggest-tags-pending-estoque-items), só que com 1 item só.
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

    const { data: tags } = await supabaseClient
      .from('tags')
      .select('id, name, ai_instructions')
      .eq('workspace_id', workspaceId)
    const tagList: (Tag & { ai_instructions?: string | null })[] = tags ?? []

    const openRouterKey = await getWorkspaceOpenRouterKey(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      workspaceId,
    )
    if (!openRouterKey) return notConfiguredResponse(corsHeaders)

    const tagHints = tagList.map((t) => ({ name: t.name, aiInstructions: t.ai_instructions }))
    const suggestions = await suggestEstoqueTagsForBatch(
      [{ rowNumber: 1, id: 'single', name, brand, notes }],
      tagHints,
      openRouterKey,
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
  } catch (err) {
    console.error('Erro em suggest-estoque-item-tags:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
