// Gastos fixos: regras puras do relatório mensal (sem Supabase nem rede).
// Usado pela edge function fixed-expenses-report, pelas ferramentas do Cato
// e do MCP (cato-fixed-expenses.ts) e espelhado na tela (FixedExpenses.vue lê
// o relatório pronto do banco).
//
// - Entrada: linhas de get_fixed_expense_candidates (migration
//   20261201090000_fixed_expenses.sql), com o estado salvo pelo usuário.
// - Relatório: só itens confirmados entram no total; os sem decisão vão para
//   "a confirmar"; itens com prazo já vencido saem.
// - Linha do tempo: só os meses em que o total comprometido muda, com os itens
//   que saem naquele mês (o item sai no mês seguinte ao do seu ends_on).
import { groupThousands } from './text-utils.ts'

export type FixedKind = 'fixed' | 'term'
export type FixedSource = 'subscription' | 'recurrence' | 'installment' | 'payable' | 'merchant' | 'manual'
export type ItemStatus = 'confirmed' | 'dismissed'

export interface CandidateRow {
  source: FixedSource
  source_ref: string
  label: string
  kind: FixedKind
  category_id: string | null
  category_name: string | null
  current_amount: number | string | null
  avg_amount: number | string | null
  months_seen: number | null
  ends_on: string | null
  account_id: string | null
  credit_card_id: string | null
  series: Record<string, number> | null
  item_id: string | null
  status: ItemStatus | null
  expected_amount: number | string | null
  item_label: string | null
  item_kind: FixedKind | null
  item_ends_on: string | null
  decided_by: string | null
  notes: string | null
}

export interface ReportItem {
  source: FixedSource
  source_ref: string
  label: string
  kind: FixedKind
  category: string | null
  amount: number
  avg_amount: number | null
  ends_on: string | null
  payment: string | null // conta ou cartão onde é pago
}

// Gasto que varia todo mês, por categoria (get_variable_spending).
export interface VariableRow {
  category_id: string
  category_name: string
  parent_name: string | null
  avg_amount: number | string
  current_amount: number | string | null
  months_seen: number
  series: Record<string, number> | null
}

export interface VariableItem {
  category_id: string
  label: string
  parent: string | null
  avg_amount: number // média mensal dos 6 meses fechados
  amount: number // último mês fechado
  months_seen: number
}

export interface ReportTotals {
  fixed: number
  term: number
  committed: number
  to_confirm: number
  to_confirm_count: number
  items_count: number
  variable: number // soma das médias dos gastos que variam
}

export interface TimelinePoint {
  month: string // YYYY-MM
  committed: number
  ending: string[]
}

export interface FixedExpenseReport {
  month: string // YYYY-MM-01
  items: ReportItem[]
  to_confirm: ReportItem[]
  variable: VariableItem[]
  totals: ReportTotals
  timeline: TimelinePoint[]
}

export interface BuildReportOptions {
  paymentNames?: Record<string, string> // id da conta ou do cartão → nome
  variable?: VariableRow[]
}

export interface ReportDiff {
  added: ReportItem[]
  removed: ReportItem[]
  changed: { item: ReportItem; from: number; to: number }[]
  delta_committed: number | null
}

const round2 = (n: number) => Math.round(n * 100) / 100
const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export const monthStart = (date: string): string => `${date.slice(0, 7)}-01`
/** Mês (YYYY-MM-01) deslocado em delta meses; aceita qualquer dia do mês. */
export const shiftMonth = (date: string, delta: number): string => {
  const [y, m] = date.split('-').map(Number)
  const idx = y * 12 + (m - 1) + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}-01`
}
const monthKey = (date: string) => date.slice(0, 7)
const addMonths = (ym: string, delta: number): string => {
  const [y, m] = ym.split('-').map(Number)
  const idx = y * 12 + (m - 1) + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const monthLabel = (ym: string, long = false): string => {
  const [y, m] = ym.split('-').map(Number)
  return `${(long ? MONTHS_LONG : MONTHS_SHORT)[m - 1]}/${y}`
}

// R$ com espaço comum (o Intl usa espaço inseparável, que atrapalha em texto).
export const brl = (value: number): string => {
  const [int, dec] = Math.abs(value).toFixed(2).split('.')
  return `${value < 0 ? '-' : ''}R$ ${groupThousands(int)},${dec}`
}

const keyOf = (i: { source: string; source_ref: string }) => `${i.source}|${i.source_ref}`

/** Item com os ajustes do usuário aplicados (nome, tipo, valor e fim). */
export function effectiveItem(r: CandidateRow, paymentNames: Record<string, string> = {}): ReportItem {
  const amount = num(r.expected_amount) ?? num(r.current_amount) ?? num(r.avg_amount) ?? 0
  return {
    source: r.source,
    source_ref: r.source_ref,
    label: (r.item_label || r.label || '').trim() || 'Sem nome',
    kind: r.item_kind ?? r.kind,
    category: r.category_name,
    amount: round2(amount),
    avg_amount: num(r.avg_amount) === null ? null : round2(num(r.avg_amount)!),
    ends_on: r.item_ends_on ?? r.ends_on ?? null,
    payment: (r.credit_card_id && paymentNames[r.credit_card_id]) || (r.account_id && paymentNames[r.account_id]) || null,
  }
}

const variableItem = (v: VariableRow): VariableItem => ({
  category_id: v.category_id,
  label: v.category_name,
  parent: v.parent_name,
  avg_amount: round2(num(v.avg_amount) ?? 0),
  amount: round2(num(v.current_amount) ?? 0),
  months_seen: v.months_seen,
})

const active = (refMonth: string) => (i: ReportItem) => i.kind === 'fixed' || !i.ends_on || monthKey(i.ends_on) >= monthKey(refMonth)
const byAmount = (a: ReportItem, b: ReportItem) => b.amount - a.amount || a.label.localeCompare(b.label)
const sum = (items: ReportItem[]) => round2(items.reduce((s, i) => s + i.amount, 0))

function buildTimeline(items: ReportItem[], refMonth: string): TimelinePoint[] {
  const start = monthKey(refMonth)
  const committedAt = (ym: string) => sum(items.filter((i) => i.kind === 'fixed' || !i.ends_on || monthKey(i.ends_on) >= ym))
  const points: TimelinePoint[] = [{ month: start, committed: committedAt(start), ending: [] }]
  // Meses em que algo sai: o mês seguinte ao do último pagamento.
  const exits = [...new Set(items.filter((i) => i.kind === 'term' && i.ends_on).map((i) => addMonths(monthKey(i.ends_on!), 1)))]
    .filter((ym) => ym > start)
    .sort((a, b) => a.localeCompare(b))
  for (const ym of exits) {
    const ending = items
      .filter((i) => i.kind === 'term' && i.ends_on && addMonths(monthKey(i.ends_on), 1) === ym)
      .sort(byAmount)
      .map((i) => i.label)
    points.push({ month: ym, committed: committedAt(ym), ending })
  }
  return points
}

/** Relatório do mês a partir dos candidatos (refMonth em YYYY-MM-DD). */
export function buildReport(rows: CandidateRow[], refDate: string, opts: BuildReportOptions = {}): FixedExpenseReport {
  const month = monthStart(refDate)
  const isActive = active(month)
  const toItem = (r: CandidateRow) => effectiveItem(r, opts.paymentNames)
  const items = rows.filter((r) => r.status === 'confirmed').map(toItem).filter(isActive).sort(byAmount)
  const toConfirm = rows.filter((r) => !r.status).map(toItem).filter(isActive).sort(byAmount)
  const variable = (opts.variable ?? []).map(variableItem).sort((a, b) => b.avg_amount - a.avg_amount)
  const fixed = sum(items.filter((i) => i.kind === 'fixed'))
  const term = sum(items.filter((i) => i.kind === 'term'))
  return {
    month,
    items,
    to_confirm: toConfirm,
    variable,
    totals: {
      fixed,
      term,
      committed: round2(fixed + term),
      to_confirm: sum(toConfirm),
      to_confirm_count: toConfirm.length,
      items_count: items.length,
      variable: round2(variable.reduce((s, v) => s + v.avg_amount, 0)),
    },
    timeline: buildTimeline(items, month),
  }
}

/** O que mudou nos itens confirmados em relação ao relatório anterior. */
export function diffReports(prev: Pick<FixedExpenseReport, 'items' | 'totals'> | null, curr: FixedExpenseReport): ReportDiff {
  if (!prev) return { added: [], removed: [], changed: [], delta_committed: null }
  const before = new Map(prev.items.map((i) => [keyOf(i), i]))
  const after = new Map(curr.items.map((i) => [keyOf(i), i]))
  const added = curr.items.filter((i) => !before.has(keyOf(i)))
  const removed = prev.items.filter((i) => !after.has(keyOf(i)))
  const changed = curr.items
    .filter((i) => before.has(keyOf(i)) && Math.abs(before.get(keyOf(i))!.amount - i.amount) >= 0.01)
    .map((i) => ({ item: i, from: before.get(keyOf(i))!.amount, to: i.amount }))
  return { added, removed, changed, delta_committed: round2(curr.totals.committed - Number(prev.totals?.committed ?? 0)) }
}

/** "Em fev/2027 o total cai para R$ X (sai: A, B)." ou null se nada sai. */
export function nextDropLine(report: FixedExpenseReport): string | null {
  const next = report.timeline[1]
  if (!next) return null
  return `Em ${monthLabel(next.month)} o total cai para ${brl(next.committed)} (sai: ${next.ending.join(', ')}).`
}

/** Texto do relatório sem IA (e base do texto com IA). */
export function fallbackSummary(report: FixedExpenseReport, diff: ReportDiff): string {
  const t = report.totals
  const lines = [
    `**Gastos fixos de ${monthLabel(monthKey(report.month), true)}**`,
    '',
    `- Comprometido no mês: **${brl(t.committed)}** (fixos ${brl(t.fixed)} + com prazo ${brl(t.term)}), em ${t.items_count} itens.`,
  ]
  const drop = nextDropLine(report)
  if (drop) lines.push(`- ${drop}`)
  if (t.variable > 0) lines.push(`- Gastos que variam todo mês (média): ${brl(t.variable)}, somando ${brl(round2(t.committed + t.variable))} por mês.`)
  if (t.to_confirm_count) lines.push(`- A confirmar: ${t.to_confirm_count} ${t.to_confirm_count === 1 ? 'item' : 'itens'} (${brl(t.to_confirm)}).`)
  if (diff.delta_committed !== null) {
    const parts: string[] = []
    if (diff.added.length) parts.push(`entrou ${diff.added.map((i) => i.label).join(', ')}`)
    if (diff.removed.length) parts.push(`saiu ${diff.removed.map((i) => i.label).join(', ')}`)
    if (diff.changed.length) parts.push(`mudou ${diff.changed.map((c) => `${c.item.label} (${brl(c.from)} → ${brl(c.to)})`).join(', ')}`)
    const delta = diff.delta_committed === 0 ? 'sem mudança no total' : `${diff.delta_committed > 0 ? '+' : ''}${brl(diff.delta_committed)} no total`
    lines.push(`- Desde o mês passado: ${delta}${parts.length ? `; ${parts.join('; ')}` : ''}.`)
  }
  return lines.join('\n')
}

// ─── Texto com IA (tarefa monthly_report do ai-client) ─────────────────────

export const SUMMARY_SCHEMA = {
  type: 'json_schema',
  json_schema: {
    name: 'fixed_expenses_summary',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Resumo em markdown, pt-BR, até 8 linhas.' },
      },
      required: ['summary'],
      additionalProperties: false,
    },
  },
}

/** Mensagens para a IA redigir o resumo. Os números vêm prontos: a IA não calcula. */
export function buildSummaryMessages(report: FixedExpenseReport, diff: ReportDiff) {
  const facts = {
    mes: monthLabel(monthKey(report.month), true),
    totais: report.totals,
    itens: report.items.map((i) => ({ nome: i.label, tipo: i.kind === 'fixed' ? 'fixo' : 'com prazo', valor: i.amount, ate: i.ends_on ? monthLabel(monthKey(i.ends_on)) : null })),
    quando_cai: report.timeline.slice(1, 6).map((p) => ({ mes: monthLabel(p.month), total: p.committed, saem: p.ending })),
    desde_o_mes_passado: diff.delta_committed === null ? null : {
      variacao_total: diff.delta_committed,
      entraram: diff.added.map((i) => i.label),
      sairam: diff.removed.map((i) => i.label),
      mudaram: diff.changed.map((c) => ({ nome: c.item.label, de: c.from, para: c.to })),
    },
    a_confirmar: report.to_confirm.slice(0, 10).map((i) => ({ nome: i.label, valor: i.amount })),
    variam_todo_mes: report.variable.map((v) => ({ categoria: v.label, media_6_meses: v.avg_amount, ultimo_mes: v.amount })),
  }
  return [
    {
      role: 'system',
      content:
        'Você escreve o resumo mensal de gastos fixos de uma família, em português do Brasil. ' +
        'Use só os números do JSON, sem recalcular nem inventar. Valores no formato R$ 1.234,56. ' +
        'Markdown curto (até 8 linhas): total comprometido, o que mudou desde o mês passado, ' +
        'quanto somam os gastos que variam todo mês (média), ' +
        'a próxima queda do total e, se houver, quantos itens faltam confirmar. Sem saudação nem conselhos genéricos.',
    },
    { role: 'user', content: JSON.stringify(facts) },
  ]
}

/** Lê o resumo da resposta da IA; null se vier vazio ou fora do JSON. */
export function parseSummary(content: unknown): string | null {
  if (typeof content !== 'string' || !content.trim()) return null
  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(content.slice(start, end + 1))
    const summary = typeof parsed?.summary === 'string' ? parsed.summary.trim() : ''
    return summary || null
  } catch {
    return null
  }
}
