import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { saveFixedExpenseReport } from '../_shared/fixed-expenses-service.ts'

// Relatório mensal de gastos fixos (docs/05-cato-ia.md, migration
// 20261201090000_fixed_expenses.sql).
//
// Três formas de chamar:
//   - cron (pg_cron, dia 2): bearer TELEGRAM_NOTIFY_WEBHOOK_SECRET e
//     { mode: 'cron' }. Dispara uma chamada por espaço ({ mode: 'workspace' })
//     em paralelo: cada uma tem o próprio limite de ~150 s da Edge Function,
//     já que a IA pode levar até 135 s.
//   - workspace: mesmo segredo, { mode: 'workspace', workspaceId }. Grava e
//     avisa; não sobrescreve relatório feito pelo MCP.
//   - "Gerar agora" na tela: JWT do usuário, { workspaceId, month?, force? }.
//     Grava sem avisar. Visualizador não gera.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const supabase = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  const authHeader = req.headers.get('Authorization') ?? ''
  const body = await req.json().catch(() => ({}))
  const cronSecret = Deno.env.get('TELEGRAM_NOTIFY_WEBHOOK_SECRET')
  const isCron = !!cronSecret && authHeader === `Bearer ${cronSecret}`

  try {
    if (isCron && body.mode === 'cron') {
      const { data: workspaces, error } = await supabase.from('workspaces').select('id')
      if (error) throw error
      const selfUrl = `${supabaseUrl}/functions/v1/fixed-expenses-report`
      const results = await Promise.allSettled((workspaces || []).map((ws: { id: string }) =>
        fetch(selfUrl, {
          method: 'POST',
          headers: { 'Authorization': authHeader, 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'workspace', workspaceId: ws.id }),
        }).then((r) => r.status)
      ))
      const failed = results.filter((r) => r.status === 'rejected' || (r.status === 'fulfilled' && r.value >= 400)).length
      if (failed) console.error(`[fixed-expenses-report] ${failed} de ${results.length} espaços falharam`)
      return jsonResponse({ workspaces: results.length, failed })
    }

    if (isCron && body.mode === 'workspace') {
      if (!body.workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
      const result = await saveFixedExpenseReport(supabase, body.workspaceId, { generatedBy: 'cron', notify: true, skipIfEmpty: true })
      return jsonResponse(result.status === 'saved'
        ? { status: 'saved', reportId: result.reportId, month: result.month, notified: result.notified }
        : result)
    }

    // ─── "Gerar agora" (usuário logado) ───────────────────────────────────
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return jsonResponse({ error: 'Não autorizado' }, 401)

    const workspaceId = body.workspaceId as string | undefined
    if (!workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    const { data: membership } = await supabase.from('workspace_members')
      .select('role').eq('workspace_id', workspaceId).eq('user_id', user.id).maybeSingle()
    if (!membership) return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    if (membership.role === 'viewer') return jsonResponse({ error: 'Visualizador não gera relatório.' }, 403)

    const month = typeof body.month === 'string' && /^\d{4}-\d{2}/.test(body.month) ? body.month : undefined
    const result = await saveFixedExpenseReport(supabase, workspaceId, { generatedBy: 'user', month, force: body.force === true })
    if (result.status === 'skipped') {
      return jsonResponse({
        status: 'skipped',
        reason: result.reason,
        message: 'Este mês já tem um relatório feito por uma IA externa (MCP). Gere de novo com "substituir" para trocar.',
      }, 409)
    }
    return jsonResponse({ status: 'saved', reportId: result.reportId, month: result.month, model: result.model })
  } catch (err) {
    console.error('Erro em fixed-expenses-report:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
