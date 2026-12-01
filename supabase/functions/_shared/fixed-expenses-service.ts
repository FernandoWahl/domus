// deno-lint-ignore-file no-explicit-any
// Gastos fixos com banco: lê os candidatos, monta o relatório (regras puras em
// fixed-expenses.ts), redige o texto (IA da tarefa monthly_report ou texto
// pronto), grava em fixed_expense_reports e avisa (notificação
// fixed_expenses_report → sino, Telegram e push).
//
// Usado pela edge function fixed-expenses-report (cron mensal e "Gerar agora")
// e pelo save_fixed_expense_report do Cato/MCP (texto escrito por uma IA
// externa: os números continuam vindo daqui, não dela).

import { aiChat, getWorkspaceAi } from './ai-client.ts'
import {
  brl,
  buildReport,
  buildSummaryMessages,
  diffReports,
  fallbackSummary,
  monthLabel,
  monthStart,
  parseSummary,
  shiftMonth,
  SUMMARY_SCHEMA,
  type CandidateRow,
  type FixedExpenseReport,
  type VariableRow,
} from './fixed-expenses.ts'

export type ReportOrigin = 'cron' | 'user' | 'mcp'

export interface SaveReportOptions {
  month?: string // qualquer dia do mês; padrão: mês atual em Brasília
  generatedBy: ReportOrigin
  summaryMd?: string | null // texto pronto (MCP); sem ele, IA ou texto padrão
  model?: string | null
  notify?: boolean
  force?: boolean // sobrescreve relatório gravado pelo MCP
  skipIfEmpty?: boolean // cron: espaço sem nada para relatar não ganha relatório
  preview?: boolean // prévia de um mês futuro, com os dados do mês atual
}

export type SaveReportResult =
  | { status: 'saved'; reportId: string; month: string; report: FixedExpenseReport; summaryMd: string; model: string | null; notified: boolean }
  | { status: 'skipped'; reason: 'mcp_report_exists' | 'real_report_exists' | 'empty'; month: string }

export const todayBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

const previousMonth = (month: string) => shiftMonth(month, -1)

export async function loadCandidates(supabase: any, workspaceId: string, month: string): Promise<CandidateRow[]> {
  const { data, error } = await supabase.rpc('get_fixed_expense_candidates', { p_workspace_id: workspaceId, p_ref_date: month })
  if (error) throw new Error(`Falha ao ler os gastos fixos: ${error.message}`)
  return (data || []) as CandidateRow[]
}

export async function loadVariableSpending(supabase: any, workspaceId: string, month: string): Promise<VariableRow[]> {
  const { data, error } = await supabase.rpc('get_variable_spending', { p_workspace_id: workspaceId, p_ref_date: month })
  if (error) throw new Error(`Falha ao ler os gastos que variam: ${error.message}`)
  return (data || []) as VariableRow[]
}

/** Nome de cada conta e cartão do espaço (coluna "onde paga"). */
export async function loadPaymentNames(supabase: any, workspaceId: string): Promise<Record<string, string>> {
  const [{ data: accounts }, { data: cards }] = await Promise.all([
    supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId),
    supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId),
  ])
  const names: Record<string, string> = {}
  for (const a of accounts || []) names[a.id] = String(a.name).trim()
  for (const c of cards || []) names[c.id] = String(c.name).trim()
  return names
}

/**
 * Candidatos + gastos variáveis + nomes → relatório do mês.
 * dataMonth: mês cujos dados alimentam o cálculo (padrão: o próprio mês). Na
 * prévia é o mês atual: o mês futuro ainda não tem histórico.
 */
export async function computeReport(supabase: any, workspaceId: string, month: string, dataMonth: string = month): Promise<{ rows: CandidateRow[]; report: FixedExpenseReport }> {
  const [rows, variable, paymentNames] = await Promise.all([
    loadCandidates(supabase, workspaceId, dataMonth),
    loadVariableSpending(supabase, workspaceId, dataMonth),
    loadPaymentNames(supabase, workspaceId),
  ])
  return { rows, report: buildReport(rows, month, { variable, paymentNames }) }
}

async function writeSummary(workspaceId: string, report: FixedExpenseReport, fallback: string, diff: ReturnType<typeof diffReports>) {
  try {
    const ai = await getWorkspaceAi(workspaceId)
    if (!ai.configured('monthly_report')) return { text: fallback, model: null }
    const result = await aiChat(ai, 'monthly_report', {
      messages: buildSummaryMessages(report, diff),
      response_format: SUMMARY_SCHEMA,
      temperature: 0.3,
      max_tokens: 2000,
      reasoning: { effort: 'low' },
    }, { source: 'fixed-expenses-report', title: 'Domus Gastos Fixos', timeoutMs: 110_000, budgetMs: 135_000 })
    if (!result.ok) {
      console.error('[fixed-expenses] IA falhou, usando texto padrão:', result.error)
      return { text: fallback, model: null }
    }
    const text = parseSummary(result.data?.choices?.[0]?.message?.content)
    return text ? { text, model: result.model } : { text: fallback, model: null }
  } catch (err) {
    console.error('[fixed-expenses] erro ao redigir com IA, usando texto padrão:', err)
    return { text: fallback, model: null }
  }
}

async function notify(supabase: any, workspaceId: string, reportId: string, report: FixedExpenseReport): Promise<boolean> {
  const { data: enabled } = await supabase.rpc('notification_type_enabled', { p_workspace_id: workspaceId, p_type: 'fixed_expenses_report' })
  if (enabled === false) return false
  const ym = report.month.slice(0, 7)
  const t = report.totals
  const body = [
    `Fixos ${brl(t.fixed)} + com prazo ${brl(t.term)}`,
    t.to_confirm_count ? `${t.to_confirm_count} a confirmar` : null,
  ].filter(Boolean).join(' · ')
  const { error } = await supabase.from('notifications').upsert({
    workspace_id: workspaceId,
    type: 'fixed_expenses_report',
    related_entity_type: 'fixed_expense_report',
    related_entity_id: reportId,
    milestone_key: `month:${ym}`,
    title: `Gastos fixos de ${monthLabel(ym, true)}: ${brl(t.committed)}`,
    body,
    severity: 'info',
    metadata: { month: ym },
  }, { onConflict: 'workspace_id,type,related_entity_id,milestone_key', ignoreDuplicates: true })
  if (error) {
    console.error('[fixed-expenses] falha ao criar a notificação:', error.message)
    return false
  }
  return true
}

/** Monta, redige e grava o relatório do mês de um espaço. */
export async function saveFixedExpenseReport(supabase: any, workspaceId: string, opts: SaveReportOptions): Promise<SaveReportResult> {
  const month = monthStart(opts.month ?? todayBR())

  const preview = !!opts.preview

  const { data: existing } = await supabase.from('fixed_expense_reports')
    .select('id, generated_by, is_preview').eq('workspace_id', workspaceId).eq('month', month).maybeSingle()
  // Prévia nunca sobrescreve o relatório de verdade do mês.
  if (preview && existing && !existing.is_preview) {
    return { status: 'skipped', reason: 'real_report_exists', month }
  }
  if (existing?.generated_by === 'mcp' && !existing.is_preview && opts.generatedBy !== 'mcp' && !opts.force) {
    return { status: 'skipped', reason: 'mcp_report_exists', month }
  }

  const { report } = await computeReport(supabase, workspaceId, month, preview ? monthStart(todayBR()) : month)
  if (opts.skipIfEmpty && report.totals.items_count === 0 && report.totals.to_confirm_count === 0) {
    return { status: 'skipped', reason: 'empty', month }
  }

  const { data: prev } = await supabase.from('fixed_expense_reports')
    .select('items, totals').eq('workspace_id', workspaceId).eq('month', previousMonth(month)).maybeSingle()
  const diff = diffReports(prev ? { items: prev.items || [], totals: prev.totals || {} } : null, report)
  const fallback = fallbackSummary(report, diff)

  const written = opts.summaryMd?.trim()
    ? { text: opts.summaryMd.trim(), model: opts.model ?? null }
    : await writeSummary(workspaceId, report, fallback, diff)

  const { data: saved, error } = await supabase.from('fixed_expense_reports').upsert({
    workspace_id: workspaceId,
    month,
    generated_by: opts.generatedBy,
    model: written.model,
    items: report.items,
    to_confirm: report.to_confirm,
    variable: report.variable,
    totals: report.totals,
    timeline: report.timeline,
    changes: diff,
    summary_md: written.text,
    is_preview: preview,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'workspace_id,month' }).select('id').single()
  if (error) throw new Error(`Falha ao gravar o relatório: ${error.message}`)

  const notified = opts.notify && !preview ? await notify(supabase, workspaceId, saved.id, report) : false
  return { status: 'saved', reportId: saved.id, month, report, summaryMd: written.text, model: written.model, notified }
}
