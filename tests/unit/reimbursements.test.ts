// Rodar: deno test tests/unit/reimbursements.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  availableItems, closeInfo, defaultSelection, previewClose, selectionTotal, suggestDescription, summarizeReimbursements, type RequestableItem,
} from '../../src/utils/reimbursements.ts'

const item = (id: string, over: Partial<RequestableItem> = {}): RequestableItem => ({
  id, description: `Sessão ${id}`, amount: 300, due_date: '2026-10-03', status: 'paid', requested: false, ...over,
})

Deno.test('resumo: sem pedidos', () => {
  assertEquals(summarizeReimbursements(null), { count: 0, requested: 0, received: 0, openCount: 0, writtenOff: 0, payers: [] })
})

Deno.test('resumo: pedido pago em parte conta como aberto; encerrado não', () => {
  const s = summarizeReimbursements([
    { id: 'a', person: 'Unimed', total_amount: 300, closed_at: null, receivable_payments: [{ amount: 300 }] },
    { id: 'b', person: 'unimed ', total_amount: 600, closed_at: null, receivable_payments: [{ amount: 200 }, { amount: 40.1 }] },
    { id: 'c', person: 'Bradesco', total_amount: 300, closed_at: '2026-11-01T00:00:00Z', written_off_amount: 300, receivable_payments: [] },
    // Glosa de pedido ainda aberto não conta (só vale no encerramento).
    { id: 'd', person: 'Bradesco', total_amount: 0.01, closed_at: null, written_off_amount: 99, receivable_payments: [{ amount: 0.01 }] },
  ])
  assertEquals(s.count, 4)
  assertEquals(s.requested, 1200.01)
  assertEquals(s.received, 540.11)
  assertEquals(s.writtenOff, 300)
  assertEquals(s.openCount, 1)
  assertEquals(s.payers, ['Unimed', 'Bradesco'])
})

Deno.test('seleção inicial: só pagos e ainda não pedidos', () => {
  const items = [item('1'), item('2', { requested: true }), item('3', { status: 'upcoming' }), item('4')]
  assertEquals(availableItems(items).map((i) => i.id), ['1', '3', '4'])
  assertEquals(defaultSelection(items), ['1', '4'])
  assertEquals(defaultSelection([item('x', { status: 'overdue' })]), [])
})

Deno.test('total da seleção', () => {
  const items = [item('1', { amount: 300 }), item('2', { amount: 150.55 }), item('3', { amount: 10 })]
  assertEquals(selectionTotal(items, ['1', '2']), 450.55)
  assertEquals(selectionTotal(items, []), 0)
  assertEquals(selectionTotal(items, ['inexistente']), 0)
})

Deno.test('descrição sugerida pelo período dos itens', () => {
  const items = [
    item('1', { due_date: '2026-10-03' }),
    item('2', { due_date: '2026-10-24' }),
    item('3', { due_date: '2026-11-07' }),
    item('4', { due_date: '2027-01-09' }),
    item('5', { due_date: null }),
  ]
  assertEquals(suggestDescription(' Psicóloga ', items, ['1', '2']), 'Reembolso · Psicóloga · out/2026')
  assertEquals(suggestDescription('Psicóloga', items, ['2', '3']), 'Reembolso · Psicóloga · out–nov/2026')
  assertEquals(suggestDescription('Psicóloga', items, ['1', '4']), 'Reembolso · Psicóloga · out/2026–jan/2027')
  assertEquals(suggestDescription('Psicóloga', items, ['5']), 'Reembolso · Psicóloga')
  assertEquals(suggestDescription('Psicóloga', items, []), 'Reembolso · Psicóloga')
})

Deno.test('prévia do encerramento espelha close_receivable', () => {
  assertEquals(previewClose(300, 0, false), { reason: 'written_off', writtenOff: 300 })
  assertEquals(previewClose(300, 210, false), { reason: 'partial', writtenOff: 90 })
  assertEquals(previewClose(300, 300, false), { reason: 'full', writtenOff: 0 })
  assertEquals(previewClose(300, 350, false), { reason: 'full', writtenOff: 0 })
  assertEquals(previewClose(300, 100, true), { reason: 'cancelled', writtenOff: 0 })
})

Deno.test('selo do encerrado', () => {
  assertEquals(closeInfo('full', 0, 100), { label: '100% recebido', tone: 'success' })
  assertEquals(closeInfo(null, 0, 100).tone, 'success')
  assertEquals(closeInfo('partial', 90, 70).tone, 'warning')
  assertEquals(closeInfo('partial', 90, 70).label.startsWith('Recebido 70% · não pago R$'), true)
  assertEquals(closeInfo('written_off', 300, 0).tone, 'danger')
  assertEquals(closeInfo('cancelled', 0, 10), { label: 'Cancelado', tone: 'neutral' })
})
