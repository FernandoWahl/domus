// Histórico da conversa que vai no prompt do Cato (chat do app e Telegram).
//
// Busca as ÚLTIMAS mensagens (antes pegava as 10 primeiras da conversa: a
// partir da 6ª troca o Cato parava de ver o que tinha sido dito; no Telegram,
// com uma conversa só por vínculo, via pra sempre as 10 primeiras mensagens).

export const HISTORY_LIMIT = 20
export const HISTORY_MESSAGE_MAX_CHARS = 1500
// Telegram: uma conversa por chat pra sempre — só o assunto recente conta.
export const TELEGRAM_HISTORY_WINDOW_HOURS = 12

export interface HistoryRow {
  content: string | null
  is_user: boolean
  created_at: string
}

// Ordem cronológica; pergunta e resposta gravadas no mesmo instante saem
// com a pergunta antes. Mensagem longa é cortada pra não estourar o prompt.
export function formatConversationHistory(rows: HistoryRow[], maxChars = HISTORY_MESSAGE_MAX_CHARS): string {
  const messages = rows
    .filter((r) => (r.content ?? '').trim() !== '')
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || Number(b.is_user) - Number(a.is_user))
  if (messages.length === 0) return ''

  const lines = messages.map((r) => {
    const content = r.content!.trim()
    const text = content.length > maxChars ? `${content.slice(0, maxChars)}… [cortado]` : content
    return `${r.is_user ? 'Usuário' : 'Cato'}: ${text}`
  })
  return `\n### HISTÓRICO DA CONVERSA ATUAL:\n${lines.join('\n')}\n\n`
}

export interface LoadHistoryOptions {
  conversationId: string
  workspaceId?: string
  // Só mensagens a partir daqui (ISO). Telegram usa a janela de horas.
  since?: string
  limit?: number
}

// deno-lint-ignore no-explicit-any
export async function loadConversationHistory(supabase: any, opts: LoadHistoryOptions): Promise<string> {
  let query = supabase
    .from('chat_messages')
    .select('content, is_user, created_at')
    .eq('conversation_id', opts.conversationId)
  if (opts.workspaceId) query = query.eq('workspace_id', opts.workspaceId)
  if (opts.since) query = query.gte('created_at', opts.since)

  // Mais novas primeiro (no empate, a resposta é a "mais nova") → as N
  // últimas; formatConversationHistory devolve a ordem cronológica.
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('is_user', { ascending: true })
    .limit(opts.limit ?? HISTORY_LIMIT)
  if (error) {
    console.error('[cato-history] erro ao buscar histórico:', error.message)
    return ''
  }
  return formatConversationHistory((data ?? []) as HistoryRow[])
}

export const telegramHistorySince = (now = new Date()) =>
  new Date(now.getTime() - TELEGRAM_HISTORY_WINDOW_HOURS * 60 * 60 * 1000).toISOString()
