// Rodar: deno test tests/unit/dashboardCashBasis.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { cashBasisDay, cashBasisTransactions } from '../../src/utils/dashboardProjection.ts'

const billed = new Set(['mp'])

const conta = { id: 'conta', date: '2026-10-05T00:00:00+00:00', credit_card_id: null, invoice_id: null }
const beneficio = { id: 'vr', date: '2026-10-06T00:00:00+00:00', credit_card_id: 'vr', invoice_id: 'inv-vr' }
const compraOutFaturaDez = { id: 'out-dez', date: '2026-10-30T00:00:00+00:00', credit_card_id: 'mp', invoice_id: 'dez', invoices: { due_date: '2026-12-04' } }
const compraSetFaturaOut = { id: 'set-out', date: '2026-09-20T00:00:00+00:00', credit_card_id: 'mp', invoice_id: 'out', invoices: { due_date: '2026-10-04' } }
const semFatura = { id: 'sem', date: '2026-10-10T00:00:00+00:00', credit_card_id: 'mp', invoice_id: null }

Deno.test('compra no cartão sai do mês da compra e entra no mês do vencimento da fatura', () => {
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort()
  const out = cashBasisTransactions(
    [conta, beneficio, compraOutFaturaDez, semFatura],
    [compraSetFaturaOut, compraOutFaturaDez],
    billed,
    '2026-10-01',
    '2026-10-31',
  )
  assertEquals(ids(out), ['conta', 'sem', 'set-out', 'vr'])
})

Deno.test('dezembro recebe a compra de 30/10 pela fatura que vence 04/12', () => {
  const out = cashBasisTransactions([], [compraSetFaturaOut, compraOutFaturaDez], billed, '2026-12-01', '2026-12-31')
  assertEquals(out.map((r) => r.id), ['out-dez'])
})

Deno.test('dia no gráfico: vencimento da fatura pro cartão, data pro resto', () => {
  assertEquals(cashBasisDay(compraOutFaturaDez, billed), '2026-12-04')
  assertEquals(cashBasisDay(conta, billed), '2026-10-05')
  assertEquals(cashBasisDay(beneficio, billed), '2026-10-06')
  assertEquals(cashBasisDay(semFatura, billed), '2026-10-10')
})

Deno.test('listas vazias: resultado vazio', () => {
  assertEquals(cashBasisTransactions([], [], billed, '2026-10-01', '2026-10-31'), [])
})
