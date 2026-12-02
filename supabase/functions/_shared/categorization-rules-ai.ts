// IA da tela de Regras (Management > Regras) — só prompt, schema, parse e
// helpers determinísticos (puro, testável). A edge function
// categorization-rules-ai faz as chamadas e busca os dados.
//
// Categoria vai pro modelo como LISTA NUMERADA ("3. Alimentação › Outros
// [despesa]") e volta pelo número: nome não é único ("Outros" existe em
// quase todo grupo), número é.

import { categoryTypeLabel } from './ai-categorize.ts'

export type MatchType = 'contains' | 'starts_with' | 'equals'
export const MATCH_TYPES: MatchType[] = ['contains', 'starts_with', 'equals']

export interface RuleDraft {
  match_type: MatchType
  terms: string[]
  tx_type: 'income' | 'expense' | null
  min_amount: number | null
  max_amount: number | null
  account_id: string | null
  credit_card_id: string | null
  category_id: string | null
  tag_ids: string[]
  origin: 'suggested' | 'ai'
  // contexto pra tela (não vai pro banco)
  reason?: string
  samples?: string[]
  count?: number
}

export interface CategoryOption {
  id: string
  name: string
  type: string
  parent_name?: string | null
  system_key?: string | null
}

export interface Candidate {
  key: string
  type: 'income' | 'expense'
  count: number
  uncategorized: number
  category_id: string | null
  consistency: number | null
  samples: string[]
}

// Regra de termos repetida nos 3 prompts: termos são ALTERNATIVAS ("ou").
const TERMS_RULE = [
  'Cada termo precisa ser um trecho LITERAL que aparece nas descrições (pode tirar acento e maiúscula,',
  'mas não tire palavras do meio: "Loja de Eletrônicos" → "LOJA DE ELETRONICOS", nunca "LOJA ELETRONICOS").',
  'Os termos são ALTERNATIVAS: basta UM deles aparecer na descrição pra regra valer. Por isso cada termo',
  'precisa identificar o estabelecimento SOZINHO — nome com várias palavras é UM termo só',
  '(certo: ["LOJA ELETRONICOS"]; errado: ["LOJA", "ELETRONICOS"], porque "LOJA" pegaria qualquer loja).',
  'Nunca use palavra genérica sozinha (LOJA, PAGAMENTO, COMPRA, PIX, TRANSFERENCIA, CARTAO).',
]

// Termo que sozinho casaria com quase tudo — descartado nas sugestões
// automáticas (a IA às vezes insiste). Regra manual pode usar à vontade.
const GENERIC_TERMS = new Set([
  'loja', 'lojas', 'pagamento', 'pagto', 'pag', 'compra', 'compras', 'pix', 'ted', 'doc', 'transferencia',
  'transf', 'cartao', 'debito', 'credito', 'deposito', 'saque', 'boleto', 'fatura', 'recebido', 'enviado', 'pedido',
])
export function isGenericTerm(term: string): boolean {
  return GENERIC_TERMS.has(term.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim())
}

const MAX_TERMS = 5
const MAX_TERM_LENGTH = 40

// Termos limpos: sem vazio, sem repetidos (ignorando caixa/acento), curtos.
export function cleanTerms(terms: unknown): string[] {
  if (!Array.isArray(terms)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of terms) {
    if (typeof raw !== 'string') continue
    const term = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TERM_LENGTH)
    const key = term.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    if (term.length < 2 || seen.has(key)) continue
    seen.add(key)
    out.push(term)
    if (out.length >= MAX_TERMS) break
  }
  return out
}

export function categoryLabel(c: CategoryOption): string {
  const type = categoryTypeLabel({ type: c.type, systemKey: c.system_key })
  return `${c.parent_name ? `${c.parent_name} › ` : ''}${c.name}${type ? ` [${type}]` : ''}`
}

export function categoryList(categories: CategoryOption[]): string[] {
  return categories.map((c, i) => `${i + 1}. ${categoryLabel(c)}`)
}

// Número devolvido pela IA → categoria, só se o tipo for compatível.
export function pickCategory(categories: CategoryOption[], index: unknown, txType: string | null): string | null {
  const n = typeof index === 'number' ? index : Number(index)
  if (!Number.isInteger(n) || n < 1 || n > categories.length) return null
  const c = categories[n - 1]
  if (txType && c.type !== txType && c.type !== 'both') return null
  return c.id
}

function parseJson<T>(content: string | null | undefined): T | null {
  if (!content) return null
  try {
    return JSON.parse(content) as T
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Regras que já existem (ativas ou pausadas) não são sugeridas de novo
// ---------------------------------------------------------------------------
export interface ExistingRule {
  match_type: MatchType
  terms: string[]
  tx_type?: 'income' | 'expense' | null
}

// Mesma normalização/casamento do banco (normalize_rule_text / rule_text_matches).
export function normalizeRuleText(value: string | null | undefined): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function ruleTextMatches(matchType: MatchType, terms: string[], description: string): boolean {
  const d = normalizeRuleText(description)
  return terms.some((term) => {
    const t = normalizeRuleText(term)
    if (!t) return false
    if (matchType === 'starts_with') return d.startsWith(t)
    if (matchType === 'equals') return d === t
    return d.includes(t)
  })
}

// Chave do termo, igual a rule_candidate_key no banco: 2 primeiras palavras
// só com letras, sem palavras de ligação — "LOJA ELETRONICOS" e "Loja de
// Eletrônicos" dão a mesma chave (regra equivalente).
export function termKey(term: string | null | undefined): string {
  return normalizeRuleText(term).replace(/[^a-z ]/g, ' ').split(/\s+/)
    .filter((w) => w.length >= 2 && !KEY_STOPWORDS.has(w)).slice(0, 2).join(' ')
}
const KEY_STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para', 'pra', 'em', 'no', 'na', 'the', 'of'])

// Sugestão que já existe como regra (ativa ou pausada) do mesmo tipo cai fora:
// termo equivalente (mesma chave) ou, no 'suggest', regra que já pega os
// exemplos do grupo. No 'refine' só a equivalência de termo (a sugestão é,
// de propósito, mais específica que a regra original, que ainda a pega).
export function dropExistingDrafts(drafts: RuleDraft[], rules: ExistingRule[], mode: 'suggest' | 'refine'): RuleDraft[] {
  return drafts.filter((d) => {
    const sameType = rules.filter((r) => !r.tx_type || !d.tx_type || r.tx_type === d.tx_type)
    const existingKeys = new Set(sameType.flatMap((r) => r.terms.map(termKey)).filter(Boolean))
    if (d.terms.some((t) => existingKeys.has(termKey(t)))) return false
    if (mode === 'refine') return true
    return !(d.samples ?? []).some((sample) => sameType.some((r) => ruleTextMatches(r.match_type, r.terms, sample)))
  })
}

// Plano B quando nenhum termo da IA casa com os exemplos: trecho literal da
// 1ª descrição, da 1ª à 2ª palavra-chave (mantém "de"/"da" do meio) —
// "Loja de Eletrônicos 123" → "LOJA DE ELETRONICOS".
const STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para', 'pra', 'em', 'no', 'na', 'the', 'of'])
export function literalTermFromSample(sample: string | null | undefined): string {
  const words = normalizeRuleText(sample).replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 2)
  const keyIdx = words.map((w, i) => (STOPWORDS.has(w) ? -1 : i)).filter((i) => i >= 0)
  if (!keyIdx.length) return ''
  const span = words.slice(keyIdx[0], (keyIdx[1] ?? keyIdx[0]) + 1).join(' ').toUpperCase()
  return span.length >= 3 && normalizeRuleText(sample).includes(span.toLowerCase()) ? span : ''
}

// ---------------------------------------------------------------------------
// Sugerir regras a partir de candidatas (get_categorization_rule_candidates)
// ---------------------------------------------------------------------------
export function buildSuggestPrompt(candidates: Candidate[], categories: CategoryOption[]): string {
  return [
    'Você cria regras de categorização automática de transações financeiras pessoais (Brasil).',
    'Cada grupo abaixo reúne descrições bancárias parecidas que se repetem. Pra cada grupo:',
    '- terms: 1 a 3 termos CURTOS que identificam o estabelecimento em qualquer variação da descrição',
    '  (ex: "UBER *TRIP HELP.UBER.COM" → ["UBER"]; "PAG*JoseSilva" → ["PAG*JOSE"]).',
    '  Nunca números de pedido, datas, cidades ou códigos. Em maiúsculas.',
    ...TERMS_RULE.map((l) => `  ${l}`),
    '- match_type: "contains" (padrão), "starts_with" se o termo só vale no começo, "equals" raramente.',
    '- category: número da categoria da lista. Se o grupo já tem categoria (entre chaves), repita esse',
    '  número. Se não tiver, escolha a melhor do MESMO tipo; 0 se nenhuma servir.',
    '- skip: true se o grupo for genérico demais pra virar regra (ex: "PIX RECEBIDO", "COMPRA CARTAO",',
    '  "TRANSFERENCIA", nomes de pessoa comuns) — regra assim categorizaria errado.',
    '- reason: até 12 palavras explicando a regra.',
    '',
    'Categorias:',
    ...categoryList(categories),
    '',
    'Grupos:',
    ...candidates.map((c, i) => {
      const catIndex = c.category_id ? categories.findIndex((x) => x.id === c.category_id) + 1 : 0
      const cat = catIndex > 0 ? ` {categoria ${catIndex}}` : ''
      return `${i}. [${c.type === 'income' ? 'receita' : 'despesa'}] ${c.count}x${cat}: ${c.samples.slice(0, 4).join(' | ')}`
    }),
  ].join('\n')
}

export const SUGGEST_SCHEMA = {
  name: 'rule_suggestions',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            index: { type: 'integer' },
            terms: { type: 'array', items: { type: 'string' } },
            match_type: { type: 'string', enum: MATCH_TYPES },
            category: { type: 'integer' },
            skip: { type: 'boolean' },
            reason: { type: 'string' },
          },
          required: ['index', 'terms', 'match_type', 'category', 'skip', 'reason'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
}

export function parseSuggestions(content: string | null | undefined, candidates: Candidate[], categories: CategoryOption[]): RuleDraft[] {
  const parsed = parseJson<{ items?: { index: number; terms: string[]; match_type: string; category: number; skip: boolean; reason: string }[] }>(content)
  const drafts: RuleDraft[] = []
  const seen = new Set<string>()
  for (const item of parsed?.items ?? []) {
    const cand = candidates[item?.index]
    if (!cand || item.skip) continue
    const matchType = MATCH_TYPES.includes(item.match_type as MatchType) ? (item.match_type as MatchType) : 'contains'
    // Termo tem que aparecer em algum exemplo real do grupo (a IA às vezes
    // "limpa" demais: "Loja de Eletrônicos" → "LOJA ELETRONICOS" não casaria).
    let terms = cleanTerms(item.terms)
      .filter((t) => !isGenericTerm(t))
      .filter((t) => cand.samples.some((sample) => ruleTextMatches(matchType, [t], sample)))
    if (!terms.length) {
      const fallback = literalTermFromSample(cand.samples[0])
      if (fallback && !isGenericTerm(fallback) && ruleTextMatches('contains', [fallback], cand.samples[0])) terms = [fallback]
    }
    // Categoria já consistente no histórico manda; a da IA só vale pra grupo sem categoria.
    const categoryId = cand.category_id ?? pickCategory(categories, item.category, cand.type)
    if (!terms.length || !categoryId) continue
    // Mesma regra sugerida por dois grupos (ex: "pagamento fatura" em duas variações): uma só.
    const dedupeKey = `${cand.type}|${categoryId}|${terms.map((t) => t.toLowerCase()).sort((a, b) => a.localeCompare(b)).join(',')}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    drafts.push({
      match_type: matchType,
      terms,
      tx_type: cand.type,
      min_amount: null,
      max_amount: null,
      account_id: null,
      credit_card_id: null,
      category_id: categoryId,
      tag_ids: [],
      origin: 'suggested',
      reason: typeof item.reason === 'string' ? item.reason.slice(0, 140) : undefined,
      samples: cand.samples.slice(0, 3),
      count: cand.count,
    })
  }
  return drafts
}

// ---------------------------------------------------------------------------
// Montar condição a partir de exemplos
// ---------------------------------------------------------------------------
export interface ExampleTx {
  description: string
  amount: number
  type: 'income' | 'expense'
  account_id: string | null
  credit_card_id: string | null
  category_id: string | null
}

// Filtros que dá pra deduzir sem IA: mesmo tipo, mesma conta/cartão, valor
// parecido (maior ≤ 1,3× o menor → faixa com 10% de folga).
export function filtersFromExamples(examples: ExampleTx[]): Pick<RuleDraft, 'tx_type' | 'account_id' | 'credit_card_id' | 'min_amount' | 'max_amount' | 'category_id'> {
  const all = <K extends keyof ExampleTx>(key: K) => {
    const first = examples[0]?.[key] ?? null
    return examples.length > 0 && examples.every((e) => (e[key] ?? null) === first) ? first : null
  }
  const amounts = examples.map((e) => Math.abs(Number(e.amount) || 0)).filter((a) => a > 0)
  const min = amounts.length ? Math.min(...amounts) : 0
  const max = amounts.length ? Math.max(...amounts) : 0
  const similar = amounts.length >= 2 && min > 0 && max / min <= 1.3
  return {
    tx_type: all('type') as RuleDraft['tx_type'],
    account_id: all('account_id') as string | null,
    credit_card_id: all('credit_card_id') as string | null,
    min_amount: similar ? Math.round(min * 0.9 * 100) / 100 : null,
    max_amount: similar ? Math.round(max * 1.1 * 100) / 100 : null,
    category_id: all('category_id') as string | null,
  }
}

export function buildExamplesPrompt(examples: string[], history: string[]): string {
  return [
    'Descrições bancárias de lançamentos que devem cair na MESMA regra de categorização:',
    ...examples.map((d) => `- ${d}`),
    '',
    history.length ? 'Outras descrições parecidas do histórico (pra achar variações do mesmo estabelecimento):' : '',
    ...history.slice(0, 30).map((d) => `- ${d}`),
    '',
    'Devolva os termos (1 a 5, em maiúsculas, curtos) que pegam TODOS os exemplos e as variações',
    'do mesmo estabelecimento no histórico, sem pegar outros estabelecimentos. Sem números de pedido,',
    'datas ou códigos. match_type: "contains" (padrão), "starts_with" ou "equals".',
    ...TERMS_RULE,
  ].filter((l) => l !== '').join('\n')
}

export const EXAMPLES_SCHEMA = {
  name: 'rule_from_examples',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      terms: { type: 'array', items: { type: 'string' } },
      match_type: { type: 'string', enum: MATCH_TYPES },
    },
    required: ['terms', 'match_type'],
    additionalProperties: false,
  },
}

// Só termos que casam com algum exemplo marcado ou com o histórico parecido.
export function parseExamples(content: string | null | undefined, descriptions: string[]): { terms: string[]; match_type: MatchType } | null {
  const parsed = parseJson<{ terms: string[]; match_type: string }>(content)
  const matchType = MATCH_TYPES.includes(parsed?.match_type as MatchType) ? (parsed!.match_type as MatchType) : 'contains'
  const terms = cleanTerms(parsed?.terms).filter((t) => descriptions.some((d) => ruleTextMatches(matchType, [t], d)))
  if (!terms.length) return null
  return { terms, match_type: matchType }
}

// ---------------------------------------------------------------------------
// Regra por linguagem natural ("tudo de posto vai pra combustível")
// ---------------------------------------------------------------------------
export function buildTextPrompt(text: string, categories: CategoryOption[], tagNames: string[]): string {
  return [
    'Transforme o pedido abaixo numa regra de categorização automática de transações (Brasil).',
    `Pedido: "${text.slice(0, 500)}"`,
    '',
    '- terms: termos (1 a 5, maiúsculas) que aparecem na descrição bancária — inclua variações',
    '  comuns do estabelecimento/segmento (ex: posto → SHELL, IPIRANGA, POSTO, BR MANIA).',
    ...TERMS_RULE.map((l) => `  ${l}`),
    '- match_type: "contains" (padrão), "starts_with" ou "equals".',
    '- tx_type: "income", "expense" ou "any".',
    '- min_amount / max_amount: 0 quando o pedido não fala de valor.',
    '- category: número da categoria da lista (0 se o pedido não indicar nenhuma).',
    '- tags: nomes de tags da lista que o pedido citar (nunca invente).',
    '',
    'Categorias:',
    ...categoryList(categories),
    '',
    `Tags existentes: ${tagNames.length ? tagNames.join(', ') : '(nenhuma)'}`,
  ].join('\n')
}

export const TEXT_SCHEMA = {
  name: 'rule_from_text',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      terms: { type: 'array', items: { type: 'string' } },
      match_type: { type: 'string', enum: MATCH_TYPES },
      tx_type: { type: 'string', enum: ['income', 'expense', 'any'] },
      min_amount: { type: 'number' },
      max_amount: { type: 'number' },
      category: { type: 'integer' },
      tags: { type: 'array', items: { type: 'string' } },
    },
    required: ['terms', 'match_type', 'tx_type', 'min_amount', 'max_amount', 'category', 'tags'],
    additionalProperties: false,
  },
}

export function parseTextRule(
  content: string | null | undefined,
  categories: CategoryOption[],
  tags: { id: string; name: string }[],
): RuleDraft | null {
  const p = parseJson<{ terms: string[]; match_type: string; tx_type: string; min_amount: number; max_amount: number; category: number; tags: string[] }>(content)
  if (!p) return null
  const terms = cleanTerms(p.terms)
  if (!terms.length) return null
  const txType = p.tx_type === 'income' || p.tx_type === 'expense' ? p.tx_type : null
  const min = Number(p.min_amount) > 0 ? Math.round(Number(p.min_amount) * 100) / 100 : null
  const max = Number(p.max_amount) > 0 ? Math.round(Number(p.max_amount) * 100) / 100 : null
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^#/, '').trim()
  const tagIds = (Array.isArray(p.tags) ? p.tags : [])
    .map((name) => tags.find((t) => norm(t.name) === norm(String(name)))?.id)
    .filter((id): id is string => !!id)
  const categoryId = pickCategory(categories, p.category, txType)
  if (!categoryId && tagIds.length === 0) return null
  return {
    match_type: MATCH_TYPES.includes(p.match_type as MatchType) ? (p.match_type as MatchType) : 'contains',
    terms,
    tx_type: txType,
    min_amount: min !== null && max !== null && min > max ? max : min,
    max_amount: min !== null && max !== null && min > max ? min : max,
    account_id: null,
    credit_card_id: null,
    category_id: categoryId,
    tag_ids: [...new Set(tagIds)],
    origin: 'ai',
  }
}
