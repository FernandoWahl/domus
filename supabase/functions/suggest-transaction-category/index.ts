import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { buildCategoryHints, loadCategoryExamples, resolveCategory, suggestCategoriesForBatch, type Category } from '../_shared/ai-categorize.ts'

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
  } catch (err) {
    console.error('Erro em suggest-transaction-category:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
