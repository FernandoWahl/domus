// Resumo do mês pro Telegram (/resumo) — mesma conta da Home (Início):
// saldo nas contas hoje, saldo previsto no fim do mês, menor saldo, receitas,
// despesas, faturas que vencem, maiores gastos e a agenda do mês inteiro.
//
// As regras de saldo vêm de src/utils/dashboardProjection.ts (curva real +
// prevista) e src/views/Overview/Dashboard.vue (fetchAll): efetivadas até hoje
// formam o saldo real; pendentes, faturas a pagar, A pagar no fluxo de caixa e
// recorrências fixas ainda não geradas formam a previsão. O código das duas
// pontas é duplicado de propósito (a function Deno só enxerga _shared/) — se a
// regra mudar na Home, mude aqui também.
//
// Todas as consultas filtram por workspace_id: o cliente do webhook é
// service_role (ignora RLS).

const round2 = (n: number) => Math.round(n * 100) / 100
const pad = (n: number) => String(n).padStart(2, '0')

const currency = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0)
const signed = (v: number) => `${v < 0 ? '−' : '+'}${currency(Math.abs(v))}`
const esc = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const dayMonth = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`

const DIVIDER = '──────────'
const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const CARD_PAYMENT_CATEGORIES = new Set(['Pagamento Cartão', 'Pagamento Antecipado'])

// ─── Datas ──────────────────────────────────────────────────────────────────

/** Hoje (YYYY-MM-DD) no horário de Brasília. */
export const todayInBrasilia = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

export const monthBounds = (year: number, monthIndex: number) => {
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  return { days, start: `${year}-${pad(monthIndex + 1)}-01`, end: `${year}-${pad(monthIndex + 1)}-${pad(days)}` }
}

const dayKeysBetween = (start: string, end: string): string[] => {
  const keys: string[] = []
  const cursor = new Date(`${start}T12:00:00Z`)
  const last = new Date(`${end}T12:00:00Z`)
  while (cursor <= last) {
    keys.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return keys
}

const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

/**
 * Mês pedido no comando: vazio = o mês de hoje; "proximo"/"anterior";
 * número do mês ("11", "11/2026", "2026-11") ou nome ("novembro", "nov").
 */
export const parseMonthArg = (arg: string, today: string): { year: number; monthIndex: number } | null => {
  const baseYear = Number(today.slice(0, 4))
  const baseMonth = Number(today.slice(5, 7)) - 1
  const text = stripAccents(arg.trim().toLowerCase())
  if (!text || text === 'mes' || text === 'atual') return { year: baseYear, monthIndex: baseMonth }

  const shift = (delta: number) => {
    const total = baseYear * 12 + baseMonth + delta
    return { year: Math.floor(total / 12), monthIndex: total % 12 }
  }
  if (/^(prox|proximo|seguinte)$/.test(text)) return shift(1)
  if (/^(ant|anterior|passado)$/.test(text)) return shift(-1)

  const iso = text.match(/^(\d{4})-(\d{1,2})$/)
  if (iso) {
    const monthIndex = Number(iso[2]) - 1
    return monthIndex >= 0 && monthIndex <= 11 ? { year: Number(iso[1]), monthIndex } : null
  }
  const numeric = text.match(/^(\d{1,2})(?:[/-](\d{2}|\d{4}))?$/)
  if (numeric) {
    const monthIndex = Number(numeric[1]) - 1
    if (monthIndex < 0 || monthIndex > 11) return null
    const yearRaw = numeric[2]
    const year = yearRaw ? (yearRaw.length === 2 ? 2000 + Number(yearRaw) : Number(yearRaw)) : baseYear
    return { year, monthIndex }
  }
  const named = text.match(/^([a-z]+)(?:[/ -](\d{2}|\d{4}))?$/)
  if (named) {
    const monthIndex = MONTH_NAMES.findIndex((name) => stripAccents(name).startsWith(named[1]) && named[1].length >= 3)
    if (monthIndex < 0) return null
    const yearRaw = named[2]
    const year = yearRaw ? (yearRaw.length === 2 ? 2000 + Number(yearRaw) : Number(yearRaw)) : baseYear
    return { year, monthIndex }
  }
  return null
}

// ─── Recorrências fixas ainda não geradas (src/utils/fixedRecurrenceProjection.ts) ───

export interface FixedRecurrenceRow {
  id: string
  type: string
  merchant_name: string | null
  amount: number | string
  anchor_date: string
  next_number: number | null
  account_id: string | null
  category_id: string | null
}

export interface ProjectedOccurrence {
  day: string
  type: 'income' | 'expense'
  amount: number
  name: string
  accountId: string
  categoryId: string | null
}

export const addMonthsClamped = (anchor: string, k: number): string => {
  const year = Number(anchor.slice(0, 4))
  const monthIndex = Number(anchor.slice(5, 7)) - 1
  const day = Number(anchor.slice(8, 10))
  const total = monthIndex + k
  const targetYear = year + Math.floor(total / 12)
  const targetMonth = ((total % 12) + 12) % 12
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  return `${targetYear}-${pad(targetMonth + 1)}-${pad(Math.min(day, lastDay))}`
}

export const projectFixedOccurrences = (rows: FixedRecurrenceRow[], until: string): ProjectedOccurrence[] => {
  const out: ProjectedOccurrence[] = []
  for (const row of rows) {
    if ((row.type !== 'income' && row.type !== 'expense') || !row.account_id || row.next_number == null) continue
    const amount = Math.abs(Number(row.amount) || 0)
    if (amount <= 0) continue
    for (let n = row.next_number, guard = 0; guard < 240; n++, guard++) {
      const day = addMonthsClamped(row.anchor_date.slice(0, 10), n - 1)
      if (day > until) break
      out.push({
        day, type: row.type, amount,
        name: row.merchant_name || (row.type === 'income' ? 'Receita fixa' : 'Despesa fixa'),
        accountId: row.account_id, categoryId: row.category_id,
      })
    }
  }
  return out
}

// ─── Curva do saldo (src/utils/dashboardProjection.ts) ──────────────────────

export type Mode = 'past' | 'current' | 'future'

export interface BalanceEvent { day: string; effect: number; done: boolean }

export interface Series {
  mode: Mode
  days: string[]
  actual: (number | null)[]
  projected: (number | null)[]
  todayBalance: number
  endBalance: number
  min: { value: number; index: number }
}

export const buildSeries = (input: { days: string[]; today: string; base: number; events: BalanceEvent[]; overdueBefore: number }): Series => {
  const { days, today, base, events, overdueBefore } = input
  const n = days.length
  const indexOf = new Map(days.map((d, i) => [d, i]))
  const mode: Mode = today < days[0] ? 'future' : today > days[n - 1] ? 'past' : 'current'
  const done = new Array<number>(n).fill(0)
  const pending = new Array<number>(n).fill(0)
  for (const e of events) {
    const index = indexOf.get(e.day)
    if (index === undefined || !Number.isFinite(e.effect)) continue
    if (e.done) done[index] += e.effect
    else pending[index] += e.effect
  }

  const actual: (number | null)[] = new Array(n).fill(null)
  const projected: (number | null)[] = new Array(n).fill(null)
  let running = base
  let endBalance: number
  let min = { value: Infinity, index: 0 }
  const track = (value: number, index: number) => { if (value < min.value) min = { value, index } }
  let todayBalance: number

  if (mode === 'past') {
    for (let i = 0; i < n; i++) {
      running = round2(running + done[i])
      actual[i] = running
      track(running, i)
    }
    endBalance = running
    todayBalance = running
  } else if (mode === 'future') {
    for (let i = 0; i < n; i++) {
      running = round2(running + done[i] + pending[i])
      projected[i] = running
      track(running, i)
    }
    endBalance = running
    todayBalance = base
  } else {
    const todayIndex = indexOf.get(today) as number
    let carry = overdueBefore
    for (let i = 0; i <= todayIndex; i++) {
      running = round2(running + done[i])
      actual[i] = running
      carry += pending[i]
    }
    todayBalance = running
    projected[todayIndex] = running
    track(running, todayIndex)
    for (let i = todayIndex + 1; i < n; i++) {
      running = round2(running + done[i] + pending[i] + (i === todayIndex + 1 ? carry : 0))
      projected[i] = running
      track(running, i)
    }
    if (todayIndex === n - 1) running = round2(running + carry)
    endBalance = running
    track(endBalance, n - 1)
  }
  if (!Number.isFinite(min.value)) min = { value: endBalance, index: n - 1 }
  return { mode, days, actual, projected, todayBalance, endBalance, min }
}

export const balanceEffect = (type: string, amount: number, fees: number | null | undefined): number => {
  const fee = Math.abs(Number(fees) || 0)
  const value = Number(amount) || 0
  if (type === 'expense') return -(Math.abs(value) + fee)
  if (type === 'transfer') return value - fee
  return Math.abs(value) - fee
}

// ─── Dados ──────────────────────────────────────────────────────────────────

export interface AgendaItem { day: string; overdue: boolean; name: string; meta: string; effect: number }

export interface MonthSummary {
  year: number
  monthIndex: number
  mode: Mode
  hasAccounts: boolean
  todayBalance: number
  endBalance: number
  min: { value: number; day: string }
  income: number
  expense: number
  invoices: { name: string; due: string; amount: number; status: string }[]
  categories: { name: string; value: number }[]
  agenda: AgendaItem[]
  /** Saldo previsto de cada dia do mês (null onde não há previsão). */
  dayBalances: Record<string, number | null>
  today: string
}

const toMonthParam = (year: number, monthIndex: number) => `${year}-${pad(monthIndex + 1)}-01`

const failed = (label: string, error: { message?: string } | null | undefined) => {
  if (error) throw new Error(`${label}: ${error.message || 'erro desconhecido'}`)
}

export const loadMonthSummary = async (supabase: any, workspaceId: string, year: number, monthIndex: number, today: string): Promise<MonthSummary> => {
  const { days, start, end } = monthBounds(year, monthIndex)
  const mode: Mode = today < start ? 'future' : today > end ? 'past' : 'current'
  const isFuture = mode === 'future'
  const isCurrent = mode === 'current'
  const prevYear = monthIndex === 0 ? year - 1 : year
  const prevMonth = monthIndex === 0 ? 11 : monthIndex - 1

  const TX_FIELDS = 'id, amount, fees, type, date, done, account_id, credit_card_id, merchant_name, category_id, installment_number, installment_total, categories:category_resolved(name)'
  const [accountsRes, balancesRes, monthTxRes, overdueRes, invoicesRes, payablesRes, recurrencesRes] = await Promise.all([
    supabase.from('accounts').select('id, name, exclude_from_totals').eq('workspace_id', workspaceId).eq('archived', false),
    supabase.rpc('get_balances_for_month', { p_month: toMonthParam(prevYear, prevMonth), p_workspace_id: workspaceId }),
    supabase.from('transactions').select(TX_FIELDS).eq('workspace_id', workspaceId)
      .gte('date', `${start}T00:00:00.000Z`).lte('date', `${end}T23:59:59.999Z`).limit(5000),
    supabase.from('transactions').select(TX_FIELDS).eq('workspace_id', workspaceId).eq('done', false).is('credit_card_id', null).not('account_id', 'is', null)
      .in('type', ['income', 'expense']).lt('date', `${today}T00:00:00.000Z`).order('date', { ascending: true }).limit(100),
    supabase.from('invoices').select('id, credit_card_id, due_date, total_amount, status, credit_cards!inner(name, card_type, archived)')
      .eq('workspace_id', workspaceId).in('status', ['open', 'closed']).neq('credit_cards.card_type', 'benefit'),
    supabase.from('payable_items')
      .select('id, description, amount, due_date, payable_payments(amount), payables!inner(id, creditor, payment_account_id, in_cashflow, closed_at)')
      .eq('workspace_id', workspaceId).eq('payables.in_cashflow', true).is('payables.closed_at', null)
      .not('due_date', 'is', null).lte('due_date', end).order('due_date', { ascending: true }).limit(1000),
    supabase.from('recurrences').select('id, type, merchant_name, amount, anchor_date, next_number, account_id, category_id')
      .eq('workspace_id', workspaceId).eq('kind', 'fixed').eq('active', true).is('ended_at', null).not('account_id', 'is', null),
  ])
  failed('contas', accountsRes.error)
  failed('saldos', balancesRes.error)
  failed('lançamentos do mês', monthTxRes.error)
  failed('pendências atrasadas', overdueRes.error)
  failed('faturas', invoicesRes.error)
  failed('a pagar', payablesRes.error)
  failed('recorrências', recurrencesRes.error)

  const accountNames: Record<string, string> = {}
  const included = new Set<string>()
  const excluded = new Set<string>()
  for (const a of accountsRes.data || []) {
    accountNames[a.id] = a.name
    if (a.exclude_from_totals) excluded.add(a.id)
    else included.add(a.id)
  }

  // A pagar no fluxo (mesma regra de loadCashflowPayables).
  const payables = ((payablesRes.data || []) as any[])
    .map((r) => {
      const paid = (r.payable_payments || []).reduce((s: number, p: any) => s + Number(p.amount), 0)
      return {
        id: r.id as string,
        day: String(r.due_date).slice(0, 10),
        remaining: round2(Number(r.amount) - paid),
        accountId: (r.payables?.payment_account_id ?? '') as string,
        name: r.description ? `${r.payables.creditor} · ${r.description}` : String(r.payables?.creditor ?? 'Dívida'),
      }
    })
    .filter((p) => p.remaining > 0.005 && !!p.accountId && included.has(p.accountId))

  const virtualAll = projectFixedOccurrences((recurrencesRes.data || []) as FixedRecurrenceRow[], end).filter((o) => included.has(o.accountId))
  const virtualEffect = (o: ProjectedOccurrence) => (o.type === 'income' ? o.amount : -o.amount)
  const virtualBeforeMonth = virtualAll.filter((o) => o.day < start).reduce((s, o) => s + virtualEffect(o), 0)
  const virtualInMonth = virtualAll.filter((o) => o.day >= start)

  const unpaid = ((invoicesRes.data || []) as any[]).filter((inv) => Number(inv.total_amount) > 0 && inv.due_date && !inv.credit_cards?.archived)
  const invoicesBeforeMonth = unpaid.filter((inv) => String(inv.due_date).slice(0, 10) < start).reduce((s, inv) => s + Number(inv.total_amount), 0)
    + payables.filter((p) => p.day < start).reduce((s, p) => s + p.remaining, 0)

  const prevRows = ((balancesRes.data || []) as any[]).filter((r) => included.has(r.account_id))
  const base = isFuture
    ? prevRows.reduce((s, r) => s + (Number(r.saldo_previsto) || 0), 0) - invoicesBeforeMonth + virtualBeforeMonth
    : prevRows.reduce((s, r) => s + (Number(r.saldo_atual) || 0), 0)

  const monthTx = (monthTxRes.data || []) as any[]
  const inIncluded = (tx: any) => !tx.credit_card_id && included.has(tx.account_id)
  const dayOf = (tx: any) => String(tx.date).slice(0, 10)
  const accountTx = monthTx.filter(inIncluded)
  const monthInvoices = unpaid.filter((inv) => {
    const due = String(inv.due_date).slice(0, 10)
    return due >= start && due <= end
  })

  const events: BalanceEvent[] = [
    ...accountTx.map((tx) => ({ day: dayOf(tx), effect: balanceEffect(tx.type, tx.amount, tx.fees), done: !!tx.done })),
    ...monthInvoices.map((inv) => ({ day: String(inv.due_date).slice(0, 10), effect: -Number(inv.total_amount), done: false })),
    ...payables.filter((p) => p.day >= start && p.day <= end).map((p) => ({ day: p.day, effect: -p.remaining, done: false })),
    ...virtualInMonth.map((o) => ({ day: o.day, effect: virtualEffect(o), done: false })),
  ]

  const overdueTx = ((overdueRes.data || []) as any[]).filter(inIncluded)
  const overdueBefore = isCurrent
    ? overdueTx.filter((tx) => dayOf(tx) < start).reduce((s, tx) => s + balanceEffect(tx.type, tx.amount, tx.fees), 0) - invoicesBeforeMonth
    : 0

  const series = buildSeries({ days: dayKeysBetween(start, end), today, base, events, overdueBefore })

  // Receitas/despesas do mês (regra dos totais da Home): fora pagamento de
  // fatura e conta fora do total; estorno no cartão abate despesa.
  const isCardPaymentLeg = (tx: any) => CARD_PAYMENT_CATEGORIES.has(tx.categories?.name)
  const txFlow = (tx: any) => {
    if (isCardPaymentLeg(tx) || (!tx.credit_card_id && excluded.has(tx.account_id))) return { income: 0, expense: 0 }
    const amount = Math.abs(Number(tx.amount) || 0)
    const fees = Math.abs(Number(tx.fees) || 0)
    if (tx.type === 'income' && !tx.credit_card_id) return { income: amount - fees, expense: 0 }
    if (tx.type === 'income') return { income: 0, expense: -amount }
    if (tx.type === 'expense') return { income: 0, expense: amount + fees }
    return { income: 0, expense: 0 }
  }
  let income = 0
  let expense = 0
  for (const tx of monthTx) {
    const f = txFlow(tx)
    income += f.income
    expense += f.expense
  }
  for (const o of virtualInMonth) {
    if (o.type === 'income') income += o.amount
    else expense += o.amount
  }

  // Maiores categorias de despesa (inclui despesa fixa prevista).
  const virtualCategoryIds = [...new Set(virtualInMonth.filter((o) => o.type === 'expense' && o.categoryId).map((o) => o.categoryId as string))]
  const virtualCategoryNames: Record<string, string> = {}
  if (virtualCategoryIds.length) {
    const { data: catRows } = await supabase.from('categories_resolved').select('id, name').in('id', virtualCategoryIds)
    for (const c of catRows || []) virtualCategoryNames[c.id] = c.name
  }
  const byCategory = new Map<string, number>()
  const addCategory = (name: string, value: number) => byCategory.set(name, (byCategory.get(name) || 0) + value)
  for (const tx of monthTx) {
    if (tx.type !== 'expense' || isCardPaymentLeg(tx) || (!tx.credit_card_id && excluded.has(tx.account_id))) continue
    addCategory(tx.categories?.name || 'Sem categoria', Math.abs(Number(tx.amount) || 0) + Math.abs(Number(tx.fees) || 0))
  }
  for (const o of virtualInMonth) {
    if (o.type === 'expense') addCategory((o.categoryId && virtualCategoryNames[o.categoryId]) || 'Sem categoria', o.amount)
  }
  const categories = [...byCategory.entries()].map(([name, value]) => ({ name, value: round2(value) })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value)

  // Agenda do mês inteiro (mesma lista da Home, sem os eventos do calendário).
  const recurrenceMeta = (tx: any) => (tx.recurrence_id && tx.installment_total ? `parcela ${tx.installment_number}/${tx.installment_total}` : '')
  const txItem = (tx: any, overdue: boolean): AgendaItem => ({
    day: dayOf(tx),
    overdue,
    name: tx.merchant_name || tx.categories?.name || (tx.type === 'income' ? 'Receita' : 'Despesa'),
    meta: [overdue ? `venceu ${dayMonth(dayOf(tx))}` : recurrenceMeta(tx), accountNames[tx.account_id]].filter(Boolean).join(' · '),
    effect: balanceEffect(tx.type, tx.amount, tx.fees),
  })
  const invoiceItem = (inv: any, overdue: boolean): AgendaItem => {
    const day = String(inv.due_date).slice(0, 10)
    return { day, overdue, name: `Fatura ${inv.credit_cards?.name || 'do cartão'}`, meta: overdue ? `venceu ${dayMonth(day)}` : inv.status === 'closed' ? 'fechada' : 'aberta', effect: -Math.abs(Number(inv.total_amount) || 0) }
  }
  const payableItem = (p: { day: string; remaining: number; accountId: string; name: string }, overdue: boolean): AgendaItem => ({
    day: p.day, overdue, name: p.name,
    meta: [overdue ? `venceu ${dayMonth(p.day)}` : 'a pagar', accountNames[p.accountId]].filter(Boolean).join(' · '),
    effect: -p.remaining,
  })
  const projectedItem = (o: ProjectedOccurrence): AgendaItem => ({
    day: o.day, overdue: false, name: o.name, meta: ['fixa · prevista', accountNames[o.accountId]].filter(Boolean).join(' · '), effect: virtualEffect(o),
  })

  const agenda: AgendaItem[] = []
  const pendingTx = accountTx.filter((tx) => !tx.done && tx.type !== 'transfer')
  if (isCurrent) {
    overdueTx.forEach((tx) => agenda.push(txItem(tx, true)))
    unpaid.filter((inv) => String(inv.due_date).slice(0, 10) < today).forEach((inv) => agenda.push(invoiceItem(inv, true)))
    payables.filter((p) => p.day < today).forEach((p) => agenda.push(payableItem(p, true)))
    pendingTx.filter((tx) => dayOf(tx) >= today).forEach((tx) => agenda.push(txItem(tx, false)))
    monthInvoices.filter((inv) => String(inv.due_date).slice(0, 10) >= today).forEach((inv) => agenda.push(invoiceItem(inv, false)))
    payables.filter((p) => p.day >= today).forEach((p) => agenda.push(payableItem(p, false)))
    virtualInMonth.filter((o) => o.day >= today).forEach((o) => agenda.push(projectedItem(o)))
  } else if (isFuture) {
    pendingTx.forEach((tx) => agenda.push(txItem(tx, false)))
    monthInvoices.forEach((inv) => agenda.push(invoiceItem(inv, false)))
    payables.filter((p) => p.day >= start).forEach((p) => agenda.push(payableItem(p, false)))
    virtualInMonth.forEach((o) => agenda.push(projectedItem(o)))
  } else {
    pendingTx.forEach((tx) => agenda.push(txItem(tx, true)))
    monthInvoices.forEach((inv) => agenda.push(invoiceItem(inv, true)))
    payables.filter((p) => p.day >= start).forEach((p) => agenda.push(payableItem(p, true)))
  }

  const dayBalances: Record<string, number | null> = {}
  series.days.forEach((d, i) => { dayBalances[d] = series.projected[i] })

  return {
    year, monthIndex, mode,
    hasAccounts: included.size > 0,
    todayBalance: series.todayBalance,
    endBalance: series.endBalance,
    min: { value: series.min.value, day: series.days[series.min.index] },
    income: round2(income),
    expense: round2(expense),
    invoices: monthInvoices
      .map((inv) => ({ name: String(inv.credit_cards?.name || 'Cartão'), due: String(inv.due_date).slice(0, 10), amount: Number(inv.total_amount), status: String(inv.status) }))
      .sort((a, b) => a.due.localeCompare(b.due)),
    categories,
    agenda,
    dayBalances,
    today,
  }
}

// ─── Texto ──────────────────────────────────────────────────────────────────

const relativeDayLabel = (key: string, today: string) => {
  const diff = Math.round((new Date(`${key}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000)
  if (diff === 0) return 'Hoje'
  if (diff === 1) return 'Amanhã'
  return `${WEEKDAYS[new Date(`${key}T12:00:00Z`).getUTCDay()]}, ${dayMonth(key)}`
}

const TOP_CATEGORIES = 5

export const formatMonthSummary = (s: MonthSummary): string => {
  const monthLabel = MONTH_NAMES[s.monthIndex]
  const title = `${monthLabel.charAt(0).toUpperCase()}${monthLabel.slice(1)}/${s.year}`
  if (!s.hasAccounts) return `📊 <b>Resumo de ${title}</b>\n${DIVIDER}\nNenhuma conta cadastrada ainda.`

  const head: string[] = []
  if (s.mode === 'past') head.push(`💰 Saldo no fim do mês: <b>${currency(s.endBalance)}</b>`)
  else {
    head.push(s.mode === 'future' ? `💰 Início do mês (previsto): <b>${currency(s.todayBalance)}</b>` : `💰 Saldo nas contas hoje: <b>${currency(s.todayBalance)}</b>`)
    head.push(`🏁 Saldo no fim do mês (previsto): <b>${currency(s.endBalance)}</b>`)
    head.push(`${s.min.value < 0 ? '🔴' : '⚠️'} Menor saldo: <b>${currency(s.min.value)}</b> em ${dayMonth(s.min.day)}`)
  }

  const result = round2(s.income - s.expense)
  const flow = [
    `🟢 Receitas do mês: <b>${currency(s.income)}</b>`,
    `🔴 Despesas do mês: <b>${currency(s.expense)}</b>`,
    `${result < 0 ? '📉' : '📈'} Resultado: <b>${signed(result)}</b>`,
  ]

  const parts: string[] = [`📊 <b>Resumo de ${title}</b>`, DIVIDER, ...head, DIVIDER, ...flow]

  if (s.invoices.length) {
    parts.push(DIVIDER, '💳 <b>Faturas que vencem no mês</b>')
    for (const inv of s.invoices) {
      parts.push(`• ${esc(inv.name)} — vence ${dayMonth(inv.due)} (${inv.status === 'closed' ? 'fechada' : 'aberta'}): ${currency(inv.amount)}`)
    }
  }

  if (s.categories.length) {
    const total = s.categories.reduce((sum, c) => sum + c.value, 0)
    const top = s.categories.slice(0, TOP_CATEGORIES)
    const rest = s.categories.slice(TOP_CATEGORIES).reduce((sum, c) => sum + c.value, 0)
    parts.push(DIVIDER, '🏷️ <b>Maiores gastos</b>')
    for (const c of top) parts.push(`• ${esc(c.name)}: ${currency(c.value)} (${Math.round((c.value / total) * 100)}%)`)
    if (rest > 0) parts.push(`• Outras: ${currency(rest)} (${Math.round((rest / total) * 100)}%)`)
  }

  const agendaTitle = s.mode === 'past' ? 'Não efetivadas no mês' : s.mode === 'future' ? 'Previstos no mês' : 'Próximos dias'
  parts.push(DIVIDER, `📅 <b>${agendaTitle}</b>`)
  if (!s.agenda.length) {
    parts.push(s.mode === 'past' ? 'Tudo efetivado neste mês.' : 'Nada pendente até o fim do mês.')
    return parts.join('\n')
  }

  const sorted = [...s.agenda].sort((a, b) => (a.overdue === b.overdue ? a.day.localeCompare(b.day) : a.overdue ? -1 : 1))
  let currentKey = ''
  for (const item of sorted) {
    const key = item.overdue ? 'overdue' : item.day
    if (key !== currentKey) {
      currentKey = key
      const balance = !item.overdue ? s.dayBalances[item.day] : null
      const label = item.overdue ? '🔴 Atrasadas' : relativeDayLabel(item.day, s.today)
      parts.push(`\n<b>${esc(label)}</b>${balance == null ? '' : ` · saldo ${currency(balance)}`}`)
    }
    parts.push(`${item.effect > 0 ? '🟢' : '🔴'} ${esc(item.name)}${item.meta ? ` <i>(${esc(item.meta)})</i>` : ''}: <b>${signed(item.effect)}</b>`)
  }
  return parts.join('\n')
}
