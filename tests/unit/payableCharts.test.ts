// Rodar: deno test tests/unit/payableCharts.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  balanceAt, currentBalances, debtEvolution, financingSplit, kindGroup, monthEnd, monthKeys, upcomingByMonth,
  type ChartPayable,
} from '../../src/utils/payableCharts.ts'

const TODAY = '2026-09-30'

// IPTU 2026: 10 × 334,68, dia 14 de fev a nov; 1 e 7 pagas.
const iptu: ChartPayable = {
  id: 'iptu', creditor: 'Prefeitura', description: 'IPTU 2026', kind: 'tax', created_at: '2026-09-30T12:00:00Z',
  financing: null, amortizations: [],
  items: Array.from({ length: 10 }, (_, k) => ({
    id: `p${k + 1}`, amount: 334.68, due_date: `2026-${String(k + 2).padStart(2, '0')}-14`, amortization: null, interest: null,
    payments: k === 0 || k === 6 ? [{ amount: 334.68, amortization: null, interest: null, paid_at: `2026-${String(k + 2).padStart(2, '0')}-14` }] : [],
  })),
}

// Financiamento: saldo 1.000 em 10/09; parcela 1 paga (amortiza 100), 2 e 3 em aberto.
const fin: ChartPayable = {
  id: 'fin', creditor: 'CAIXA', description: 'Apto', kind: 'financing', created_at: '2026-09-30T12:00:00Z',
  financing: { reference_balance: 1000, reference_date: '2026-09-10' },
  amortizations: [{ date: '2026-11-20', amount: 200 }],
  items: [
    { id: 'f1', amount: 150, due_date: '2026-10-10', amortization: 100, interest: 50, payments: [{ amount: 150, amortization: 100, interest: 50, paid_at: '2026-10-10' }] },
    { id: 'f2', amount: 150, due_date: '2026-11-10', amortization: 110, interest: 40, payments: [] },
    { id: 'f3', amount: 150, due_date: '2026-12-10', amortization: 120, interest: 30, payments: [] },
  ],
}

Deno.test('meses e fim de mês', () => {
  assertEquals(monthKeys(TODAY, 2, 3), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
  assertEquals(monthKeys('2026-01-15', 1, 0), ['2025-12', '2026-01'])
  assertEquals(monthEnd('2027-02'), '2027-02-28')
})

Deno.test('saldo de dívida comum: começa no 1º vencimento, cai com pagamento, prevê os que vencem', () => {
  assertEquals(balanceAt(iptu, '2026-01-31', TODAY), 0)
  assertEquals(balanceAt(iptu, '2026-02-28', TODAY), 3012.12)       // 10 − parcela 1 paga
  assertEquals(balanceAt(iptu, TODAY, TODAY), 2677.44)               // 8 em aberto
  assertEquals(balanceAt(iptu, '2026-10-31', TODAY), 2342.76)        // prevê a de outubro paga
  assertEquals(balanceAt(iptu, '2026-12-31', TODAY), 2008.08)        // só as 6 vencidas continuam
})

Deno.test('saldo do financiamento: nulo antes da referência, amortizações reais, extras e previsão', () => {
  assertEquals(balanceAt(fin, '2026-08-31', TODAY), null)
  assertEquals(balanceAt(fin, '2026-09-30', TODAY), 1000)
  // futuro: amortização paga (100) conta na data do pagamento; extra de 200 em nov; f2 prevista em nov
  assertEquals(balanceAt(fin, '2026-10-31', TODAY), 900)
  assertEquals(balanceAt(fin, '2026-11-30', TODAY), 590)
  assertEquals(balanceAt(fin, '2026-12-31', TODAY), 470)
})

Deno.test('evolução por tipo: um grupo por tipo, null onde não se sabe', () => {
  const keys = ['2026-08', '2026-09', '2026-10']
  const s = debtEvolution([iptu, fin], keys, TODAY)
  assertEquals(s.map((x) => x.key), ['financing', 'tax'])
  assertEquals(s[0].data, [null, 1000, 900])
  assertEquals(s[1].data, [2677.44, 2677.44, 2342.76])   // ago: parcela 7 já paga
})

Deno.test('a vencer por mês: coluna de vencido + meses', () => {
  const s = upcomingByMonth([iptu], ['2026-10', '2026-11'], TODAY)
  assertEquals(s.length, 1)
  assertEquals(s[0].data, [2008.08, 334.68, 334.68])
})

Deno.test('financiamento: juros × amortização por mês (real no passado, estimado no futuro)', () => {
  assertEquals(financingSplit(fin, ['2026-10', '2026-11', '2026-12']), { interest: [50, 40, 30], amortization: [100, 110, 120] })
})

Deno.test('ranking e agrupamento de tipos', () => {
  assertEquals(currentBalances([iptu, fin], TODAY).map((r) => [r.id, r.value]), [['iptu', 2677.44], ['fin', 1000]])
  assertEquals([kindGroup('financing'), kindGroup('service'), kindGroup('overdue_bill')], ['financing', 'other', 'other'])
})

Deno.test('financiamento indexado: saldo soma a correção das parcelas pagas e das previstas', () => {
  const indexed: ChartPayable = {
    ...fin, id: 'idx', amortizations: [],
    items: [
      { id: 'i1', amount: 150, due_date: '2026-10-10', amortization: 100, interest: 50, correction: 10, payments: [{ amount: 150, amortization: 100, interest: 50, paid_at: '2026-10-10' }] },
      { id: 'i2', amount: 150, due_date: '2026-11-10', amortization: 110, interest: 40, correction: 9, payments: [] },
    ],
  }
  assertEquals(balanceAt(indexed, '2026-10-31', TODAY), 910)  // 1000 + 10 − 100
  assertEquals(balanceAt(indexed, '2026-11-30', TODAY), 809)  // + 9 − 110 (prevista)
})
