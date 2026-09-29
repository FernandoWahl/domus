import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { resolveOrCreateTags, suggestTagsForRows, type NewTagBudget } from '../_shared/ai-tags.ts'
import { canWriteFinance, isOwnerRole, VIEWER_DENIED } from '../_shared/cato-roles.ts'

// Sugere tags por IA, em lote, pra TODAS as transações do workspace que
// ainda não têm nenhuma tag (transaction_tags) — só adiciona, nunca
// sobrescreve tag manual (não existe "sobrescrever" aqui: a seleção já é
// "sem nenhuma tag").
//
// Segurança: mesmo padrão de categorize-pending-transactions — client
// SERVICE_ROLE_KEY + auth.getUser(token) + checagem manual de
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

// Mesmo cap/motivo de categorize-pending-transactions.
const MAX_TRANSACTIONS_PER_CALL = 500

interface PendingRow {
  rowNumber: number
  id: string
  description: string
  amount: number
  type: 'income' | 'expense'
  notes: string
}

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

    const { data: tags } = await supabaseClient
      .from('tags')
      .select('id, name, ai_instructions')
      .eq('workspace_id', workspaceId)
    const tagList = tags ?? []

    const ai = await getWorkspaceAi(workspaceId)
    if (!ai.configured('classification')) {
      return notConfiguredResponse(corsHeaders)
    }

    const { data: pending } = await supabaseClient.rpc('get_transactions_without_tags', {
      p_workspace_id: workspaceId,
      p_limit: MAX_TRANSACTIONS_PER_CALL,
    })

    const pendingRows: PendingRow[] = (pending ?? []).map((t: any, idx: number) => ({
      rowNumber: idx,
      id: t.id as string,
      description: (t.merchant_name || t.notes || '') as string,
      amount: Number(t.amount) || 0,
      type: (t.type === 'income' ? 'income' : 'expense') as 'income' | 'expense',
      notes: (t.notes || '') as string,
    }))

    const tagHints = tagList.map((t) => ({ name: t.name, aiInstructions: t.ai_instructions }))

    let tagged = 0
    if (pendingRows.length > 0) {
      const suggestions = await suggestTagsForRows(
        pendingRows.map((row) => ({ rowNumber: row.rowNumber, description: row.description, amount: row.amount, type: row.type, notes: row.notes })),
        tagHints,
        ai,
        'suggest-tags-pending-transactions',
      )

      // Orçamento de tags novas compartilhado pra essa rodada toda (não por
      // linha) — senão um lote de centenas de transações poderia criar
      // dezenas de tags novas de uma vez.
      const newTagBudget: NewTagBudget = { remaining: 5 }
      const inserts: { transaction_id: string; tag_id: string }[] = []
      for (const row of pendingRows) {
        const suggestedNames = suggestions.get(row.rowNumber)
        if (!suggestedNames?.length) continue
        const resolved = await resolveOrCreateTags(supabaseClient, workspaceId, suggestedNames, tagList, newTagBudget)
        for (const tag of resolved) inserts.push({ transaction_id: row.id, tag_id: tag.id })
      }

      if (inserts.length > 0) {
        const { error } = await supabaseClient
          .from('transaction_tags')
          .upsert(inserts, { onConflict: 'transaction_id,tag_id', ignoreDuplicates: true })
        if (!error) tagged = new Set(inserts.map((i) => i.transaction_id)).size
      }
    }

    const { data: remaining } = await supabaseClient.rpc('count_transactions_without_tags', {
      p_workspace_id: workspaceId,
    })

    return jsonResponse({
      processed: pendingRows.length,
      tagged,
      skipped: pendingRows.length - tagged,
      remaining: remaining ?? 0,
    })
  } catch (err) {
    console.error('Erro em suggest-tags-pending-transactions:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
