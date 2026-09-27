import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { normalize, resolveBrandLabel, suggestEstoqueCategoriesForBatch } from '../_shared/ai-estoque.ts'

// Sugere categoria por IA pra 1 item de estoque — botão "IA" ao lado do
// CategoryPicker em ItemModal.vue, mesmo espírito de suggest-transaction-category
// (1 chamada por clique, ação manual opt-in). Prompt/batch reusados de
// _shared/ai-estoque.ts (mesmo motor da versão em lote, categorize-pending-
// estoque-items), só que com 1 item só.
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
  } catch (err) {
    console.error('Erro em suggest-estoque-item-category:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
