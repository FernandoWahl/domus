// Rodar: deno test tests/unit/paymentMethodConversion.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { canLeaveInvoice, conversionTarget, invoiceSignedAmount } from '../../src/utils/paymentMethodConversion.ts'

Deno.test('conta vai pra cartão e cartão vai pra conta', () => {
  assertEquals(conversionTarget({ type: 'expense', account_id: 'a' }), 'card')
  assertEquals(conversionTarget({ type: 'income', account_id: 'a' }), 'card')
  assertEquals(conversionTarget({ type: 'expense', credit_card_id: 'c' }), 'account')
  assertEquals(conversionTarget({ type: 'income', credit_card_id: 'c' }), 'account')
})

Deno.test('não move transferência, série, pagamento de fatura nem linha sem origem', () => {
  assertEquals(conversionTarget(null), null)
  assertEquals(conversionTarget({ type: 'transfer', account_id: 'a' }), null)
  assertEquals(conversionTarget({ type: 'expense', account_id: 'a', recurrence_id: 'r' }), null)
  assertEquals(conversionTarget({ type: 'expense', credit_card_id: 'c', installment_group_id: 'g' }), null)
  assertEquals(conversionTarget({ type: 'expense', account_id: 'a', categories: { name: 'Pagamento Cartão' } }), null)
  assertEquals(conversionTarget({ type: 'income', credit_card_id: 'c', categories: { name: 'Pagamento Antecipado' } }), null)
  assertEquals(conversionTarget({ type: 'expense' }), null)
  assertEquals(conversionTarget({ type: 'expense', account_id: 'a', credit_card_id: 'c' }), null)
})

Deno.test('peso na fatura: despesa soma, estorno abate', () => {
  assertEquals(invoiceSignedAmount('expense', 50), 50)
  assertEquals(invoiceSignedAmount('expense', -50), 50)
  assertEquals(invoiceSignedAmount('income', 20), -20)
})

Deno.test('só sai de fatura aberta', () => {
  assertEquals(canLeaveInvoice('open'), true)
  assertEquals(canLeaveInvoice(null), true)
  assertEquals(canLeaveInvoice('closed'), false)
  assertEquals(canLeaveInvoice('paid'), false)
})
