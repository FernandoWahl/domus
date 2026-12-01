import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { saveFixedExpenseReport, todayBR } from '../_shared/fixed-expenses-service.ts'
import { monthStart, shiftMonth } from '../_shared/fixed-expenses.ts'

// Relatório mensal de gastos fixos (docs/05-cato-ia.md, migration
// 20261201090000_fixed_expenses.sql).
//
// Três formas de chamar:
//   - cron (pg_cron, dia 15): bearer TELEGRAM_NOTIFY_WEBHOOK_SECRET e
//     { mode: 'cron' }. Dispara uma chamada por espaço ({ mode: 'workspace' })
//     em paralelo: cada uma tem o próprio limite de ~150 s da Edge Function,
//     já que a IA pode levar até 135 s.
//   - workspace: mesmo segredo, { mode: 'workspace', workspaceId }. Grava o
//     relatório do mês atual (substitui a prévia dele) e avisa; depois grava a
//     prévia do mês seguinte. Não sobrescreve relatório feito pelo MCP.
//   - "Gerar" na tela: JWT do usuário, { workspaceId, month?, force? }. Mês
//     atual ou passado (até 24 meses) = relatório; mês seguinte = prévia.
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
      const current = monthStart(todayBR())
      const result = await saveFixedExpenseReport(supabase, body.workspaceId, { month: current, generatedBy: 'cron', notify: true, skipIfEmpty: true })
      const preview = await saveFixedExpenseReport(supabase, body.workspaceId, { month: shiftMonth(current, 1), generatedBy: 'cron', preview: true, skipIfEmpty: true })
      return jsonResponse({
        current: result.status === 'saved' ? { status: 'saved', month: result.month, notified: result.notified } : result,
        preview: preview.status === 'saved' ? { status: 'saved', month: preview.month } : preview,
      })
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

    const current = monthStart(todayBR())
    const month = typeof body.month === 'string' && /^\d{4}-\d{2}/.test(body.month) ? monthStart(body.month) : current
    if (month > shiftMonth(current, 1)) return jsonResponse({ error: 'Só dá para gerar a prévia do mês seguinte.' }, 400)
    if (month < shiftMonth(current, -24)) return jsonResponse({ error: 'Só dá para gerar relatórios dos últimos 24 meses.' }, 400)
    const preview = month > current
    const result = await saveFixedExpenseReport(supabase, workspaceId, { generatedBy: 'user', month, preview, force: body.force === true })
    if (result.status === 'skipped') {
      const message = result.reason === 'real_report_exists'
        ? 'Este mês já tem o relatório de verdade; a prévia não o substitui.'
        : 'Este mês já tem um relatório feito por uma IA externa (MCP). Gere de novo com "substituir" para trocar.'
      return jsonResponse({ status: 'skipped', reason: result.reason, message }, 409)
    }
    return jsonResponse({ status: 'saved', reportId: result.reportId, month: result.month, model: result.model, preview })
  } catch (err) {
    console.error('Erro em fixed-expenses-report:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
