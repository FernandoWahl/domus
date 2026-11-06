// Rodar: deno test tests/unit/categorySpending.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { countsAsSpending, spendingShare } from '../../src/utils/categorySpending.ts'

Deno.test('pagamento de fatura não entra no total de gastos', () => {
  assertEquals(countsAsSpending('card_payment'), false)
  assertEquals(countsAsSpending('card_prepayment'), false)
})

Deno.test('demais categorias entram, inclusive as do grupo Cartão de Crédito', () => {
  assertEquals(countsAsSpending(null), true)
  assertEquals(countsAsSpending(undefined), true)
  assertEquals(countsAsSpending('credit_card_out'), true)
  assertEquals(countsAsSpending('card_refund'), true)
  assertEquals(countsAsSpending('balance_adjust_out'), true)
})

Deno.test('participação: % do total, 0 sem total, null fora do total', () => {
  assertEquals(spendingShare(25, 100, true), 25)
  assertEquals(spendingShare(10, 0, true), 0)
  assertEquals(spendingShare(500, 100, false), null)
})
