// Quem recebe uma notificação nos canais de fan-out (Web Push, Telegram).
// Mesma regra do sino (src/composables/useUserNotifications.ts): todo tipo
// vem ligado por padrão, exceto os de DEFAULT_OFF_TYPES; uma linha em
// notification_settings do usuário (enabled true/false) sobrepõe o padrão.
//
// generate_notifications() decide pelo workspace inteiro (basta 1 membro com
// o tipo ligado pra gerar), então o filtro por pessoa tem que acontecer aqui,
// na entrega — senão quem desligou o tipo recebe push/Telegram igual.

export const DEFAULT_OFF_TYPES = new Set(['goal_deadline'])

export interface NotificationSettingRow {
  user_id: string
  enabled: boolean
}

export const isEnabledByDefault = (type: string | null | undefined): boolean =>
  !type || !DEFAULT_OFF_TYPES.has(type)

// Mantém a ordem de userIds e remove repetidos.
export const filterUsersByPreference = (
  userIds: string[],
  type: string | null | undefined,
  settings: NotificationSettingRow[],
): string[] => {
  const override = new Map(settings.map((s) => [s.user_id, s.enabled]))
  const fallback = isEnabledByDefault(type)
  return [...new Set(userIds)].filter((id) => override.get(id) ?? fallback)
}

// Busca as preferências dos usuários pro tipo e aplica a regra. Se a consulta
// falhar, loga e cai no padrão do tipo (mesmo comportamento de quem nunca
// mexeu na configuração) em vez de derrubar a entrega.
// deno-lint-ignore no-explicit-any
export const resolveRecipients = async (supabase: any, workspaceId: string, type: string | null | undefined, userIds: string[]): Promise<string[]> => {
  if (!userIds.length) return []
  if (!type) return filterUsersByPreference(userIds, type, [])

  const { data, error } = await supabase
    .from('notification_settings')
    .select('user_id, enabled')
    .eq('workspace_id', workspaceId)
    .eq('type', type)
    .in('user_id', userIds)

  if (error) {
    console.error('notification-recipients: falha ao ler notification_settings, usando padrão do tipo', error.message)
    return filterUsersByPreference(userIds, type, [])
  }
  return filterUsersByPreference(userIds, type, data ?? [])
}
