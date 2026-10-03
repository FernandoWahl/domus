// Rodar: deno test tests/unit/bankNotifications.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { localDay, notificationTitle, prefillFor, type BankNotification } from '../../src/lib/bankNotifications.ts'

const base: BankNotification = {
  id: '1', workspace_id: 'w', package_name: 'com.nu.production', app_label: 'Nubank', raw_title: null, raw_text: null,
  amount: '45.90', direction: 'out', kind: 'card_purchase', merchant: 'PADARIA', card_last4: null,
  posted_at: new Date(2026, 9, 3, 23, 30).toISOString(), status: 'pending', transaction_id: null,
  suggested_account_id: null, suggested_credit_card_id: null, decided_at: null,
}

Deno.test('localDay usa o dia local, não o UTC (23:30 local continua no mesmo dia)', () => {
  assertEquals(localDay(new Date(2026, 9, 3, 23, 30).toISOString()), '2026-10-03')
  assertEquals(localDay(new Date(2026, 0, 1, 0, 5).toISOString()), '2026-01-01')
  assertEquals(localDay('lixo'), '')
})

Deno.test('notificationTitle: estabelecimento > app > pacote', () => {
  assertEquals(notificationTitle(base), 'PADARIA')
  assertEquals(notificationTitle({ ...base, merchant: null }), 'Nubank')
  assertEquals(notificationTitle({ ...base, merchant: ' ', app_label: null }), 'com.nu.production')
})

Deno.test('prefillFor: saída vira despesa com valor, dia e hora da notificação', () => {
  const p = prefillFor(base)
  assertEquals(p.type, 'expense')
  assertEquals(p.amount, 45.9)
  assertEquals(p.description, 'PADARIA')
  assertEquals(p.date, '2026-10-03')
  assertEquals(p.createdAt, base.posted_at)
})

Deno.test('prefillFor: entrada vira receita; sentido desconhecido vira despesa; valor sempre positivo', () => {
  assertEquals(prefillFor({ ...base, direction: 'in' }).type, 'income')
  assertEquals(prefillFor({ ...base, direction: null }).type, 'expense')
  assertEquals(prefillFor({ ...base, amount: -10 }).amount, 10)
  assertEquals(prefillFor({ ...base, amount: 'x' }).amount, 0)
})
