// deno-lint-ignore-file no-explicit-any
// Rodar: deno test supabase/functions/_shared/cato-cashflow.test.ts

import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  addMonths,
  brasiliaToday,
  buildCashflowExecutors,
  buildCashflowSummaryContext,
  buildPayablesContext,
  endOfMonth,
  estimateCharges,
  mergeProjection,
  type PayableItemRow,
  resolveProjectionDays,
  subscriptionOccurrences,
  summarizePayables,
} from './cato-cashflow.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS = 'ws-a'
// 05/11/2026 12:00 em Brasília (15:00 UTC).
const NOW = new Date('2026-11-05T15:00:00Z')
const TODAY = '2026-11-05'

const debt = (over: Partial<NonNullable<PayableItemRow['payables']>> = {}): NonNullable<PayableItemRow['payables']> => ({
  id: 'p-fin', creditor: 'Caixa', kind: 'financing', in_cashflow: true, closed_at: null,
  fine_mode: 'fixed', fine_pct: 2, fine_cap_pct: null, interest_monthly_pct: 1,
  payment_account: { name: 'Conta Caixa' }, ...over,
})

function payableRows(): PayableItemRow[] {
  const loan = debt({ id: 'p-loan', creditor: 'Mercado Pago', kind: 'loan', in_cashflow: false, payment_account: null })
  return [
    // financiamento: 3 parcelas, a 1ª paga
    { id: 'f1', description: null, amount: 1922.21, due_date: '2026-10-10', installment_number: 1, payable_payments: [{ amount: 1922.21 }], payables: debt() },
    { id: 'f2', description: null, amount: 1925.4, due_date: '2026-11-10', installment_number: 2, payable_payments: [], payables: debt() },
    { id: 'f3', description: null, amount: 1928.1, due_date: '2026-12-10', installment_number: 3, payable_payments: [], payables: debt() },
    // empréstimo fora do fluxo: 2/4 vencida, 3/4 no mês
    { id: 'l1', description: 'Condomínio 1/4', amount: 448.09, due_date: '2026-10-05', installment_number: 1, payable_payments: [{ amount: 448.09 }], payables: loan },
    { id: 'l2', description: 'Condomínio 2/4', amount: 448.09, due_date: '2026-11-02', installment_number: 2, payable_payments: [{ amount: 100 }], payables: loan },
    { id: 'l3', description: 'Condomínio 3/4', amount: 448.09, due_date: '2026-11-20', installment_number: 3, payable_payments: [], payables: loan },
    { id: 'l4', description: 'Condomínio 4/4', amount: 448.09, due_date: '2027-01-05', installment_number: 4, payable_payments: [], payables: loan },
    // dívida sem vencimento e dívida encerrada
    { id: 'x1', description: 'IPTU ativa', amount: 900, due_date: null, payable_payments: [], payables: debt({ id: 'p-iptu', creditor: 'Prefeitura', kind: 'tax', in_cashflow: false }) },
    { id: 'z1', description: null, amount: 50, due_date: '2026-11-15', payable_payments: [], payables: debt({ id: 'p-closed', creditor: 'Velha', closed_at: '2026-10-01' }) },
  ]
}

Deno.test('datas: hoje em Brasília, fim do mês e soma de meses como o Postgres', () => {
  assertEquals(brasiliaToday(new Date('2026-11-06T02:30:00Z')), '2026-11-05') // 23:30 em Brasília
  assertEquals(endOfMonth('2026-02-10'), '2026-02-28')
  assertEquals(addMonths('2026-01-31', 1), '2026-02-28')
  assertEquals(addMonths('2026-12-10', 1), '2027-01-10')
  assertEquals(addMonths('2026-11-10', 12), '2027-11-10')
})

Deno.test('resolveProjectionDays: padrão fim do mês, end_date, days e erros', () => {
  assertEquals(resolveProjectionDays({}, TODAY), { days: 25 })
  assertEquals(resolveProjectionDays({ end_date: '2026-11-30' }, TODAY), { days: 25 })
  assertEquals(resolveProjectionDays({ end_date: TODAY }, TODAY), { days: 1 })
  assertEquals(resolveProjectionDays({ days: 9999 }, TODAY), { days: 366 })
  assert('error' in resolveProjectionDays({ end_date: '2026-11-01' }, TODAY))
  assert('error' in resolveProjectionDays({ end_date: '30/11/2026' }, TODAY))
  assert('error' in resolveProjectionDays({ days: 0 }, TODAY))
  // fim do mês = hoje → ainda projeta 1 dia
  assertEquals(resolveProjectionDays({}, '2026-11-30'), { days: 1 })
})

Deno.test('subscriptionOccurrences: só de hoje até o fim, repetindo pela frequência', () => {
  const occ = subscriptionOccurrences([
    { name: 'Condomínio', amount: 1339.13, frequency: 'monthly', next_due_date: '2026-12-10', accounts: { name: 'Conta MP' } },
    { name: 'Meli+', amount: 133.9, frequency: 'monthly', next_due_date: '2026-11-09', credit_cards: { name: 'Cartão MP' } },
    { name: 'Semanal', amount: 10, frequency: 'weekly', next_due_date: '2026-11-20', accounts: { name: 'Conta MP' } },
    { name: 'Atrasada', amount: 5, frequency: 'monthly', next_due_date: '2026-11-01', accounts: { name: 'Conta MP' } },
    { name: 'Zero', amount: 0, frequency: 'monthly', next_due_date: '2026-11-10' },
    { name: 'Estranha', amount: 1, frequency: 'daily', next_due_date: '2026-11-10' },
  ], TODAY, '2026-11-30')
  assertEquals(occ.map((o) => `${o.date} ${o.name}`), [
    '2026-11-09 Meli+',
    '2026-11-10 Estranha', // frequência desconhecida: só a 1ª
    '2026-11-20 Semanal',
    '2026-11-27 Semanal',
  ])
  assertEquals(occ[0].card, 'Cartão MP')
})

Deno.test('mergeProjection: recalcula curva, pior saldo e período negativo', () => {
  const merged = mergeProjection({
    today: TODAY, last_day: '2026-11-30', start_balance: 2357.94,
    events: [
      { date: '2026-11-05', name: 'Colégio', amount: -2330.83, kind: 'transaction', account: 'Conta MP' },
      { date: '2026-11-10', name: 'Caixa', amount: -1922.21, kind: 'payable', account: 'Conta Caixa' },
      { date: '2026-11-13', name: 'Salário', amount: 5800, kind: 'transaction', account: 'Conta MP' },
      { date: '2026-11-30', name: 'Salário', amount: 9468.69, kind: 'transaction', account: 'Conta MP' },
    ],
  }, [{ date: '2026-11-10', name: 'Assinatura Condomínio', amount: -1339.13, kind: 'subscription', account: 'Conta MP' }])

  assertEquals(merged.start_balance, 2357.94)
  assertEquals(merged.min, { date: '2026-11-10', balance: -3234.23 })
  assertEquals(merged.negative_from, '2026-11-10')
  assertEquals(merged.negative_to, '2026-11-12')
  assertEquals(merged.final_balance, 12034.46)
  assertEquals(merged.total_out, 5592.17)
  assertEquals(merged.total_in, 15268.69)
  // no mesmo dia, a maior saída primeiro
  assertEquals(merged.events.map((e) => e.name).slice(1, 3), ['Caixa', 'Assinatura Condomínio'])
  assertEquals(merged.events.at(-1)!.balance_after, 12034.46)
})

Deno.test('mergeProjection: sem eventos, pior saldo é o de hoje; negativo até o fim', () => {
  const empty = mergeProjection({ today: TODAY, last_day: '2026-11-30', start_balance: 10, events: [] }, [])
  assertEquals(empty.min, { date: TODAY, balance: 10 })
  assertEquals(empty.negative_from, null)
  const neg = mergeProjection({ today: TODAY, last_day: '2026-11-30', start_balance: 10, events: [{ date: '2026-11-20', name: 'x', amount: -50, kind: 'transaction', account: null }] }, [])
  assertEquals(neg.min, { date: '2026-11-20', balance: -40 })
  assertEquals([neg.negative_from, neg.negative_to], ['2026-11-20', '2026-11-30'])
})

Deno.test('estimateCharges: mesma regra da tela (multa fixa/diária com teto + juros pro rata)', () => {
  const rule = debt()
  assertEquals(estimateCharges(rule, 1000, '2026-11-10', '2026-11-10'), { daysLate: 0, total: 0 })
  assertEquals(estimateCharges(rule, 1000, '2026-11-10', '2026-11-13'), { daysLate: 3, total: 21 }) // 20 + 1
  const iptu = debt({ fine_mode: 'daily', fine_pct: 0.33, fine_cap_pct: 20, interest_monthly_pct: 1 })
  assertEquals(estimateCharges(iptu, 334.68, '2026-01-01', '2026-11-05').total, 101.29) // 66,93 (teto 20%) + 34,36
  assertEquals(estimateCharges(null, 1000, '2026-11-01', TODAY).total, 0)
})

Deno.test('summarizePayables: vencidos + período, parcela N/M, fora do fluxo e encerradas', () => {
  const { items, debts } = summarizePayables(payableRows(), TODAY, '2026-11-30')
  assertEquals(items.map((i) => `${i.due_date} ${i.creditor} ${i.installment} ${i.remaining} ${i.status} ${i.in_cashflow}`), [
    '2026-11-02 Mercado Pago 2/4 348.09 overdue false',
    '2026-11-10 Caixa 2/3 1925.4 upcoming true',
    '2026-11-20 Mercado Pago 3/4 448.09 upcoming false',
  ])
  assertEquals(items[0].days_late, 3)
  assertEquals(items[0].estimated_charges_if_paid_today, 7.3) // 6,96 + 0,34
  assert(!items.some((i) => i.creditor === 'Velha'))

  const loan = debts.find((d) => d.creditor === 'Mercado Pago')!
  assertEquals(loan.remaining_total, 1244.27)
  assertEquals(loan.overdue_total, 348.09)
  assertEquals(loan.next_due, { date: '2026-11-20', amount: 448.09 })
  assertEquals(debts.find((d) => d.creditor === 'Prefeitura')!.next_due, null)

  const withoutDue = summarizePayables(payableRows(), TODAY, '2026-11-30', { includeWithoutDue: true, onlyCashflow: false }).items
  assert(withoutDue.some((i) => i.status === 'no_due' && i.creditor === 'Prefeitura'))
  const onlyFlow = summarizePayables(payableRows(), TODAY, '2026-11-30', { onlyCashflow: true }).items
  assertEquals(onlyFlow.map((i) => i.creditor), ['Caixa'])
})

function fakeDb() {
  return makeFakeSupabase({
    payable_items: payableRows().map((r) => ({ ...r, workspace_id: WS })) as unknown as Record<string, unknown>[],
    subscriptions: [
      { workspace_id: WS, active: true, name: 'Condomínio', amount: 1339.13, frequency: 'monthly', next_due_date: '2026-11-10', account_id: 'acc', accounts: { name: 'Conta MP' } },
      { workspace_id: WS, active: true, name: 'Meli+', amount: 133.9, frequency: 'monthly', next_due_date: '2026-11-09', credit_card_id: 'cc', credit_cards: { name: 'Cartão MP' } },
      { workspace_id: 'outro', active: true, name: 'De outro espaço', amount: 999, frequency: 'monthly', next_due_date: '2026-11-08', accounts: { name: 'X' } },
    ],
  }, {
    get_cashflow_projection: () => ({
      data: {
        today: TODAY, last_day: '2026-11-30', start_balance: 2357.94,
        events: [
          { date: '2026-11-05', name: 'Colégio', amount: -2330.83, kind: 'transaction', account: 'Conta MP' },
          { date: '2026-11-10', name: 'Caixa', amount: -1925.4, kind: 'payable', account: 'Conta Caixa' },
          { date: '2026-11-13', name: 'Salário', amount: 5800, kind: 'transaction', account: 'Conta MP' },
        ],
        account_warnings: [{ account_id: 'acc', account: 'Conta Caixa', date: '2026-11-10', balance: -1925.4 }],
      },
      error: null,
    }),
  })
}

Deno.test('get_cashflow_projection: chama o RPC com o período, soma assinatura em conta e separa cartão e A pagar fora do fluxo', async () => {
  const fake = fakeDb()
  const exec = buildCashflowExecutors(fake, WS, () => NOW)
  const r: any = await exec.get_cashflow_projection({})
  assertEquals(fake.rpcCalls[0], { name: 'get_cashflow_projection', args: { p_workspace_id: WS, p_days: 25 } })
  assertEquals(r.min, { date: '2026-11-10', balance: -3237.42 })
  assert(r.events.some((e: any) => e.kind === 'subscription' && e.name === 'Assinatura Condomínio'))
  assert(!r.events.some((e: any) => e.name.includes('De outro espaço')))
  assertEquals(r.card_subscriptions, [{ date: '2026-11-09', name: 'Meli+', amount: 133.9, card: 'Cartão MP' }])
  assertEquals(r.payables_outside_cashflow.map((p: any) => p.installment), ['2/4', '3/4'])
  assertEquals(r.payables_outside_cashflow_total, 796.18)
  assertEquals(r.account_warnings, [{ account: 'Conta Caixa', date: '2026-11-10', balance: -1925.4 }])
})

Deno.test('get_cashflow_projection: valida datas e repassa erro do banco', async () => {
  const exec = buildCashflowExecutors(fakeDb(), WS, () => NOW)
  assert('error' in await exec.get_cashflow_projection({ end_date: 'amanhã' }))
  const broken = makeFakeSupabase({}, { get_cashflow_projection: () => ({ data: null, error: { message: 'Access denied' } }) })
  const r: any = await buildCashflowExecutors(broken, WS, () => NOW).get_cashflow_projection({ days: 10 })
  assertEquals(r.error, 'Não consegui calcular a projeção: Access denied')
})

Deno.test('get_payables: padrão 30 dias, totais e validação', async () => {
  const exec = buildCashflowExecutors(fakeDb(), WS, () => NOW)
  const r: any = await exec.get_payables({})
  assertEquals(r.end_date, '2026-12-05')
  assertEquals(r.items.map((i: any) => i.installment), ['2/4', '2/3', '3/4']) // 3/3 Caixa (10/12) fica fora
  assertEquals(r.total_outside_cashflow, 796.18)
  assert('error' in await exec.get_payables({ end_date: '2026-13-01' }))
})

Deno.test('contexto: resumo do fluxo e do A pagar', async () => {
  const flow = await buildCashflowSummaryContext(fakeDb(), WS, NOW)
  assert(flow.includes('Pior saldo'), flow)
  assert(flow.includes('10/11'), flow)
  assert(flow.includes('FORA do fluxo'), flow)
  const payables = await buildPayablesContext(fakeDb(), WS, NOW)
  assert(payables.includes('NÃO aparecem em query_transactions'), payables)
  assert(payables.includes('Mercado Pago (Empréstimo, FORA do fluxo de caixa)'), payables)
  assert(payables.includes('vencido há 3 dia(s)'), payables)
  assertEquals(await buildPayablesContext(makeFakeSupabase({ payable_items: [] }), WS, NOW), '')
})

Deno.test('get_payables: reembolso por dívida e item já pedido', () => {
  const psi = debt({
    id: 'p-psi', creditor: 'Psicóloga', kind: 'service', in_cashflow: false, payment_account: null,
    receivables: [
      { total_amount: 600, closed_at: null, written_off_amount: 0, receivable_payments: [{ amount: 200 }] },
      { total_amount: 300, closed_at: '2026-10-30', written_off_amount: 90, receivable_payments: [{ amount: 210 }] },
    ],
  })
  const rows: PayableItemRow[] = [
    { id: 's1', description: 'Sessão 1', amount: 300, due_date: '2026-11-03', payable_payments: [], receivable_payable_items: { receivable_id: 'rv1' }, payables: psi },
    { id: 's2', description: 'Sessão 2', amount: 300, due_date: '2026-11-10', payable_payments: [], receivable_payable_items: null, payables: psi },
  ]
  const { items, debts } = summarizePayables(rows, TODAY, '2026-11-30')
  assertEquals(items.map((i) => i.reimbursement_requested), [true, false])
  assertEquals(debts[0].reimbursement, { requested: 900, received: 410, not_paid: 90, open_requests: 1 })
  const plain = summarizePayables(payableRows(), TODAY, '2026-11-30').debts
  assert(plain.every((d) => d.reimbursement === undefined))
})
