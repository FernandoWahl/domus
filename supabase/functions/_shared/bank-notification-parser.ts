// Interpretação de notificações do celular (bancos, carteiras, Pix...) para a
// fila "A conferir". Parte pura (sem rede nem banco): regras por palavras-chave,
// montagem/validação do prompt de IA de reserva e sugestão de conta/cartão.
// A orquestração está em functions/bank-notification-intake/index.ts.

export interface RawNotification {
  package: string
  appLabel?: string | null
  title?: string | null
  text: string
}

export type Direction = 'in' | 'out'
export type Kind = 'card_purchase' | 'pix_in' | 'pix_out' | 'boleto' | 'other'

export interface ParsedNotification {
  amount: number
  direction: Direction | null
  kind: Kind
  merchant: string | null
  cardLast4: string | null
}

/** Texto do aparelho usado na interpretação: título e corpo juntos, sem quebras repetidas. */
export const fullText = (n: Pick<RawNotification, 'title' | 'text'>): string =>
  [n.title, n.text].filter(Boolean).join(' — ').replace(/\s+/g, ' ').trim()

/** Sem acento, minúsculo — só para comparar palavras-chave. */
export const fold = (text: string): string =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** "1.234,56" -> 1234.56; "50" -> 50. NaN se não for número. */
export const parseBrl = (raw: string): number => {
  const cleaned = raw.replace(/\./g, '').replace(',', '.')
  return /^\d+(\.\d{1,2})?$/.test(cleaned) ? Number(cleaned) : Number.NaN
}

const AMOUNT_RE = /R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+(?:,\d{2})?)/g
// Valor que não é o da transação: saldo, limite etc. logo antes do R$.
const NOT_TRANSACTION_BEFORE = /(saldo|limite|dispon[ií]vel|disponivel|fatura (?:atual|fechada)|total da fatura)[^R]{0,25}$/i

/**
 * Valores em R$ do texto, na ordem, sem os que descrevem saldo/limite. O
 * primeiro é o valor da transação.
 */
export const transactionAmounts = (text: string): number[] => {
  const amounts: number[] = []
  for (const match of text.matchAll(AMOUNT_RE)) {
    const before = text.slice(Math.max(0, (match.index ?? 0) - 30), match.index ?? 0)
    if (NOT_TRANSACTION_BEFORE.test(before)) continue
    const value = parseBrl(match[1])
    if (Number.isFinite(value) && value > 0) amounts.push(value)
  }
  return amounts
}

const PROMO_WORDS = [
  'oferta', 'promo', 'cashback', 'ganhe', 'desconto', 'cupom', 'pre-aprovad', 'emprestimo', 'parcele',
  'simule', 'aproveite', 'black friday', 'sorteio', 'indique', 'convide', 'liberado para voce', 'credito disponivel',
]

/** Propaganda com valor ("Ganhe R$ 50 de cashback") não é transação. */
export const isPromotional = (text: string): boolean => {
  const folded = fold(text)
  return PROMO_WORDS.some((word) => folded.includes(word))
}

const IN_WORDS = ['voce recebeu', 'recebeu um pix', 'pix recebido', 'recebido', 'deposito', 'credito em conta', 'estorno', 'estornad', 'reembolso', 'transferencia recebida']
const OUT_WORDS = ['compra', 'aprovad', 'voce pagou', 'pagamento', 'pix enviado', 'voce enviou', 'voce transferiu', 'transferencia enviada', 'debito', 'saque', 'enviou um pix', 'pagou']

const detectDirection = (folded: string): Direction | null => {
  // Estorno vence "compra" ("compra estornada" devolve o dinheiro).
  if (IN_WORDS.some((word) => folded.includes(word))) return 'in'
  if (OUT_WORDS.some((word) => folded.includes(word))) return 'out'
  return null
}

const detectKind = (folded: string, direction: Direction | null): Kind => {
  if (folded.includes('pix')) return direction === 'in' ? 'pix_in' : 'pix_out'
  if (folded.includes('boleto')) return 'boleto'
  if (folded.includes('compra') || folded.includes('cartao')) return 'card_purchase'
  return 'other'
}

const LAST4_RE = /(?:final|cart[aã]o|\*{2,4}|•{2,4}|x{4})\s*(?:de\s*)?(?:[:#]\s*)?(\d{4})\b/i

export const detectCardLast4 = (text: string): string | null => text.match(LAST4_RE)?.[1] ?? null

const MERCHANT_STOP = String.raw`(?:\s+(?:com|no cart[aã]o|cart[aã]o|final|[àa]s|as|em \d|via|foi)\b|[.,;!\n]|\s+—|$)`
const MERCHANT_PATTERNS: Record<'out' | 'in', RegExp[]> = {
  out: [
    new RegExp(String.raw`\b(?:aprovad[ao]|compra)[^.\n]*?\b(?:em|no|na)\s+([^.,;\n—]+?)${MERCHANT_STOP}`, 'i'),
    new RegExp(String.raw`\b(?:para|pra|a favor de)\s+([^.,;\n—]+?)${MERCHANT_STOP}`, 'i'),
    new RegExp(String.raw`\bpag(?:ou|amento)[^.\n]*?\b(?:em|no|na|a|para)\s+([^.,;\n—]+?)${MERCHANT_STOP}`, 'i'),
    // Último recurso: qualquer "em/no/na X" (as palavras de enchimento caem em cleanMerchant).
    new RegExp(String.raw`\b(?:em|no|na)\s+([^.,;\n—]+?)${MERCHANT_STOP}`, 'i'),
  ],
  in: [new RegExp(String.raw`\b(?:de|por)\s+([A-ZÀ-Ú][^.,;\n—]+?)${MERCHANT_STOP}`)],
}

// "no seu cartão", "na sua conta": não são o estabelecimento.
const FILLER_MERCHANTS = new Set(['seu', 'sua', 'seu cartao', 'sua conta', 'cartao', 'conta', 'credito', 'debito', 'app', 'aplicativo'])

const cleanMerchant = (raw: string): string | null => {
  const cleaned = raw.replace(/\s+/g, ' ').replace(/^(?:o|a|um|uma)\s+/i, '').trim().slice(0, 60)
  // "R$ 45,90", só dígitos ou palavra solta curta não são nome de lugar.
  if (!cleaned || /^R\$/.test(cleaned) || /^[\d.,\s]+$/.test(cleaned) || cleaned.length < 2) return null
  if (FILLER_MERCHANTS.has(fold(cleaned))) return null
  return cleaned
}

export const detectMerchant = (text: string, direction: Direction | null): string | null => {
  for (const pattern of MERCHANT_PATTERNS[direction ?? 'out']) {
    // Várias ocorrências ("de R$ 200,00 de João Silva"): vale a primeira que parece nome.
    const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
    for (const match of text.matchAll(global)) {
      const merchant = match[1] ? cleanMerchant(match[1]) : null
      if (merchant) return merchant
    }
  }
  return null
}

// Carteiras (Google Wallet etc.): título = estabelecimento, texto = "R$ 27,10 com Cartão X".
const WALLET_TEXT_RE = /^\s*R\$\s*[\d.,]+\s+(?:com|no|na)\s+(?:o\s+|a\s+)?cart[aã]o/i

/**
 * Interpreta pelas regras. null = não é transação (sem valor em R$, só
 * saldo/limite, ou propaganda): nada é gravado.
 */
export const parseBankNotification = (raw: Pick<RawNotification, 'title' | 'text'>): ParsedNotification | null => {
  const text = fullText(raw)
  if (!text || isPromotional(text)) return null
  const [amount] = transactionAmounts(text)
  if (amount === undefined) return null
  const folded = fold(text)
  const isWalletText = WALLET_TEXT_RE.test(raw.text ?? '')
  // "R$ 27,10 com Cartão X" é sempre uma compra (saída), mesmo sem verbo.
  const direction = detectDirection(folded) ?? (isWalletText ? 'out' : null)
  let merchant = detectMerchant(text, direction)
  // Sem verbo no texto, quem diz onde foi é o título (que não pode ser um valor).
  if (!merchant && isWalletText && raw.title && !/R\$/.test(raw.title)) merchant = cleanMerchant(raw.title)
  return {
    amount,
    direction,
    kind: detectKind(folded, direction),
    merchant,
    cardLast4: detectCardLast4(text),
  }
}

/** Regras não fecharam o quadro: vale pedir ajuda à IA. */
export const needsAi = (parsed: ParsedNotification): boolean =>
  parsed.direction === null || (parsed.merchant === null && parsed.kind !== 'boleto')

// ─── IA de reserva ───────────────────────────────────────────────────────────

export const buildAiPrompt = (raw: Pick<RawNotification, 'title' | 'text'> & { appLabel?: string | null }): { system: string; user: string } => ({
  system: [
    'Você extrai dados de UMA notificação de celular de um app financeiro brasileiro. Responda SOMENTE um JSON, sem texto fora dele.',
    'Formato: {"is_transaction": boolean, "amount": number|null, "direction": "in"|"out"|null, "kind": "card_purchase"|"pix_in"|"pix_out"|"boleto"|"other", "merchant": string|null, "card_last4": string|null}',
    '- is_transaction = false para propaganda, ofertas, saldo, limite ou qualquer coisa que não seja uma movimentação já ocorrida ou cobrada.',
    '- amount é o valor da movimentação em reais (número, ponto decimal), copiado do texto; nunca invente.',
    '- direction "out" = dinheiro saiu (compra, pagamento, Pix enviado); "in" = dinheiro entrou.',
    '- merchant: nome do estabelecimento/pessoa como aparece no texto, ou null.',
    '- card_last4: 4 dígitos finais do cartão se aparecerem, senão null.',
  ].join('\n'),
  user: `App: ${raw.appLabel ?? 'desconhecido'}\nNotificação: ${fullText(raw)}`,
})

const KINDS: Kind[] = ['card_purchase', 'pix_in', 'pix_out', 'boleto', 'other']

/**
 * Valida a resposta da IA contra o texto original: o valor tem que existir no
 * texto (modelo pequeno às vezes inventa). null = descartar a resposta.
 */
export const parseAiResponse = (rawContent: string | null | undefined, sourceText: string): ParsedNotification | null | 'not_transaction' => {
  if (!rawContent) return null
  const json = rawContent.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/i, '').trim()
  let data: any
  try {
    data = JSON.parse(json)
  } catch {
    return null
  }
  if (data?.is_transaction === false) return 'not_transaction'
  const amount = Number(data?.amount)
  if (!Number.isFinite(amount) || amount <= 0) return null
  if (!transactionAmounts(sourceText).concat(allAmounts(sourceText)).some((v) => Math.abs(v - amount) < 0.005)) return null
  const direction: Direction | null = data.direction === 'in' || data.direction === 'out' ? data.direction : null
  const kind: Kind = KINDS.includes(data.kind) ? data.kind : 'other'
  const merchant = typeof data.merchant === 'string' ? cleanMerchant(data.merchant) : null
  const last4 = typeof data.card_last4 === 'string' && /^\d{4}$/.test(data.card_last4) && sourceText.includes(data.card_last4) ? data.card_last4 : null
  return { amount, direction, kind, merchant, cardLast4: last4 }
}

const allAmounts = (text: string): number[] =>
  [...text.matchAll(AMOUNT_RE)].map((m) => parseBrl(m[1])).filter(Number.isFinite)

/** Junta o que as regras acharam com o que a IA acrescentou (regra tem prioridade onde achou). */
export const mergeParsed = (rules: ParsedNotification, ai: ParsedNotification): ParsedNotification => ({
  amount: rules.amount,
  direction: rules.direction ?? ai.direction,
  kind: rules.kind !== 'other' ? rules.kind : ai.kind,
  merchant: rules.merchant ?? ai.merchant,
  cardLast4: rules.cardLast4 ?? ai.cardLast4,
})

// ─── Sugestão de conta/cartão ────────────────────────────────────────────────

export interface TargetCard { id: string; last_4_digits: string[] | null; institution_name: string | null; name: string | null }
export interface TargetAccount { id: string; institution_name: string | null; name: string | null }

export interface Suggestion { accountId: string | null; creditCardId: string | null }

const mentions = (haystack: string, name: string | null): boolean => {
  const key = fold(name ?? '').replace(/[^a-z0-9 ]/g, '').trim()
  return key.length >= 3 && haystack.includes(key)
}

/**
 * Cartão pelo final dos dígitos; senão pelo nome da instituição no app/pacote
 * (compra de cartão) ou conta da instituição (Pix, boleto, débito). Só sugere
 * quando há um único candidato — na dúvida, deixa em branco.
 */
export const suggestTargets = (
  parsed: ParsedNotification,
  source: { appLabel?: string | null; package: string },
  cards: TargetCard[],
  accounts: TargetAccount[],
): Suggestion => {
  const none: Suggestion = { accountId: null, creditCardId: null }
  if (parsed.cardLast4) {
    const byDigits = cards.filter((c) => (c.last_4_digits ?? []).includes(parsed.cardLast4!))
    if (byDigits.length === 1) return { accountId: null, creditCardId: byDigits[0].id }
  }
  const haystack = fold(`${source.appLabel ?? ''} ${source.package}`)
  const byInstitution = <T extends { institution_name: string | null; name: string | null }>(items: T[]) =>
    items.filter((item) => mentions(haystack, item.institution_name))
  if (parsed.kind === 'card_purchase') {
    const found = byInstitution(cards)
    if (found.length === 1) return { accountId: null, creditCardId: found[0].id }
    return none
  }
  const found = byInstitution(accounts)
  return found.length === 1 ? { accountId: found[0].id, creditCardId: null } : none
}

// ─── Mesma compra avisada por dois apps ──────────────────────────────────────

/** Janela em que dois avisos de mesmo valor e lugar contam como a mesma compra. */
export const SAME_PURCHASE_WINDOW_MS = 10 * 60_000

export interface ExistingNotification { amount: number | string; merchant: string | null; posted_at: string }

const sameMerchant = (a: string | null, b: string | null): boolean =>
  !!a && !!b && fold(a).replace(/\s+/g, ' ').trim() === fold(b).replace(/\s+/g, ' ').trim()

/**
 * A compra pode chegar por dois apps (banco + carteira). É a mesma se o valor
 * e o estabelecimento (os dois conhecidos) batem e a hora está na janela. Sem
 * estabelecimento nos dois lados não dá para afirmar: mantém os dois.
 */
export const isSamePurchase = (
  existing: ExistingNotification,
  parsed: Pick<ParsedNotification, 'amount' | 'merchant'>,
  postedAtMs: number,
  windowMs = SAME_PURCHASE_WINDOW_MS,
): boolean =>
  Math.abs(Number(existing.amount) - parsed.amount) < 0.005 &&
  Math.abs(new Date(existing.posted_at).getTime() - postedAtMs) <= windowMs &&
  sameMerchant(existing.merchant, parsed.merchant)

/** Chave de deduplicação: o mesmo aviso reenviado pela fila não duplica. */
export const dedupeKey = async (pkg: string, postedAtMs: number, text: string): Promise<string> => {
  const data = new TextEncoder().encode(`${pkg}|${postedAtMs}|${fold(text).replace(/\s+/g, ' ').trim()}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** posted_at do aparelho com guarda: relógio errado no futuro vira "agora"; epoch inválido também. */
export const safePostedAt = (postedAtMs: unknown, nowMs: number): number => {
  const value = Number(postedAtMs)
  if (!Number.isFinite(value) || value <= 0) return nowMs
  return value > nowMs + 5 * 60_000 ? nowMs : value
}
