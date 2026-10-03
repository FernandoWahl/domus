import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { FALLBACK_LINK, notificationLink, pushLink } from './notification-link.ts'

Deno.test('pushLink: rota do item por tipo', () => {
  assertEquals(pushLink({ type: 'invoice_due', related_entity_id: 'inv1', metadata: { credit_card_id: 'c1' } }), '/credit-cards/c1/statement?invoice=inv1')
  assertEquals(pushLink({ type: 'budget_warning', related_entity_id: 'b1' }), '/budgets/b1')
  assertEquals(pushLink({ type: 'account_low_balance', related_entity_id: 'a1' }), '/accounts/a1/view')
  assertEquals(pushLink({ type: 'estoque_expiring', related_entity_id: 'lote', metadata: { item_id: 'i1' } }), '/inventory/items/i1/edit')
  assertEquals(pushLink({ type: 'transaction_anomaly', related_entity_id: 't1', metadata: { credit_card_id: 'c1' } }), '/credit-cards/c1/statement/t1')
  assertEquals(pushLink({ type: 'transaction_anomaly', related_entity_id: 't1', metadata: { type: 'expense' } }), '/transactions/expense/t1')
  assertEquals(pushLink({ type: 'agenda_daily' }), '/calendar')
  assertEquals(pushLink({ type: 'payable_due' }), '/transactions/payables')
})

Deno.test('pushLink: sem dado suficiente cai em /notifications', () => {
  assertEquals(pushLink({ type: 'invoice_due', related_entity_id: 'inv1', metadata: {} }), FALLBACK_LINK)
  assertEquals(pushLink({ type: 'budget_warning', related_entity_id: null }), FALLBACK_LINK)
  assertEquals(pushLink({ type: 'estoque_expiring', related_entity_id: 'lote' }), FALLBACK_LINK)
  assertEquals(pushLink({ type: 'tipo_novo', related_entity_id: 'x' }), FALLBACK_LINK)
  assertEquals(pushLink({ type: 'transaction_anomaly', related_entity_id: 't1' }), FALLBACK_LINK)
})

Deno.test('mesmos tipos do mapeamento do sino (src/composables/useUserNotifications.ts)', async () => {
  const source = await Deno.readTextFile(new URL('../../../src/composables/useUserNotifications.ts', import.meta.url))
  const body = source.slice(source.indexOf('const notificationLink'), source.indexOf('export const useUserNotifications'))
  const webTypes = [...body.matchAll(/case '([a-z_]+)':/g)].map((m) => m[1]).sort()
  const sharedSource = await Deno.readTextFile(new URL('./notification-link.ts', import.meta.url))
  const sharedTypes = [...sharedSource.matchAll(/case '([a-z_]+)':/g)].map((m) => m[1]).sort()
  assertEquals(sharedTypes, webTypes)
  // E devolvem a mesma rota para um registro completo.
  for (const type of webTypes) {
    const n = { type, related_entity_id: 'id1', metadata: { credit_card_id: 'cc1', item_id: 'it1', type: 'expense' } }
    assertEquals(typeof notificationLink(n), 'string')
  }
})
