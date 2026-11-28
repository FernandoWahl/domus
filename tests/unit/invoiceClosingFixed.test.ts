// Rodar: deno test --no-check tests/unit/invoiceClosingFixed.test.ts
// (--no-check: invoicePeriodRule importa tipo de cardInvoicePeriod, que puxa
// o client do Supabase com import.meta.env)
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { invoicePeriodForDate } from '../../src/utils/invoicePeriodRule.ts'
import { closingDate } from '../../src/utils/invoicePicker.ts'

// Cartão Mercado Pago real: fecha 29, vence 4 do mês seguinte.
const mp = { closing_day: 29, due_day: 4, is_closing_date_dynamic: false }
// C6: fecha 1, vence 10 (mesmo mês) — comportamento antigo deve continuar igual.
const c6 = { closing_day: 1, due_day: 10, is_closing_date_dynamic: false }

Deno.test('fecha 29 / vence 4: compra antes do fechamento cai na fatura do mês seguinte', () => {
  assertEquals(invoicePeriodForDate(mp, '2026-11-15'), { month: 12, year: 2026 })
  assertEquals(invoicePeriodForDate(mp, '2026-11-28'), { month: 12, year: 2026 })
  assertEquals(invoicePeriodForDate(mp, '2026-12-01'), { month: 1, year: 2027 })
})

Deno.test('fecha 29 / vence 4: compra no dia do fechamento vai pra próxima (virada de ano)', () => {
  assertEquals(invoicePeriodForDate(mp, '2026-11-29'), { month: 1, year: 2027 })
  assertEquals(invoicePeriodForDate(mp, '2026-12-29'), { month: 2, year: 2027 })
  assertEquals(invoicePeriodForDate(mp, '2026-12-31'), { month: 2, year: 2027 })
})

Deno.test('fecha 29 em fevereiro sem dia 29: fecha no último dia', () => {
  assertEquals(invoicePeriodForDate(mp, '2027-02-27'), { month: 3, year: 2027 })
  assertEquals(invoicePeriodForDate(mp, '2027-02-28'), { month: 4, year: 2027 })
  assertEquals(invoicePeriodForDate(mp, '2028-02-28'), { month: 3, year: 2028 }) // bissexto
  assertEquals(invoicePeriodForDate(mp, '2028-02-29'), { month: 4, year: 2028 })
})

Deno.test('fecha 1 / vence 10: igual ao comportamento anterior', () => {
  assertEquals(invoicePeriodForDate(c6, '2026-11-01'), { month: 12, year: 2026 })
  assertEquals(invoicePeriodForDate(c6, '2026-11-30'), { month: 12, year: 2026 })
  assertEquals(invoicePeriodForDate(c6, '2026-12-15'), { month: 1, year: 2027 })
  const c6Day5 = { closing_day: 5, due_day: 12, is_closing_date_dynamic: false }
  assertEquals(invoicePeriodForDate(c6Day5, '2026-11-04'), { month: 11, year: 2026 })
  assertEquals(invoicePeriodForDate(c6Day5, '2026-11-05'), { month: 12, year: 2026 })
})

Deno.test('closingDate: fecha 29 / vence 4 mostra o fechamento no mês anterior ao da fatura', () => {
  assertEquals(closingDate(mp, 2026, 12, '2026-12-04'), '2026-11-29')
  assertEquals(closingDate(mp, 2027, 1, '2027-01-04'), '2026-12-29')
  assertEquals(closingDate(mp, 2027, 3, '2027-03-04'), '2027-02-28')
})

Deno.test('closingDate: fecha 1 / vence 10 continua no mês da fatura', () => {
  assertEquals(closingDate(c6, 2026, 12, '2026-12-10'), '2026-12-01')
})

Deno.test('dinâmico não muda', () => {
  const dyn = { due_day: 4, is_closing_date_dynamic: true, closing_days_buffer: 6 }
  assertEquals(invoicePeriodForDate(dyn, '2026-11-28'), { month: 12, year: 2026 })
  assertEquals(invoicePeriodForDate(dyn, '2026-11-29'), { month: 1, year: 2027 })
  assertEquals(closingDate(dyn, 2026, 12, '2026-12-04'), '2026-11-28')
})

// ─── Exceção de fechamento por fatura (invoices.closing_date) ────────────────
Deno.test('exceção: antecipar a fatura 12/2026 pra 25/11 manda 26/11 pra 01/2027', () => {
  const overrides = { '2026-12': '2026-11-25' }
  assertEquals(invoicePeriodForDate(mp, '2026-11-25', overrides), { month: 12, year: 2026 })
  assertEquals(invoicePeriodForDate(mp, '2026-11-26', overrides), { month: 1, year: 2027 })
  assertEquals(invoicePeriodForDate(mp, '2026-11-10', overrides), { month: 12, year: 2026 })
})

Deno.test('exceção: adiar a fatura 12/2026 pra 30/11 segura 29 e 30/11 nela', () => {
  const overrides = { '2026-12': '2026-11-30' }
  assertEquals(invoicePeriodForDate(mp, '2026-11-29', overrides), { month: 12, year: 2026 })
  assertEquals(invoicePeriodForDate(mp, '2026-11-30', overrides), { month: 12, year: 2026 })
  assertEquals(invoicePeriodForDate(mp, '2026-12-01', overrides), { month: 1, year: 2027 })
})

Deno.test('exceção: sem exceção ou outra fatura → padrão', () => {
  assertEquals(invoicePeriodForDate(mp, '2026-11-29', {}), { month: 1, year: 2027 })
  assertEquals(invoicePeriodForDate(mp, '2026-11-29', { '2027-3': '2027-02-20' }), { month: 1, year: 2027 })
  assertEquals(invoicePeriodForDate(mp, '2026-11-29', null), { month: 1, year: 2027 })
})

Deno.test('exceção: closingDate mostra a data da exceção', () => {
  assertEquals(closingDate(mp, 2026, 12, '2026-12-04', '2026-11-25'), '2026-11-25')
  assertEquals(closingDate(mp, 2026, 12, '2026-12-04', null), '2026-11-29')
  assertEquals(closingDate(null, 2026, 12, null, '2026-11-25'), '2026-11-25')
})
