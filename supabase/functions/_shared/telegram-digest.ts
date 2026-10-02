import { isEnabledByDefault } from './notification-recipients.ts'

// Resumo diário do Telegram: em vez de uma mensagem por notificação, junta tudo
// que apareceu desde o último resumo num texto só, organizado por uma IA. Aqui
// ficam só as partes puras (filtro, ordem, prompt, texto de reserva, divisão em
// mensagens), testáveis sem rede nem banco. A orquestração está em
// functions/telegram-digest/index.ts.

export interface DigestNotification {
  type: string
  severity: 'info' | 'warning' | 'critical' | 'success' | string
  title: string
  body: string | null
  created_at: string
}

/** Quantas notificações entram num resumo; o excedente vira "e mais N". */
export const MAX_ITEMS = 60
/** Limite do Telegram é 4096 caracteres por mensagem; sobra margem. */
export const TELEGRAM_CHUNK = 3800

const SEVERITY_ORDER = ['critical', 'warning', 'info', 'success']
const SEVERITY_LABEL: Record<string, string> = {
  critical: '🔴 Críticos',
  warning: '🟡 Atenção',
  info: 'ℹ️ Informativos',
  success: '✅ Concluídos',
}

const severityRank = (severity: string): number => {
  const index = SEVERITY_ORDER.indexOf(severity)
  return index === -1 ? SEVERITY_ORDER.length : index
}

/**
 * Remove os tipos que o usuário desligou (notification_settings) — mesma regra
 * do sino e do envio avulso: vale o padrão do tipo, e a linha do usuário sobrepõe.
 */
export const filterByPreferences = (
  items: DigestNotification[],
  overrides: Map<string, boolean>,
): DigestNotification[] => items.filter((n) => overrides.get(n.type) ?? isEnabledByDefault(n.type))

/** Críticos primeiro; dentro de cada gravidade, do mais antigo pro mais novo. */
export const sortForDigest = (items: DigestNotification[]): DigestNotification[] =>
  [...items].sort((a, b) =>
    severityRank(a.severity) - severityRank(b.severity) || a.created_at.localeCompare(b.created_at))

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Linha de fecho determinística: o total real, independente do que a IA escreveu. */
export const totalLine = (shown: number, total: number): string =>
  total > shown
    ? `Total: ${plural(total, 'aviso', 'avisos')} (mostrando os ${shown} mais importantes).`
    : `Total: ${plural(total, 'aviso', 'avisos')}.`

/** Resumo sem IA (reserva): agrupado por gravidade, com título e detalhe de cada aviso. */
export const fallbackDigest = (workspaceName: string, items: DigestNotification[], total = items.length): string => {
  const sorted = sortForDigest(items)
  const lines: string[] = [`📋 Resumo de ${workspaceName}`, '']
  for (const severity of [...SEVERITY_ORDER, '*']) {
    const group = sorted.filter((n) => (severity === '*' ? !SEVERITY_ORDER.includes(n.severity) : n.severity === severity))
    if (!group.length) continue
    lines.push(severity === '*' ? 'Outros' : SEVERITY_LABEL[severity], '')
    for (const n of group) {
      lines.push(`• ${n.title}`)
      if (n.body) lines.push(`  ${n.body}`)
    }
    lines.push('')
  }
  lines.push(totalLine(items.length, total))
  return lines.join('\n')
}

/** Prompt de sistema + dados para a IA organizar o resumo. */
export const buildDigestPrompt = (workspaceName: string, items: DigestNotification[]): { system: string; user: string } => {
  const system = [
    'Você é o Cato, assistente do app Domus (finanças e casa). Escreva o RESUMO das notificações abaixo para ser enviado numa única mensagem de Telegram, em português do Brasil.',
    'Regras:',
    '- Inclua TODAS as notificações. Nenhuma pode ficar de fora, mas junte as parecidas numa só linha.',
    '- Comece pelos críticos e depois pelos de atenção; agrupe por assunto (contas, cartões e faturas, orçamentos, assinaturas, estoque, metas etc.), com um título curto por grupo.',
    '- Texto simples: sem markdown, sem asteriscos, sem crases. Pode usar emoji com moderação e "•" para itens.',
    '- NUNCA invente nem altere números, valores, datas ou nomes: copie do que foi dado.',
    '- Preserve os valores em R$ e as datas de cada item. Ao juntar itens parecidos numa linha, liste os valores e datas de todos.',
    '- Tom direto e amigável, sem enrolação. Abra com UMA frase curta usando exatamente as contagens informadas em "Resumo numérico" (não calcule outras).',
    '- Não escreva o total no fim; ele é acrescentado depois.',
  ].join('\n')
  const lines = sortForDigest(items).map((n, i) =>
    `${i + 1}. [${n.severity}] (${n.type}) ${n.title}${n.body ? ` — ${n.body}` : ''}`)
  const count = (severity: string) => items.filter((n) => n.severity === severity).length
  const numbers = `${plural(items.length, 'aviso', 'avisos')}: ${count('critical')} crítico(s), ${count('warning')} de atenção, ${count('info')} informativo(s), ${count('success')} concluído(s)`
  return { system, user: `Casa: ${workspaceName}\nResumo numérico: ${numbers}.\nNotificações (${items.length}):\n${lines.join('\n')}` }
}

/** Limpa a resposta da IA: tira cercas de código e espaços; null se vazia. */
export const cleanAiText = (raw: string | null | undefined): string | null => {
  if (!raw) return null
  const text = raw.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/i, '').trim()
  return text.length >= 20 ? text : null
}

const DATE_TOKEN = /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g
const MONEY_TOKEN = /R\$\s*[\d.,]*\d/g
const digitsOnly = (text: string) => text.replace(/\D/g, '')

/**
 * Trava contra invenção: toda data e todo valor em R$ do texto da IA tem que
 * existir nas notificações de origem (valores comparados só pelos dígitos, para
 * aceitar "13117,20" × "13.117,20"). Modelos pequenos às vezes inventam ou
 * "completam" datas; nesse caso o resumo cai para a versão sem IA.
 */
export const isFaithful = (aiText: string, items: DigestNotification[]): boolean => {
  const source = items.map((n) => `${n.title} ${n.body ?? ''}`).join('\n')
  const sourceMoney = new Set((source.match(MONEY_TOKEN) ?? []).map(digitsOnly))
  const datesOk = (aiText.match(DATE_TOKEN) ?? []).every((date) => source.includes(date))
  const moneyOk = (aiText.match(MONEY_TOKEN) ?? []).every((value) => sourceMoney.has(digitsOnly(value)))
  return datesOk && moneyOk
}

/** Quebra o texto em mensagens do Telegram, sempre entre linhas. */
export const splitForTelegram = (text: string, max = TELEGRAM_CHUNK): string[] => {
  if (text.length <= max) return [text]
  const chunks: string[] = []
  let current = ''
  for (const line of text.split('\n')) {
    // Linha sozinha maior que o limite: corta no marro, é raro.
    const pieces = line.length > max ? line.match(new RegExp(`.{1,${max}}`, 'gs')) ?? [line] : [line]
    for (const piece of pieces) {
      if (current && current.length + piece.length + 1 > max) {
        chunks.push(current)
        current = piece
      } else {
        current = current ? `${current}\n${piece}` : piece
      }
    }
  }
  if (current) chunks.push(current)
  return chunks
}

/** Cabeçalho fixo + texto da IA + linha de total. */
export const finalizeDigest = (workspaceName: string, aiText: string, shown: number, total: number): string =>
  `📋 Resumo de ${workspaceName}\n\n${aiText}\n\n${totalLine(shown, total)}`
