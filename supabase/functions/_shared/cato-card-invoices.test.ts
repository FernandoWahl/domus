import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { pickCardInvoices } from './cato-card-invoices.ts'

const inv = (year: number, month: number, status: string, total_amount: number) => ({ year, month, status, total_amount })

// Situação real do Cartão Mercado Pago em 01/12/2026: parcelas já criaram
// faturas abertas até 07/2028. A lista vem do banco ordenada da mais futura
// pra mais antiga.
const mercadoPago = [
  inv(2028, 7, 'open', 102.87),
  inv(2028, 6, 'open', 102.87),
  inv(2027, 2, 'open', 2355.39),
  inv(2027, 1, 'open', 4403.76),
  inv(2026, 12, 'closed', 11951.88),
  inv(2026, 11, 'paid', 0),
]

Deno.test('caso real: fatura atual é a aberta mais antiga, não a última parcela futura', () => {
  const r = pickCardInvoices(mercadoPago)
  assertEquals([r.current?.month, r.current?.year], [1, 2027])
  assertEquals(r.current?.total_amount, 4403.76)
  assertEquals([r.next?.month, r.next?.year], [2, 2027])
})

Deno.test('fatura fechada aguardando pagamento é informada à parte', () => {
  const r = pickCardInvoices(mercadoPago)
  assertEquals([r.closedUnpaid?.month, r.closedUnpaid?.year, r.closedUnpaid?.total_amount], [12, 2026, 11951.88])
})

Deno.test('ordem da lista não importa', () => {
  const r = pickCardInvoices([...mercadoPago].reverse())
  assertEquals([r.current?.month, r.current?.year], [1, 2027])
})

Deno.test('sem fatura aberta: usa a mais recente (comportamento antigo)', () => {
  const r = pickCardInvoices([inv(2026, 11, 'paid', 10), inv(2026, 12, 'closed', 20)])
  assertEquals([r.current?.month, r.current?.status], [12, 'closed'])
  assertEquals(r.closedUnpaid, null)
  assertEquals(r.next, null)
})

Deno.test('virada de ano: próxima de 12/2026 é 01/2027', () => {
  const r = pickCardInvoices([inv(2027, 1, 'open', 5), inv(2026, 12, 'open', 7)])
  assertEquals([r.current?.month, r.current?.year], [12, 2026])
  assertEquals([r.next?.month, r.next?.year], [1, 2027])
})

Deno.test('cartão sem faturas', () => {
  assertEquals(pickCardInvoices([]), { current: null, next: null, closedUnpaid: null })
})
