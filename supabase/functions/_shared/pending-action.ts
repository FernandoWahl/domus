// Lógica pura de validação da pending_action do chat (F-01, auditoria de
// segurança 14/09/2026) — separada do I/O do Supabase pra ser testável sem
// precisar de banco (ver pending-action.test.ts).

export interface PendingActionRow {
  pending_action: { action: string; payload: any } | null
  pending_action_expires_at: string | null
}

export interface ResolvedPendingAction {
  valid: boolean
  action: string | null
  payload: any
  error?: string
}

// execute_action não pode mais confiar em actionType/payload vindos do body
// — só executa se existir uma pending_action real, ainda dentro do TTL, e o
// actionType pedido bater com o que a IA de fato propôs.
export function resolvePendingAction(
  row: PendingActionRow | null | undefined,
  requestedActionType: string | undefined,
  now: Date = new Date(),
): ResolvedPendingAction {
  const pending = row?.pending_action ?? null
  const expiresAt = row?.pending_action_expires_at ?? null

  if (!pending) {
    return { valid: false, action: null, payload: null, error: 'Nenhuma ação pendente encontrada — peça pro Cato propor de novo.' }
  }
  if (!expiresAt || new Date(expiresAt) <= now) {
    return { valid: false, action: null, payload: null, error: 'Ação pendente expirada — peça pro Cato propor de novo.' }
  }
  if (pending.action !== requestedActionType) {
    return { valid: false, action: null, payload: null, error: 'Ação pendente não corresponde ao que foi solicitado.' }
  }
  return { valid: true, action: pending.action, payload: pending.payload ?? {} }
}
