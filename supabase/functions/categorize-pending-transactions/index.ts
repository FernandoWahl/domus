import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { buildCategoryHints, loadCategoryExamples, resolveCategory, suggestCategoriesForRows, type Category } from '../_shared/ai-categorize.ts'
import { canWriteFinance, isOwnerRole, VIEWER_DENIED } from '../_shared/cato-roles.ts'

// Categoriza por IA, em lote, TODAS as transações pendentes (category_id
// null) do workspace — não só as recém-importadas. Mesma lógica/prompt do
// import-transactions (_shared/ai-categorize.ts), reusada aqui.
//
// Segurança: mesmo padrão do import-transactions/pluggy-sync — client com
// SERVICE_ROLE_KEY (ignora RLS) + auth.getUser(token) + checagem manual de
// workspace_members.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

// Cap por chamada — evita 1 invocação gigante travar o runtime da edge
// function num workspace com milhares de pendentes. Se `remaining` vier
// > 0 na resposta, o frontend pode chamar de novo.
const MAX_TRANSACTIONS_PER_CALL = 500
const UPDATE_CONCURRENCY = 20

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
    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    }

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    if (!canWriteFinance(membership.role)) {

      return jsonResponse({ error: VIEWER_DENIED }, 403)

    }

    const { data: categories } = await supabaseClient
      .from('categories_resolved')
      .select('id, name, type, ai_instructions, system_key')
      .eq('workspace_id', workspaceId).eq('is_hidden', false)

    const ai = await getWorkspaceAi(workspaceId)
    if (!ai.configured('classification')) {
      return notConfiguredResponse(corsHeaders)
    }

    // Regras de categorização primeiro (sem custo): o que elas pegam não vai
    // pra IA. Falha aqui não impede a IA de rodar.
    let byRules = 0
    const { data: ruleCount, error: ruleError } = await supabaseClient.rpc('apply_categorization_rules', {
      p_workspace_id: workspaceId,
      p_limit: MAX_TRANSACTIONS_PER_CALL,
    })
    if (ruleError) console.error('Erro ao aplicar regras de categorização:', ruleError.message)
    else byRules = Number(ruleCount) || 0

    // Transferências não têm categoria (schema de categories só cobre
    // income/expense/both) — excluídas da seleção.
    const { data: pending } = await supabaseClient
      .from('transactions')
      .select('id, merchant_name, notes, amount, type')
      .eq('workspace_id', workspaceId)
      .is('category_id', null)
      .neq('type', 'transfer')
      .limit(MAX_TRANSACTIONS_PER_CALL)

    const pendingRows = (pending ?? []).map((t, idx) => ({
      rowNumber: idx,
      id: t.id as string,
      description: (t.merchant_name || t.notes || '') as string,
      amount: Number(t.amount) || 0,
      type: t.type as 'income' | 'expense',
      notes: (t.notes || '') as string,
    }))

    const categoryHints = buildCategoryHints(categories ?? [])

    let categorized = 0
    if (pendingRows.length > 0 && categoryHints.length > 0) {
      const suggestions = await suggestCategoriesForRows(
        pendingRows.map((row) => ({ rowNumber: row.rowNumber, description: row.description, amount: row.amount, type: row.type, notes: row.notes })),
        categoryHints,
        ai,
        'categorize-pending-transactions',
        undefined,
        await loadCategoryExamples(supabaseClient, workspaceId),
      )

      const toApply: { id: string; categoryId: string }[] = []
      for (const row of pendingRows) {
        const suggestedName = suggestions.get(row.rowNumber)
        if (!suggestedName) continue
        const resolved = resolveCategory(suggestedName, row.type, (categories ?? []) as Category[])
        if (resolved.category) toApply.push({ id: row.id, categoryId: resolved.category.id })
      }

      for (let i = 0; i < toApply.length; i += UPDATE_CONCURRENCY) {
        const group = toApply.slice(i, i + UPDATE_CONCURRENCY)
        const results = await Promise.all(
          group.map(({ id, categoryId }) =>
            supabaseClient.from('transactions').update({ category_id: categoryId, category_source: 'ai' }).eq('id', id).is('category_id', null),
          ),
        )
        categorized += results.filter((r) => !r.error).length
      }
    }

    const { count: remaining } = await supabaseClient
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId)
      .is('category_id', null)
      .neq('type', 'transfer')

    return jsonResponse({
      processed: pendingRows.length,
      categorized,
      byRules,
      skipped: pendingRows.length - categorized,
      remaining: remaining ?? 0,
    })
  } catch (err) {
    console.error('Erro em categorize-pending-transactions:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
