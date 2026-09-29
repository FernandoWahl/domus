// Helpers de isolamento de tenant reusados pelas Edge Functions que rodam
// com SUPABASE_SERVICE_ROLE_KEY (bypassa RLS) — extraídos pra serem
// testáveis sem precisar subir um Supabase local (ver
// _shared/tenant-guard.test.ts).

export interface WorkspaceMember {
  role: string
}

// Busca a membership de um user_id num workspace específico — usado tanto
// pra checar o CHAMADOR quanto o ALVO de uma ação (ban/unban/update_role),
// nunca confiar que os dois são o mesmo workspace só porque o chamador
// informou esse workspace_id no body.
export async function getWorkspaceMember(
  supabaseClient: any,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceMember | null> {
  const { data } = await supabaseClient
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle()
  return data ?? null
}

// invite/update_role não podem promover ninguém a owner por esse caminho —
// mesma regra nos dois endpoints.
export function assertRoleNotOwner(role: string | undefined | null): void {
  if (role === 'owner') {
    throw new Error('Não é possível definir o papel de proprietário por aqui')
  }
}

// list expunha o objeto de auth inteiro (identities, app_metadata,
// user_metadata, tokens de confirmação...) — a UI só usa estes campos.
export function sanitizeAuthUser(authUser: any, fallbackUserId: string) {
  return {
    id: authUser?.id ?? fallbackUserId,
    email: authUser?.email,
    banned_until: authUser?.banned_until,
  }
}

// Quem gerencia quem (docs/13-papeis-e-permissoes.md): o proprietário
// gerencia todos; o admin só membros e visualizadores (não mexe em admin nem
// promove ninguém a admin); membro/visualizador não gerenciam ninguém. O
// proprietário nunca é alterado/removido por aqui (transferir a propriedade
// é outra ação). Devolve a mensagem de erro, ou null se pode.
export function memberManagementError(
  callerRole: string | null | undefined,
  targetRole: string | null | undefined,
  newRole?: string | null,
): string | null {
  if (callerRole !== 'owner' && callerRole !== 'admin') return 'Sem permissão para esta ação'
  if (targetRole === 'owner') return 'O proprietário não pode ser alterado ou removido — transfira a propriedade antes'
  if (callerRole === 'admin' && targetRole === 'admin') return 'Só o proprietário gerencia administradores'
  if (callerRole === 'admin' && newRole === 'admin') return 'Só o proprietário pode tornar alguém administrador'
  if (newRole === 'owner') return 'Não é possível definir o papel de proprietário por aqui'
  return null
}
