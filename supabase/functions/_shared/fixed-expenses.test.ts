import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import {
  buildReport,
  diffReports,
  effectiveItem,
  fallbackSummary,
  monthStart,
  nextDropLine,
  type CandidateRow,
  type VariableRow,
} from './fixed-expenses.ts'

const row = (over: Partial<CandidateRow>): CandidateRow => ({
  source: 'subscription',
  source_ref: 'r1',
  label: 'Item',
  kind: 'fixed',
  category_id: null,
  category_name: null,
  current_amount: 100,
  avg_amount: 100,
  months_seen: null,
  ends_on: null,
  account_id: null,
  credit_card_id: null,
  series: null,
  item_id: null,
  status: null,
  expected_amount: null,
  item_label: null,
  item_kind: null,
  item_ends_on: null,
  decided_by: null,
  notes: null,
  ...over,
})

const REF = '2026-12-01'

Deno.test('monthStart normaliza para o dia 1', () => {
  assertEquals(monthStart('2026-12-17'), '2026-12-01')
  assertEquals(monthStart('2027-01-01'), '2027-01-01')
})

Deno.test('effectiveItem usa os ajustes do usuário quando existem', () => {
  const it = effectiveItem(row({ label: 'CONTA VIVO', current_amount: 345.04, item_label: 'Vivo', expected_amount: 340, item_kind: 'fixed' }))
  assertEquals(it.label, 'Vivo')
  assertEquals(it.amount, 340)
  const raw = effectiveItem(row({ current_amount: null, avg_amount: null }))
  assertEquals(raw.amount, 0)
})

Deno.test('buildReport soma só confirmados e separa os a confirmar', () => {
  const rows = [
    row({ source_ref: 'a', label: 'Escola', current_amount: 2331, status: 'confirmed' }),
    row({ source_ref: 'b', label: 'Caixa', kind: 'term', current_amount: 1926.96, ends_on: '2038-09-01', status: 'confirmed', source: 'payable' }),
    row({ source_ref: 'c', label: 'Sacolão', current_amount: 93, status: 'dismissed', source: 'merchant' }),
    row({ source_ref: 'd', label: 'Vivo', current_amount: 345.04, status: null, source: 'merchant' }),
  ]
  const r = buildReport(rows, REF)
  assertEquals(r.items.map((i) => i.label), ['Escola', 'Caixa'])
  assertEquals(r.to_confirm.map((i) => i.label), ['Vivo'])
  assertEquals(r.totals, { fixed: 2331, term: 1926.96, committed: 4257.96, to_confirm: 345.04, to_confirm_count: 1, items_count: 2, variable: 0 })
})

Deno.test('buildReport ignora item com prazo já vencido', () => {
  const rows = [row({ kind: 'term', ends_on: '2026-11-01', status: 'confirmed', current_amount: 500 })]
  const r = buildReport(rows, REF)
  assertEquals(r.items.length, 0)
  assertEquals(r.totals.committed, 0)
  assertEquals(r.timeline, [{ month: '2026-12', committed: 0, ending: [] }])
})

Deno.test('timeline: só os meses em que o total muda, com quem sai', () => {
  const rows = [
    row({ source_ref: 'f', label: 'Escola', current_amount: 2331, status: 'confirmed' }),
    row({ source_ref: 'e', label: 'Empréstimo', kind: 'term', current_amount: 448.09, ends_on: '2027-01-01', status: 'confirmed' }),
    row({ source_ref: 'v', label: 'Vitória', kind: 'term', current_amount: 516, ends_on: '2027-02-01', status: 'confirmed' }),
    row({ source_ref: 't', label: 'TikTok', kind: 'term', current_amount: 61, ends_on: '2027-02-01', status: 'confirmed' }),
  ]
  const r = buildReport(rows, REF)
  assertEquals(r.timeline, [
    { month: '2026-12', committed: 3356.09, ending: [] },
    { month: '2027-02', committed: 2908, ending: ['Empréstimo'] },
    { month: '2027-03', committed: 2331, ending: ['Vitória', 'TikTok'] },
  ])
})

Deno.test('buildReport com lista vazia', () => {
  const r = buildReport([], REF)
  assertEquals(r.items, [])
  assertEquals(r.to_confirm, [])
  assertEquals(r.totals.committed, 0)
  assertEquals(r.timeline.length, 1)
})

Deno.test('diffReports: entrou, saiu e mudou de valor', () => {
  const prev = buildReport([
    row({ source_ref: 'a', label: 'Escola', current_amount: 2331, status: 'confirmed' }),
    row({ source_ref: 'b', label: 'Condomínio', current_amount: 1222, status: 'confirmed' }),
    row({ source_ref: 'c', label: 'Seguro', current_amount: 98, status: 'confirmed' }),
  ], '2026-11-01')
  const curr = buildReport([
    row({ source_ref: 'a', label: 'Escola', current_amount: 2331, status: 'confirmed' }),
    row({ source_ref: 'b', label: 'Condomínio', current_amount: 1339.13, status: 'confirmed' }),
    row({ source_ref: 'd', label: 'Contabilizei', current_amount: 195, status: 'confirmed' }),
  ], REF)
  const d = diffReports(prev, curr)
  assertEquals(d.added.map((i) => i.label), ['Contabilizei'])
  assertEquals(d.removed.map((i) => i.label), ['Seguro'])
  assertEquals(d.changed.map((c) => [c.item.label, c.from, c.to]), [['Condomínio', 1222, 1339.13]])
  assertEquals(d.delta_committed, 214.13)
})

Deno.test('diffReports sem relatório anterior', () => {
  const curr = buildReport([row({ status: 'confirmed' })], REF)
  const d = diffReports(null, curr)
  assertEquals(d.added.length, 0)
  assertEquals(d.delta_committed, null)
})

Deno.test('nextDropLine e fallbackSummary', () => {
  const r = buildReport([
    row({ source_ref: 'f', label: 'Escola', current_amount: 2331, status: 'confirmed' }),
    row({ source_ref: 'e', label: 'Empréstimo', kind: 'term', current_amount: 448.09, ends_on: '2027-01-01', status: 'confirmed' }),
  ], REF)
  assertEquals(nextDropLine(r), 'Em fev/2027 o total cai para R$ 2.331,00 (sai: Empréstimo).')
  const text = fallbackSummary(r, diffReports(null, r))
  assertEquals(text.includes('R$ 2.779,09'), true)
  assertEquals(text.includes('dezembro/2026'), true)
  assertEquals(nextDropLine(buildReport([], REF)), null)
})

Deno.test('parseSummary lê o JSON da IA e recusa resposta vazia ou quebrada', async () => {
  const { parseSummary } = await import('./fixed-expenses.ts')
  assertEquals(parseSummary('{"summary":"**Total** R$ 9.665,40"}'), '**Total** R$ 9.665,40')
  assertEquals(parseSummary('```json\n{"summary":"ok"}\n```'), 'ok')
  assertEquals(parseSummary('{"summary":"  "}'), null)
  assertEquals(parseSummary('texto solto'), null)
  assertEquals(parseSummary(null), null)
})

const variable = (over: Partial<VariableRow>): VariableRow => ({
  category_id: 'c1', category_name: 'Supermercado', parent_name: 'Alimentação',
  avg_amount: 2083.4, current_amount: 1531, months_seen: 6, series: null, ...over,
})

Deno.test('buildReport: onde paga e gastos que variam', () => {
  const rows = [
    row({ source_ref: 'a', label: 'Vivo', current_amount: 345, status: 'confirmed', credit_card_id: 'card-1' }),
    row({ source_ref: 'b', label: 'Escola', current_amount: 2331, status: 'confirmed', account_id: 'acc-1' }),
    row({ source_ref: 'c', label: 'Sem meio', current_amount: 10, status: 'confirmed' }),
  ]
  const r = buildReport(rows, REF, {
    paymentNames: { 'card-1': 'Cartão Mercado Pago', 'acc-1': 'Conta C6' },
    variable: [variable({}), variable({ category_id: 'c2', category_name: 'Feira', avg_amount: '1121.2', current_amount: '811' })],
  })
  assertEquals(r.items.map((i) => i.payment), ['Conta C6', 'Cartão Mercado Pago', null])
  assertEquals(r.variable.map((v) => [v.label, v.avg_amount, v.amount]), [['Supermercado', 2083.4, 1531], ['Feira', 1121.2, 811]])
  assertEquals(r.totals.variable, 3204.6)
  assertEquals(r.totals.committed, 2686)
})

Deno.test('buildReport sem gastos variáveis mantém total zero', () => {
  const r = buildReport([], REF)
  assertEquals(r.variable, [])
  assertEquals(r.totals.variable, 0)
})

Deno.test('shiftMonth anda meses e vira o ano', async () => {
  const { shiftMonth } = await import('./fixed-expenses.ts')
  assertEquals(shiftMonth('2026-12-01', 1), '2027-01-01')
  assertEquals(shiftMonth('2026-12-15', -12), '2025-12-01')
  assertEquals(shiftMonth('2027-01-01', -1), '2026-12-01')
  assertEquals(shiftMonth('2026-03-01', 0), '2026-03-01')
})

Deno.test('prévia: itens que acabam no mês atual saem do mês seguinte', () => {
  const rows = [
    row({ source_ref: 'a', label: 'Escola', current_amount: 2331, status: 'confirmed' }),
    row({ source_ref: 'b', label: 'Acaba em dezembro', kind: 'term', current_amount: 100, ends_on: '2026-12-01', status: 'confirmed' }),
  ]
  const r = buildReport(rows, '2027-01-01')
  assertEquals(r.items.map((i) => i.label), ['Escola'])
  assertEquals(r.totals.committed, 2331)
})
