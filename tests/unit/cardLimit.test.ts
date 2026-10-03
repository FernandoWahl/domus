// Rodar: deno test tests/unit/cardLimit.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { invoiceLimitUse, limitUsed, limitUsedByCard } from '../../src/utils/cardLimit.ts'

Deno.test('só fatura aberta ou fechada ocupa limite; paga libera', () => {
  assertEquals(invoiceLimitUse({ status: 'open', total_amount: 100 }), 100)
  assertEquals(invoiceLimitUse({ status: 'closed', total_amount: '250.5' }), 250.5)
  assertEquals(invoiceLimitUse({ status: 'paid', total_amount: 999 }), 0)
  assertEquals(invoiceLimitUse({ status: null, total_amount: 50 }), 0)
})

Deno.test('fatura negativa (crédito) e valor inválido não criam limite', () => {
  assertEquals(invoiceLimitUse({ status: 'open', total_amount: -80 }), 0)
  assertEquals(invoiceLimitUse({ status: 'open', total_amount: null }), 0)
  assertEquals(invoiceLimitUse({ status: 'open', total_amount: 'abc' }), 0)
})

Deno.test('o livre conta a anterior em aberto, a atual e as futuras (não só a fatura que está na tela)', () => {
  const invoices = [
    { status: 'paid', total_amount: 5000 }, // paga: não conta
    { status: 'closed', total_amount: 3000 }, // anterior ainda não paga: conta
    { status: 'open', total_amount: 2000 }, // atual
    { status: 'open', total_amount: 800 }, // futura (parcelas)
    { status: 'open', total_amount: 400 }, // futura
  ]
  const used = limitUsed(invoices)
  assertEquals(used, 6200)
  const limit = 35000
  assertEquals(limit - used, 28800) // e não limite - fatura de novembro
})

Deno.test('limitUsedByCard agrupa por cartão e ignora linha sem cartão', () => {
  const result = limitUsedByCard([
    { credit_card_id: 'a', status: 'open', total_amount: 100 },
    { credit_card_id: 'a', status: 'closed', total_amount: 50 },
    { credit_card_id: 'a', status: 'paid', total_amount: 999 },
    { credit_card_id: 'b', status: 'open', total_amount: 10 },
    { status: 'open', total_amount: 1 },
  ])
  assertEquals(result, { a: 150, b: 10 })
})

Deno.test('lista vazia usa zero', () => {
  assertEquals(limitUsed([]), 0)
  assertEquals(limitUsedByCard([]), {})
})
