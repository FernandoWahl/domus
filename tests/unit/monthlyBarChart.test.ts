// Rodar: deno test tests/unit/monthlyBarChart.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { monthlyBarOptions, monthlyTotals } from '../../src/utils/monthlyBarChart.ts'

const ym = (monthsAgo: number, day = 10) => {
  const now = new Date()
  const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, day)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

Deno.test('soma por mês, do mais antigo ao atual', () => {
  const totals = monthlyTotals([
    { date: ym(0), amount: 10 },
    { date: ym(0), amount: '5.5' },
    { date: ym(5), amount: 100 },
  ])
  assertEquals(totals, [100, 0, 0, 0, 0, 15.5])
})

Deno.test('ignora fora da janela, sem data e valor inválido', () => {
  assertEquals(monthlyTotals([
    { date: ym(6), amount: 999 },
    { date: null, amount: 1 },
    { date: ym(1), amount: 'abc' },
  ]), [0, 0, 0, 0, 0, 0])
})

Deno.test('opções: 6 rótulos de mês e a cor pedida', () => {
  const opts = monthlyBarOptions('#10b981', (v) => `R$ ${v}`)
  assertEquals(opts.xaxis.categories.length, 6)
  assertEquals(opts.colors, ['#10b981'])
  assertEquals(opts.tooltip.y.formatter(2), 'R$ 2')
})
