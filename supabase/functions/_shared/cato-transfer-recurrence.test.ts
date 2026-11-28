// Rodar: deno test supabase/functions/_shared/cato-transfer-recurrence.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { normalizeTransferRecurrence } from './cato-core.ts'

Deno.test('sem recurrence → sem repetição', () => {
  assertEquals(normalizeTransferRecurrence(undefined), { value: null })
  assertEquals(normalizeTransferRecurrence({}), { value: null })
})

Deno.test('fixed: todo mês, sem quantidade', () => {
  assertEquals(normalizeTransferRecurrence({ kind: 'fixed', total_count: 5, period: 'weekly' }), {
    value: { kind: 'fixed', total_count: null, period: 'monthly', interval_days: null },
  })
})

Deno.test('installment: 2 a 120, período padrão mensal', () => {
  assertEquals(normalizeTransferRecurrence({ kind: 'installment', total_count: 3 }), {
    value: { kind: 'installment', total_count: 3, period: 'monthly', interval_days: null },
  })
  assertEquals('error' in normalizeTransferRecurrence({ kind: 'installment', total_count: 1 }), true)
  assertEquals('error' in normalizeTransferRecurrence({ kind: 'installment', total_count: 121 }), true)
  assertEquals('error' in normalizeTransferRecurrence({ kind: 'installment' }), true)
})

Deno.test('installment custom exige interval_days', () => {
  assertEquals('error' in normalizeTransferRecurrence({ kind: 'installment', total_count: 4, period: 'custom' }), true)
  assertEquals(normalizeTransferRecurrence({ kind: 'installment', total_count: 4, period: 'custom', interval_days: 15 }), {
    value: { kind: 'installment', total_count: 4, period: 'custom', interval_days: 15 },
  })
})

Deno.test('kind e período inválidos', () => {
  assertEquals('error' in normalizeTransferRecurrence({ kind: 'monthly' }), true)
  assertEquals('error' in normalizeTransferRecurrence({ kind: 'installment', total_count: 3, period: 'hourly' }), true)
})
