// Rodar: deno test tests/unit/timeline.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildBalanceSeries, dayKeysBetween } from '../../src/utils/dashboardProjection.ts'
import { buildTimeline, type TimelineEntry } from '../../src/utils/timeline.ts'

const days = dayKeysBetween('2026-11-01', '2026-11-05')

// Saldo 1.000; fatura de 1.500 vence dia 2; salário de 2.000 dia 4.
// Compras no cartão: 100 no dia 1 e 50 no dia 3 (vão pra fatura seguinte).
const items: (TimelineEntry & { name: string })[] = [
  { name: 'fatura', day: '2026-11-02', layer: 'fatura', value: -1500 },
  { name: 'salário', day: '2026-11-04', layer: 'conta', value: 2000 },
  { name: 'mercado', day: '2026-11-01', layer: 'cartao', value: -100 },
  { name: 'farmácia', day: '2026-11-03', layer: 'cartao', value: -50 },
  { name: 'vr', day: '2026-11-03', layer: 'cartao', value: -30, benefitCard: true },
]
const series = buildBalanceSeries({
  days,
  today: '2026-10-30',
  base: 1000,
  events: [
    { day: '2026-11-02', effect: -1500, done: false },
    { day: '2026-11-04', effect: 2000, done: false },
  ],
  overdueBefore: 0,
})

Deno.test('dia do pagamento: fatura no vencimento, compra no cartão não aparece', () => {
  const t = buildTimeline(series, days, items, 'payment')
  assertEquals(t.days.map((d) => d.balance), [1000, -500, -500, 1500, 1500])
  assertEquals(t.days[1].items.map((i) => i.name), ['fatura'])
  assertEquals(t.days[0].items, [])
  assertEquals(t.days[1].turnsNegative, true)
  assertEquals(t.days[3].turnsPositive, true)
  assertEquals(t.runs, [{ start: '2026-11-02', end: '2026-11-03' }])
  assertEquals(t.negativeDays, 2)
  assertEquals(t.min, { value: -500, day: '2026-11-02' })
  assertEquals([t.totalIn, t.totalOut], [2000, 1500])
  assertEquals(t.days.every((d) => d.projected), true)
})

Deno.test('dia do gasto: compra pesa no dia, fatura e cartão benefício saem', () => {
  const t = buildTimeline(series, days, items, 'spend')
  assertEquals(t.days.map((d) => d.balance), [900, 900, 850, 2850, 2850])
  assertEquals(t.days[2].items.map((i) => i.name), ['farmácia'])
  assertEquals(t.negativeDays, 0)
  assertEquals(t.runs, [])
  assertEquals([t.totalIn, t.totalOut], [2000, 150])
})

Deno.test('pagamento de fatura na conta só conta no modo pagamento', () => {
  const paid = [{ day: '2026-11-02', layer: 'conta' as const, value: -1500, cardPayment: true }]
  const s = buildBalanceSeries({ days, today: '2026-10-30', base: 1000, events: [{ day: '2026-11-02', effect: -1500, done: true }], overdueBefore: 0 })
  assertEquals(buildTimeline(s, days, paid, 'payment').days[1].balance, -500)
  assertEquals(buildTimeline(s, days, paid, 'spend').days[1].balance, 1000)
  assertEquals(buildTimeline(s, days, paid, 'spend').days[1].items, [])
})

Deno.test('mês corrente: dias até hoje são reais, depois previstos; dois períodos negativos', () => {
  const s = buildBalanceSeries({
    days,
    today: '2026-11-02',
    base: 100,
    events: [
      { day: '2026-11-01', effect: -200, done: true },
      { day: '2026-11-03', effect: 300, done: false },
      { day: '2026-11-05', effect: -400, done: false },
    ],
    overdueBefore: 0,
  })
  const t = buildTimeline(s, days, [], 'payment')
  assertEquals(t.days.map((d) => d.balance), [-100, -100, 200, 200, -200])
  assertEquals(t.days.map((d) => d.projected), [false, false, true, true, true])
  assertEquals(t.runs, [{ start: '2026-11-01', end: '2026-11-02' }, { start: '2026-11-05', end: '2026-11-05' }])
})

Deno.test('período sem dias: saldo de partida e nada mais', () => {
  const s = buildBalanceSeries({ days: ['2026-11-01'], today: '2026-10-30', base: 50, events: [], overdueBefore: 0 })
  const t = buildTimeline(s, [], [], 'payment')
  assertEquals([t.days.length, t.endBalance, t.negativeDays], [0, 50, 0])
})
