// Rodar: deno test tests/unit/dashboardFlowSeries.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildFlowSeries, dayKeysBetween } from '../../src/utils/dashboardProjection.ts'

const days = dayKeysBetween('2026-10-01', '2026-10-05')

Deno.test('acumula receitas e despesas dia a dia e repete o total nos dias sem movimento', () => {
  const out = buildFlowSeries(days, [
    { day: '2026-10-02', income: 100, expense: 0 },
    { day: '2026-10-02', income: 0, expense: 30 },
    { day: '2026-10-04', income: 50.5, expense: 20.25 },
  ])
  assertEquals(out.income, [0, 100, 100, 150.5, 150.5])
  assertEquals(out.expense, [0, 30, 30, 50.25, 50.25])
})

Deno.test('eventos fora do período ou com valor inválido são ignorados', () => {
  const out = buildFlowSeries(days, [
    { day: '2026-09-30', income: 999, expense: 999 },
    { day: '2026-10-06', income: 999, expense: 999 },
    { day: '2026-10-03', income: NaN, expense: 10 },
  ])
  assertEquals(out.income, [0, 0, 0, 0, 0])
  assertEquals(out.expense, [0, 0, 10, 10, 10])
})

Deno.test('sem eventos: duas linhas zeradas do tamanho do mês', () => {
  const out = buildFlowSeries(days, [])
  assertEquals(out.income.length, 5)
  assertEquals(out.expense, [0, 0, 0, 0, 0])
})

Deno.test('estorno (despesa negativa) abate o acumulado e centavos não acumulam erro de ponto flutuante', () => {
  const out = buildFlowSeries(days, [
    { day: '2026-10-01', income: 0, expense: 0.1 },
    { day: '2026-10-02', income: 0, expense: 0.2 },
    { day: '2026-10-03', income: 0, expense: -0.05 },
  ])
  assertEquals(out.expense, [0.1, 0.3, 0.25, 0.25, 0.25])
})
