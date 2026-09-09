import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey, notConfiguredResponse } from '../_shared/openrouter.ts'
import { resolveOrCreateTags, suggestTagsForRows, type NewTagBudget } from '../_shared/ai-tags.ts'

// Sugere tags por IA pra 1 transação avulsa — botão "IA" por linha na coluna
// de Tags do preview do import (Import.vue), mesmo espírito de
// suggest-transaction-category (1 chamada por clique, ação manual opt-in).
// Diferente de categoria: se nada da lista encaixar, pode CRIAR uma tag nova
// (ver resolveOrCreateTags em _shared/ai-tags.ts).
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
    const description = (body.description ?? '').toString()
    const amount = Number(body.amount) || 0
    const type = body.type === 'income' ? 'income' : 'expense'
    const notes = (body.notes ?? '').toString()

    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    }
    if (!description) {
      return jsonResponse({ error: 'description é obrigatório' }, 400)
    }

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    const { data: tags } = await supabaseClient
      .from('tags')
      .select('id, name, ai_instructions')
      .eq('workspace_id', workspaceId)
    const tagList = tags ?? []

    const openRouterKey = await getWorkspaceOpenRouterKey(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      workspaceId,
    )
    if (!openRouterKey) {
      return notConfiguredResponse(corsHeaders)
    }

    const tagHints = tagList.map((t) => ({ name: t.name, aiInstructions: t.ai_instructions }))

    const suggestions = await suggestTagsForRows(
      [{ rowNumber: 1, description, amount, type, notes }],
      tagHints,
      openRouterKey,
      workspaceId,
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
  } catch (err) {
    console.error('Erro em suggest-transaction-tags:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
