import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  addMonthsClamped, buildSeries, formatMonthSummary, loadMonthSummary, parseMonthArg, projectFixedOccurrences, todayInBrasilia,
  type MonthSummary,
} from './telegram-month-summary.ts'

Deno.test('todayInBrasilia usa o dia de Brasília, não o UTC', () => {
  // 01:30 UTC de 28/10 ainda é 27/10 22:30 em Brasília.
  assertEquals(todayInBrasilia(new Date('2026-10-28T01:30:00Z')), '2026-10-27')
  assertEquals(todayInBrasilia(new Date('2026-10-28T12:00:00Z')), '2026-10-28')
})

Deno.test('parseMonthArg entende vazio, próximo, anterior, número e nome', () => {
  const today = '2026-10-28'
  assertEquals(parseMonthArg('', today), { year: 2026, monthIndex: 9 })
  assertEquals(parseMonthArg('proximo', today), { year: 2026, monthIndex: 10 })
  assertEquals(parseMonthArg('próximo', today), { year: 2026, monthIndex: 10 })
  assertEquals(parseMonthArg('anterior', today), { year: 2026, monthIndex: 8 })
  assertEquals(parseMonthArg('11', today), { year: 2026, monthIndex: 10 })
  assertEquals(parseMonthArg('11/2027', today), { year: 2027, monthIndex: 10 })
  assertEquals(parseMonthArg('2026-12', today), { year: 2026, monthIndex: 11 })
  assertEquals(parseMonthArg('novembro', today), { year: 2026, monthIndex: 10 })
  assertEquals(parseMonthArg('MARÇO', today), { year: 2026, monthIndex: 2 })
  assertEquals(parseMonthArg('jan/27', today), { year: 2027, monthIndex: 0 })
  assertEquals(parseMonthArg('13', today), null)
  assertEquals(parseMonthArg('xyz', today), null)
  // virada de ano
  assertEquals(parseMonthArg('proximo', '2026-12-10'), { year: 2027, monthIndex: 0 })
  assertEquals(parseMonthArg('anterior', '2026-01-10'), { year: 2025, monthIndex: 11 })
})

Deno.test('addMonthsClamped limita o dia ao último do mês', () => {
  assertEquals(addMonthsClamped('2026-10-31', 1), '2026-11-30')
  assertEquals(addMonthsClamped('2026-10-31', 4), '2027-02-28')
  assertEquals(addMonthsClamped('2026-10-31', 2), '2026-12-31')
  assertEquals(addMonthsClamped('2026-10-15', 14), '2027-12-15')
})

Deno.test('projectFixedOccurrences gera só o que o cron ainda não gerou', () => {
  const rows = [
    { id: 'a', type: 'income', merchant_name: 'Salário fim', amount: '9468.69', anchor_date: '2026-10-31', next_number: 2, account_id: 'c1', category_id: null },
    { id: 'b', type: 'transfer', merchant_name: 'x', amount: 1, anchor_date: '2026-10-15', next_number: 1, account_id: 'c1', category_id: null },
    { id: 'c', type: 'expense', merchant_name: 'sem conta', amount: 1, anchor_date: '2026-10-15', next_number: 1, account_id: null, category_id: null },
  ]
  assertEquals(projectFixedOccurrences(rows, '2026-11-30').map((o) => `${o.day} ${o.name}`), ['2026-11-30 Salário fim'])
  assertEquals(projectFixedOccurrences(rows, '2026-10-31'), [])
  assertEquals(projectFixedOccurrences([], '2026-12-31'), [])
})

Deno.test('buildSeries: mês atual junta saldo real até hoje e previsão depois', () => {
  const days = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']
  const series = buildSeries({
    days, today: '2026-10-02', base: 100,
    events: [
      { day: '2026-10-01', effect: 50, done: true },
      { day: '2026-10-02', effect: -20, done: true },
      { day: '2026-10-03', effect: -200, done: false },
      { day: '2026-10-04', effect: 1000, done: false },
    ],
    overdueBefore: 0,
  })
  assertEquals(series.mode, 'current')
  assertEquals(series.todayBalance, 130)
  assertEquals(series.endBalance, 930)
  assertEquals(series.min, { value: -70, index: 2 })
  assertEquals(series.actual, [150, 130, null, null])
  assertEquals(series.projected, [null, 130, -70, 930])
})

Deno.test('buildSeries: mês futuro parte da base e soma tudo', () => {
  const series = buildSeries({
    days: ['2026-11-01', '2026-11-02'], today: '2026-10-28', base: 500,
    events: [{ day: '2026-11-02', effect: 300, done: false }], overdueBefore: 0,
  })
  assertEquals(series.mode, 'future')
  assertEquals(series.todayBalance, 500)
  assertEquals(series.endBalance, 800)
})

Deno.test('buildSeries: mês passado só conta efetivadas', () => {
  const series = buildSeries({
    days: ['2026-09-29', '2026-09-30'], today: '2026-10-28', base: 10,
    events: [{ day: '2026-09-30', effect: 5, done: true }, { day: '2026-09-30', effect: 999, done: false }], overdueBefore: 0,
  })
  assertEquals(series.mode, 'past')
  assertEquals(series.endBalance, 15)
})

const baseSummary = (over: Partial<MonthSummary> = {}): MonthSummary => ({
  year: 2026, monthIndex: 10, mode: 'future', hasAccounts: true,
  todayBalance: 1000, endBalance: 5000, min: { value: -50, day: '2026-11-05' },
  income: 15268.69, expense: 3000, invoices: [], categories: [], agenda: [], dayBalances: {}, today: '2026-10-28',
  ...over,
})

Deno.test('formatMonthSummary: cabeçalho, totais e agenda por dia', () => {
  const text = formatMonthSummary(baseSummary({
    invoices: [{ name: 'Cartão A & B', due: '2026-11-04', amount: 11885.11, status: 'open' }],
    categories: [{ name: 'Feira', value: 750 }, { name: 'Restaurante', value: 250 }],
    agenda: [
      { day: '2026-11-30', overdue: false, name: 'Salário', meta: 'fixa · prevista', effect: 9468.69 },
      { day: '2026-11-10', overdue: false, name: 'CAIXA · Parcela 2', meta: 'a pagar', effect: -1925.3 },
    ],
    dayBalances: { '2026-11-10': 100, '2026-11-30': 5000 },
  }))
  assert(text.includes('Resumo de Novembro/2026'))
  assert(text.includes('Início do mês (previsto)'))
  assert(text.includes('Saldo no fim do mês (previsto)'))
  assert(text.includes('Menor saldo'))
  assert(text.includes('05/11'))
  assert(text.includes('Cartão A &amp; B'), 'escapa HTML')
  assert(text.includes('75%'), 'percentual da maior categoria')
  // ordem por dia: 10/11 antes de 30/11
  assert(text.indexOf('CAIXA') < text.indexOf('Salário'))
  assert(text.includes('+') && text.includes('−'))
})

Deno.test('formatMonthSummary: sem agenda e sem contas', () => {
  assert(formatMonthSummary(baseSummary({ agenda: [] })).includes('Nada pendente até o fim do mês.'))
  assert(formatMonthSummary(baseSummary({ mode: 'past', agenda: [] })).includes('Tudo efetivado neste mês.'))
  assert(formatMonthSummary(baseSummary({ hasAccounts: false })).includes('Nenhuma conta cadastrada'))
})

Deno.test('formatMonthSummary: atrasadas vêm primeiro e mês passado não tem previsão', () => {
  const text = formatMonthSummary(baseSummary({
    mode: 'current',
    agenda: [
      { day: '2026-11-02', overdue: false, name: 'Futuro', meta: '', effect: -10 },
      { day: '2026-10-01', overdue: true, name: 'Velho', meta: 'venceu 01/10', effect: -5 },
    ],
  }))
  assert(text.indexOf('Atrasadas') < text.indexOf('Futuro'))
  const past = formatMonthSummary(baseSummary({ mode: 'past' }))
  assert(past.includes('Saldo no fim do mês'))
  assert(!past.includes('Menor saldo'))
})

// Cliente falso: cada tabela devolve o que o teste definir; só registra o filtro de workspace.
const fakeSupabase = (tables: Record<string, any[]>, balances: any[] = []) => {
  const calls: { table: string; workspace: string | null }[] = []
  const builder = (table: string) => {
    const state = { workspace: null as string | null }
    const chain: any = new Proxy({}, {
      get: (_t, prop) => {
        if (prop === 'then') return (resolve: any) => { calls.push({ table, workspace: state.workspace }); resolve({ data: tables[table] ?? [], error: null }) }
        if (prop === 'eq') return (col: string, val: string) => { if (col === 'workspace_id') state.workspace = val; return chain }
        return () => chain
      },
    })
    return chain
  }
  return { calls, client: { from: builder, rpc: async () => ({ data: balances, error: null }) } }
}

Deno.test('loadMonthSummary: mês futuro soma pendente, fatura, dívida e salário previsto', async () => {
  const fake = fakeSupabase({
    accounts: [{ id: 'mp', name: 'Conta MP', exclude_from_totals: false }],
    transactions: [
      { id: 't1', amount: 5800, fees: 0, type: 'income', date: '2026-11-13T00:00:00+00:00', done: false, account_id: 'mp', credit_card_id: null, merchant_name: 'Salário 15', categories: { name: 'Salário' } },
    ],
    invoices: [{ id: 'i1', credit_card_id: 'c1', due_date: '2026-11-04', total_amount: 1000, status: 'open', credit_cards: { name: 'Cartão MP', card_type: 'standard', archived: false } }],
    payable_items: [{ id: 'p1', description: 'Parcela 2', amount: 400, due_date: '2026-11-10', payable_payments: [], payables: { id: 'd1', creditor: 'CAIXA', payment_account_id: 'mp', in_cashflow: true, closed_at: null } }],
    recurrences: [{ id: 'r1', type: 'income', merchant_name: 'Salário fim', amount: 9468.69, anchor_date: '2026-10-31', next_number: 2, account_id: 'mp', category_id: null }],
  }, [{ account_id: 'mp', saldo_atual: 100, saldo_previsto: 200 }])

  const summary = await loadMonthSummary(fake.client, 'ws-1', 2026, 10, '2026-10-28')
  assertEquals(summary.mode, 'future')
  // base 200 (previsto de outubro) + 5800 − 1000 (fatura) − 400 (parcela) + 9468,69 (salário previsto)
  assertEquals(summary.endBalance, 14068.69)
  assertEquals(summary.income, 15268.69)
  assertEquals(summary.invoices.length, 1)
  assertEquals(summary.agenda.map((a) => a.name).sort(), ['CAIXA · Parcela 2', 'Fatura Cartão MP', 'Salário 15', 'Salário fim'])
  // toda consulta filtra pelo workspace
  for (const call of fake.calls) assertEquals(call.workspace, 'ws-1', `sem filtro de workspace em ${call.table}`)
})
