import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey, notConfiguredResponse } from '../_shared/openrouter.ts'
import { normalize, suggestEstoqueCategoriesForRows, type EstoqueItemRow } from '../_shared/ai-estoque.ts'

// Categoriza por IA, em lote, TODOS os itens de estoque pendentes
// (category_id null) do workspace — botão "IA > Categorizar pendentes" no
// menu ao lado dos filtros de Items.vue, mesmo espírito de
// categorize-pending-transactions.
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

// Cap por chamada — mesmo motivo de categorize-pending-transactions (evita 1
// invocação gigante travar o runtime da edge function).
const MAX_ITEMS_PER_CALL = 500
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
    if (!workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)

    const { data: categories } = await supabaseClient
      .from('categories')
      .select('id, name, ai_instructions')
      .eq('type', 'estoque')
      .or(`workspace_id.eq.${workspaceId},workspace_id.is.null`)
    const categoryList = categories ?? []

    const openRouterKey = await getWorkspaceOpenRouterKey(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      workspaceId,
    )
    if (!openRouterKey) return notConfiguredResponse(corsHeaders)

    const { data: pending } = await supabaseClient
      .from('estoque_items')
      .select('id, name, notes, brand_id')
      .eq('workspace_id', workspaceId)
      .is('category_id', null)
      .limit(MAX_ITEMS_PER_CALL)
    const pendingItems = pending ?? []

    const brandIds = Array.from(new Set(pendingItems.map((i) => i.brand_id).filter((id): id is string => !!id)))
    const brandNameById = new Map<string, string>()
    if (brandIds.length > 0) {
      const { data: brands } = await supabaseClient.from('estoque_brands').select('id, name').in('id', brandIds)
      for (const b of brands ?? []) brandNameById.set(b.id, b.name)
    }

    const pendingRows: EstoqueItemRow[] = pendingItems.map((item, idx) => ({
      rowNumber: idx,
      id: item.id as string,
      name: (item.name || '') as string,
      brand: (item.brand_id && brandNameById.get(item.brand_id)) || '',
      notes: (item.notes || '') as string,
    }))

    const categoryHints = categoryList.map((c) => ({ name: c.name, aiInstructions: c.ai_instructions }))

    let categorized = 0
    if (pendingRows.length > 0 && categoryHints.length > 0) {
      const suggestions = await suggestEstoqueCategoriesForRows(
        pendingRows,
        categoryHints,
        openRouterKey,
        workspaceId,
        'categorize-pending-estoque-items',
      )

      const toApply: { id: string; categoryId: string }[] = []
      for (const row of pendingRows) {
        const suggestedName = suggestions.get(row.rowNumber)
        if (!suggestedName) continue
        const match = categoryList.find((c) => normalize(c.name) === normalize(suggestedName))
        if (match) toApply.push({ id: row.id, categoryId: match.id })
      }

      for (let i = 0; i < toApply.length; i += UPDATE_CONCURRENCY) {
        const group = toApply.slice(i, i + UPDATE_CONCURRENCY)
        const results = await Promise.all(
          group.map(({ id, categoryId }) =>
            supabaseClient.from('estoque_items').update({ category_id: categoryId }).eq('id', id).is('category_id', null),
          ),
        )
        categorized += results.filter((r) => !r.error).length
      }
    }

    const { count: remaining } = await supabaseClient
      .from('estoque_items')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId)
      .is('category_id', null)

    return jsonResponse({
      processed: pendingRows.length,
      categorized,
      skipped: pendingRows.length - categorized,
      remaining: remaining ?? 0,
    })
  } catch (err) {
    console.error('Erro em categorize-pending-estoque-items:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
