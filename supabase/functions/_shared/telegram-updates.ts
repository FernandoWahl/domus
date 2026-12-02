// Dedupe de update do Telegram: o mesmo update_id chega de novo quando o
// webhook demora ou falha (reenvio automático do Telegram). Registra o id em
// telegram_processed_updates; só quem conseguiu inserir processa.
import { trimEndChars } from './text-utils.ts'

const UNIQUE_VIOLATION = '23505'
const RETENTION_MS = 3 * 24 * 60 * 60 * 1000

// true = update novo (processar); false = repetido (ignorar).
// Falha do banco que não seja duplicidade não bloqueia a mensagem: melhor
// arriscar uma resposta repetida do que perder a mensagem do usuário.
export async function claimTelegramUpdate(supabase: any, updateId: unknown): Promise<boolean> {
  if (typeof updateId !== 'number' || !Number.isFinite(updateId)) return true
  const { error } = await supabase.from('telegram_processed_updates').insert({ update_id: updateId })
  if (!error) {
    // Limpeza ocasional (1 a cada 50 updates) pra tabela não crescer.
    if (updateId % 50 === 0) {
      const cutoff = new Date(Date.now() - RETENTION_MS).toISOString()
      const { error: cleanupError } = await supabase.from('telegram_processed_updates').delete().lt('received_at', cutoff)
      if (cleanupError) console.error('telegram-updates: limpeza falhou:', cleanupError.message)
    }
    return true
  }
  if (error.code === UNIQUE_VIOLATION) return false
  console.error('telegram-updates: não consegui registrar o update, processando mesmo assim:', error.message)
  return true
}

// "sim" e variações comuns (inclusive com erro de digitação) pra confirmar a
// ação pendente por texto, no lugar do botão.
const AFFIRMATIVE = /^\/?(sim|s|ss|confirma|confirmar|confirmado|confirmo|ok|okay|yes|y|isso|pode|pod|pode sim|pode lan[çc]ar|pod lan[çc]ar|pode registrar|pode salvar|pode criar|pode seguir|pode mandar|lan[çc]a|lance|manda|manda ver|bora|beleza|blz|certo|perfeito|fechado)$/i
const NEGATIVE = /^\/?(não|nao|n|cancela|cancelar|cancelado|no|deixa|esquece|deixa pra l[áa])$/i

const normalizeAnswer = (text: string) => trimEndChars(text.trim(), '.!…👍✅', { whitespace: true }).replace(/\s+/g, ' ')

export const isAffirmative = (text: string): boolean => AFFIRMATIVE.test(normalizeAnswer(text))
export const isNegative = (text: string): boolean => NEGATIVE.test(normalizeAnswer(text))
