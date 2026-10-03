// Contexto das mensagens do Telegram que vão pro Cato: quem falou (no grupo) e a
// quem a pessoa está respondendo. Funções puras, testáveis sem rede nem banco;
// a ligação com o webhook está em telegram-webhook/index.ts.

export interface TelegramUser {
  id?: number
  first_name?: string
  last_name?: string
  username?: string
  is_bot?: boolean
}

export interface TelegramReplyTo {
  from?: TelegramUser
  text?: string
  caption?: string
}

/** Máximo de caracteres da mensagem citada que entram no prompt. */
export const REPLY_QUOTE_MAX = 300

/** Nome pra mostrar: "Nome Sobrenome", senão "@usuario"; null se não houver nada. */
export const displayName = (user: TelegramUser | null | undefined): string | null => {
  if (!user) return null
  const full = [user.first_name, user.last_name].map((p) => (p ?? '').trim()).filter(Boolean).join(' ')
  if (full) return full
  return user.username ? `@${user.username}` : null
}

/**
 * No grupo todo mundo falava como "Usuário" (e o bot só conhece quem fez o
 * pareamento), então o histórico misturava as pessoas. Prefixa o nome de quem
 * falou. Em conversa privada não muda nada.
 */
export const labelSpeaker = (text: string, isGroup: boolean, sender: TelegramUser | null | undefined): string => {
  if (!isGroup || !text) return text
  const name = displayName(sender)
  return name ? `[${name}] ${text}` : text
}

const truncate = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

/**
 * Quando a pessoa responde a uma mensagem ("sim", "esse", "o outro"), o texto
 * citado é o contexto. Sem isso o Cato só via "sim" solto, principalmente se a
 * mensagem citada já saiu da janela de histórico. `botId` marca a citação do
 * próprio bot como "Cato".
 */
export const withReplyContext = (text: string, replyTo: TelegramReplyTo | null | undefined, botId: number | null): string => {
  const quoted = (replyTo?.text ?? replyTo?.caption ?? '').replace(/\s+/g, ' ').trim()
  if (!text || !quoted) return text
  const author = botId !== null && replyTo?.from?.id === botId ? 'Cato' : (displayName(replyTo?.from) ?? 'outra pessoa')
  return `${text}\n(em resposta a ${author}: "${truncate(quoted, REPLY_QUOTE_MAX)}")`
}

// ─── Janela de continuidade no grupo ────────────────────────────────────────
// No grupo o Cato só atende mensagem dirigida a ele (comando, @menção ou reply).
// Pra continuar um assunto sem repetir o @ toda hora, depois de atender alguém,
// as mensagens DESSA mesma pessoa valem como dirigidas a ele por alguns minutos.
// A janela renova a cada atendimento e é por pessoa: outra pessoa falando solto
// não entra, e quem for atendido depois assume a janela.

/** Quanto tempo, depois do último atendimento, a pessoa continua sendo atendida sem @. */
export const CONTINUATION_WINDOW_MS = 5 * 60 * 1000

export interface TurnMarker {
  last_turn_telegram_user_id: number | string | null
  last_turn_at: string | null
}

export const isContinuation = (
  marker: TurnMarker | null | undefined,
  senderId: number | string | null | undefined,
  now = Date.now(),
  windowMs = CONTINUATION_WINDOW_MS,
): boolean => {
  if (senderId === null || senderId === undefined || !marker?.last_turn_at || marker.last_turn_telegram_user_id === null) return false
  if (String(marker.last_turn_telegram_user_id) !== String(senderId)) return false
  const elapsed = now - new Date(marker.last_turn_at).getTime()
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= windowMs
}
