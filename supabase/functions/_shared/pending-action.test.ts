// Testes de regressão pra pending-action.ts (auditoria de segurança
// 14/09/2026 — F-01 em chat/index.ts: execute_action não pode mais confiar
// em actionType/payload vindos do body).
//
// Rodar: deno test supabase/functions/_shared/pending-action.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { resolvePendingAction } from './pending-action.ts'

const NOW = new Date('2026-09-14T12:00:00Z')
const FUTURE = new Date('2026-09-14T12:04:00Z').toISOString() // dentro do TTL de 5min
const PAST = new Date('2026-09-14T11:50:00Z').toISOString() // TTL já expirado

Deno.test('F-01 rejeita quando não existe pending_action nenhuma (payload/actionType forjados no body)', () => {
  const resolved = resolvePendingAction(
    { pending_action: null, pending_action_expires_at: null },
    'delete_transaction',
    NOW,
  )
  assertEquals(resolved.valid, false)
})

Deno.test('F-01 rejeita quando a pending_action já expirou (TTL vencido)', () => {
  const resolved = resolvePendingAction(
    { pending_action: { action: 'delete_transaction', payload: { transaction_id: 'tx-1' } }, pending_action_expires_at: PAST },
    'delete_transaction',
    NOW,
  )
  assertEquals(resolved.valid, false)
})

Deno.test('F-01 rejeita quando actionType pedido diverge da pending_action real', () => {
  const resolved = resolvePendingAction(
    { pending_action: { action: 'delete_transaction', payload: { transaction_id: 'tx-1' } }, pending_action_expires_at: FUTURE },
    'update_transaction', // usuário forjou um actionType diferente do que a IA propôs
    NOW,
  )
  assertEquals(resolved.valid, false)
})

Deno.test('F-01 aceita e devolve o payload real (nunca o do body) quando a pending_action bate e está dentro do TTL', () => {
  const realPayload = { transaction_id: 'tx-1' }
  const resolved = resolvePendingAction(
    { pending_action: { action: 'delete_transaction', payload: realPayload }, pending_action_expires_at: FUTURE },
    'delete_transaction',
    NOW,
  )
  assertEquals(resolved.valid, true)
  assertEquals(resolved.action, 'delete_transaction')
  assertEquals(resolved.payload, realPayload)
})
