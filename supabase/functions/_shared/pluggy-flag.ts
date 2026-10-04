// Flag por workspace do Open Finance (Pluggy): app_feature_flags.key = 'pluggy'
// guarda os workspaces com acesso (lista vazia = todos). As edge functions usam
// o service role, então a RLS não protege: cada ponto de entrada confere aqui.
// Ver migration 20261005120000_pluggy_workspace_flag.

export const PLUGGY_DISABLED = {
  error: 'pluggy_disabled',
  message: 'O Open Finance não está disponível para este espaço.',
} as const

export interface GateFailure {
  status: number
  body: Record<string, unknown>
}

/**
 * O workspace pode usar o Pluggy? Falha fechada: workspace ausente ou erro na
 * consulta bloqueiam (e o erro é logado), nunca liberam.
 */
// deno-lint-ignore no-explicit-any
export const isPluggyEnabled = async (supabase: any, workspaceId: string | null | undefined): Promise<boolean> => {
  if (!workspaceId) return false
  try {
    const { data, error } = await supabase.rpc('pluggy_enabled', { p_workspace_id: workspaceId })
    if (error) {
      console.error('pluggy-flag: erro ao consultar a flag, bloqueando:', error.message)
      return false
    }
    return data === true
  } catch (err) {
    console.error('pluggy-flag: falha ao consultar a flag, bloqueando:', err instanceof Error ? err.message : 'desconhecida')
    return false
  }
}

/**
 * Porta de entrada das funções por usuário (credenciais, connect-token): exige
 * workspaceId, que o usuário seja membro e que o Pluggy esteja liberado nele.
 * null = pode seguir.
 */
// deno-lint-ignore no-explicit-any
export const pluggyGate = async (supabase: any, userId: string, workspaceId: unknown): Promise<GateFailure | null> => {
  if (typeof workspaceId !== 'string' || !workspaceId) {
    return { status: 400, body: { error: 'workspaceId é obrigatório' } }
  }
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle()
  if (!membership) return { status: 403, body: { error: 'Acesso negado a esse workspace' } }
  if (!(await isPluggyEnabled(supabase, workspaceId))) return { status: 403, body: { ...PLUGGY_DISABLED } }
  return null
}
