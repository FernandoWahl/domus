import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey, notConfiguredResponse } from '../_shared/openrouter.ts'
import { resolveOrCreateTags, suggestEstoqueTagsForRows, type EstoqueItemRow, type NewTagBudget, type Tag } from '../_shared/ai-estoque.ts'

// Sugere tags por IA, em lote, pra TODOS os itens de estoque do workspace que
// ainda não têm nenhuma tag (estoque_item_tags) — botão "IA > Sugerir tags"
// no menu ao lado dos filtros de Items.vue, mesmo espírito de
// suggest-tags-pending-transactions. Só adiciona, nunca sobrescreve.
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

// Mesmo cap/motivo de categorize-pending-estoque-items.
const MAX_ITEMS_PER_CALL = 500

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

    const { data: allItems } = await supabaseClient
      .from('estoque_items')
      .select('id, name, notes, brand_id')
      .eq('workspace_id', workspaceId)
      .limit(MAX_ITEMS_PER_CALL)
    const items = allItems ?? []

    const itemIds = items.map((i) => i.id as string)
    const taggedIds = new Set<string>()
    if (itemIds.length > 0) {
      const { data: tagRows } = await supabaseClient.from('estoque_item_tags').select('item_id').in('item_id', itemIds)
      for (const r of tagRows ?? []) taggedIds.add(r.item_id as string)
    }

    const pendingItems = items.filter((i) => !taggedIds.has(i.id as string))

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

    const tagHints = tagList.map((t) => ({ name: t.name, aiInstructions: t.ai_instructions }))

    let tagged = 0
    if (pendingRows.length > 0) {
      const suggestions = await suggestEstoqueTagsForRows(
        pendingRows,
        tagHints,
        openRouterKey,
        workspaceId,
        'suggest-tags-pending-estoque-items',
      )

      // Orçamento de tags novas compartilhado pra essa rodada toda — mesmo
      // motivo de suggest-tags-pending-transactions (evita a IA criar
      // dezenas de tags novas de uma vez só).
      const newTagBudget: NewTagBudget = { remaining: 5 }
      const inserts: { item_id: string; tag_id: string }[] = []
      for (const row of pendingRows) {
        const suggestedNames = suggestions.get(row.rowNumber)
        if (!suggestedNames?.length) continue
        const resolved = await resolveOrCreateTags(supabaseClient, workspaceId, suggestedNames, tagList, newTagBudget)
        for (const tag of resolved) inserts.push({ item_id: row.id, tag_id: tag.id })
      }

      if (inserts.length > 0) {
        const { error } = await supabaseClient
          .from('estoque_item_tags')
          .upsert(inserts, { onConflict: 'item_id,tag_id', ignoreDuplicates: true })
        if (!error) tagged = new Set(inserts.map((i) => i.item_id)).size
      }
    }

    const remaining = pendingRows.length - tagged

    return jsonResponse({
      processed: pendingRows.length,
      tagged,
      skipped: pendingRows.length - tagged,
      remaining,
    })
  } catch (err) {
    console.error('Erro em suggest-tags-pending-estoque-items:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
