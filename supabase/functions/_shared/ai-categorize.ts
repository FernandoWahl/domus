import { aiChat, aiMessageContent, type WorkspaceAi } from './ai-client.ts'

// Extraído de import-transactions/index.ts pra ser reusado também por
// categorize-pending-transactions — mesmo prompt/schema/batching, sem
// mudança de comportamento pro import.

export interface Category {
  id: string
  name: string
  type: 'income' | 'expense' | 'both'
}

// Hint pro prompt de categorização — nome + instruções opcionais cadastradas
// na categoria (Management > Categorias), dão contexto extra além do nome
// puro (ex: "Uber, 99, combustível" numa categoria "Transporte").
export interface CategoryHint {
  name: string
  aiInstructions?: string | null
  // Tipo pro prompt: receita/despesa, ou transferência pras categorias de
  // sistema de transferência (system_key transfer_*). Opcional pra manter
  // compatíveis os chamadores de estoque, que não têm tipo financeiro.
  type?: 'income' | 'expense' | 'both' | string | null
  systemKey?: string | null
}

export function categoryTypeLabel(hint: Pick<CategoryHint, 'type' | 'systemKey'>): string | null {
  if (hint.systemKey?.startsWith('transfer_')) return 'transferência'
  if (hint.type === 'income') return 'receita'
  if (hint.type === 'expense') return 'despesa'
  if (hint.type === 'both') return 'receita ou despesa'
  return null
}

// Linhas de categories_resolved → dicas pro prompt. Deduplica por nome+tipo
// ("Transferência" de receita e de despesa ficam separadas; várias "Outros"
// do mesmo tipo viram uma), mantendo a primeira instrução não vazia.
export function buildCategoryHints(
  rows: { name: string; type?: string | null; ai_instructions?: string | null; system_key?: string | null }[],
): CategoryHint[] {
  const byKey = new Map<string, CategoryHint>()
  for (const r of rows) {
    const key = `${normalize(r.name)}|${r.type ?? ''}`
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, { name: r.name, aiInstructions: r.ai_instructions, type: r.type, systemKey: r.system_key })
    } else if (!existing.aiInstructions && r.ai_instructions) {
      existing.aiInstructions = r.ai_instructions
    }
  }
  return Array.from(byKey.values())
}

export const normalize = (s: unknown) => (s ?? '').toString().trim().toLowerCase()

// Exemplo few-shot: como o próprio workspace categorizou um estabelecimento
// (RPC get_category_examples, migration 20260927030000).
export interface CategoryExample {
  key: string
  description: string
  category: string
  type: 'income' | 'expense'
  n: number
}

// Espelho de public.normalize_merchant_key (SQL) — mudou lá, muda aqui.
export function normalizeMerchantKey(text: unknown): string {
  const cleaned = (text ?? '').toString().toLowerCase()
    .replace(/\S+/g, (token) => (/\d/.test(token) ? ' ' : token))
    .replace(/[^a-zà-öø-ÿ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(pg|pag|ifd|mp|pp|dl|ec|pix) /, '')
  return cleaned.split(' ').slice(0, 3).join(' ')
}

const EXAMPLES_PER_BATCH = 25
const MIN_TOKEN_LENGTH = 4

// Best-effort: sem exemplos o prompt fica igual ao de antes, então erro aqui
// só loga e segue.
// deno-lint-ignore no-explicit-any
export async function loadCategoryExamples(supabase: any, workspaceId: string): Promise<CategoryExample[]> {
  try {
    const { data, error } = await supabase.rpc('get_category_examples', { p_workspace_id: workspaceId })
    if (error) {
      console.error('[ai-categorize] get_category_examples falhou:', error.message)
      return []
    }
    return ((data ?? []) as { merchant_key: string; sample_description: string; category_name: string; type: string; n: number }[])
      .filter((r) => r.merchant_key && r.category_name && (r.type === 'income' || r.type === 'expense'))
      .map((r) => ({
        key: r.merchant_key,
        description: r.sample_description,
        category: r.category_name,
        type: r.type as 'income' | 'expense',
        n: Number(r.n) || 0,
      }))
  } catch (err) {
    console.error('[ai-categorize] get_category_examples exceção:', err instanceof Error ? err.message : err)
    return []
  }
}

const tokensOf = (key: string) => key.split(' ').filter((t) => t.length >= MIN_TOKEN_LENGTH)

// Escolhe os exemplos mais úteis pro lote: (1) mesmo estabelecimento,
// (2) alguma palavra em comum, (3) completa com os mais frequentes de
// categorias ainda não representadas. Só entra exemplo cuja categoria existe
// (e é compatível com o tipo) na lista de categorias do prompt.
export function pickExamplesForBatch(
  batch: { description: string; type: 'income' | 'expense' }[],
  examples: CategoryExample[],
  hints: CategoryHint[],
  max = EXAMPLES_PER_BATCH,
): CategoryExample[] {
  if (max <= 0 || batch.length === 0 || examples.length === 0) return []

  const valid = examples.filter((ex) =>
    hints.some((h) => normalize(h.name) === normalize(ex.category) && (h.type === ex.type || h.type === 'both')),
  )
  if (valid.length === 0) return []

  const picked: CategoryExample[] = []
  const pickedKeys = new Set<string>()
  const add = (ex: CategoryExample) => {
    const id = `${ex.key}|${ex.type}`
    if (picked.length >= max || pickedKeys.has(id)) return
    pickedKeys.add(id)
    picked.push(ex)
  }

  const batchKeys = new Set(batch.map((r) => `${normalizeMerchantKey(r.description)}|${r.type}`))
  for (const ex of valid) if (batchKeys.has(`${ex.key}|${ex.type}`)) add(ex)

  const batchTokens = new Set(batch.flatMap((r) => tokensOf(normalizeMerchantKey(r.description))))
  for (const ex of valid) if (tokensOf(ex.key).some((t) => batchTokens.has(t))) add(ex)

  const coveredCategories = new Set(picked.map((ex) => normalize(ex.category)))
  for (const ex of valid) {
    if (coveredCategories.has(normalize(ex.category))) continue
    coveredCategories.add(normalize(ex.category))
    add(ex)
  }

  return picked
}

export function buildCategorizePrompt(
  batch: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  categories: CategoryHint[],
  examples: CategoryExample[] = [],
): string {
  const categoryLines = categories.map((c) => {
    const typeLabel = categoryTypeLabel(c)
    return `- ${c.name}${typeLabel ? ` [${typeLabel}]` : ''}${c.aiInstructions ? ` (dica: ${c.aiInstructions})` : ''}`
  })
  const exampleLines = examples.length === 0 ? [] : [
    'Exemplos de como este espaço categoriza (siga o padrão quando a descrição for parecida):',
    ...examples.map((ex) => `- [${ex.type === 'income' ? 'receita' : 'despesa'}] ${ex.description} → ${ex.category}`),
    '',
  ]
  return [
    'Você categoriza transações financeiras pessoais. Para cada transação numerada abaixo, escolha a',
    'categoria mais adequada usando o nome EXATAMENTE como aparece na lista de categorias disponíveis',
    '(ignore a "dica" na escolha do nome — ela só ajuda a decidir qual categoria encaixa melhor).',
    'Se nenhuma categoria da lista fizer sentido pra transação, use uma string vazia "". Nunca invente',
    'um nome de categoria que não esteja na lista.',
    'Respeite o tipo entre colchetes: transação [receita] só recebe categoria [receita], [despesa] só',
    '[despesa]. Categoria [transferência] só pra dinheiro movido entre contas ou enviado/recebido de',
    'pessoas sem ser compra, salário ou venda — nunca pra uma compra identificável.',
    '',
    'Categorias disponíveis:',
    ...categoryLines,
    '',
    ...exampleLines,
    'Transações:',
    ...batch.map((r) => `${r.rowNumber}. [${r.type === 'income' ? 'receita' : 'despesa'}] ${r.description}${r.notes ? ` (${r.notes})` : ''} — R$ ${r.amount.toFixed(2)}`),
  ].join('\n')
}

export function resolveCategory(
  name: string,
  rowType: 'income' | 'expense',
  categories: Category[],
): { category: Category | null; error: string | null } {
  if (!name) return { category: null, error: null }
  // Categorias não são únicas por nome — "Ajuste de Saldo" existe como
  // income E expense, por exemplo. Por isso não basta achar o 1º nome
  // batendo: entre as candidatas com esse nome, precisa achar uma
  // compatível com o tipo da linha antes de reportar erro.
  const candidates = categories.filter((c) => normalize(c.name) === normalize(name))
  if (candidates.length === 0) return { category: null, error: `Categoria "${name}" não encontrada.` }
  const compatible = candidates.find((c) => c.type === 'both' || c.type === rowType)
  if (!compatible) return { category: null, error: `Categoria "${name}" não é do tipo ${rowType === 'income' ? 'Receita' : 'Despesa'}.` }
  return { category: compatible, error: null }
}

// Modelos: tarefa 'classification' do _shared/ai-client.ts (Padrão do Domus
// ou o escolhido pelo workspace no 9Router).
const AI_CATEGORIZE_BATCH_SIZE = 40
// Reduzido de 6 pra 3: modelo padrão (nex-agi/nex-n2.5-mini:free) é free-tier
// da OpenRouter — 6 chamadas concorrentes pro mesmo modelo grátis causavam
// timeout em massa e respostas 200 com content vazio (rate limit/sobrecarga
// do provedor gratuito, não bug no código). Ver logs [ai-categorize] com
// finish_reason/content vazio pra confirmar se persistir.
const AI_CATEGORIZE_CONCURRENCY = 3

// Sugere categoria pra linhas sem categoria resolvida. Best-effort: qualquer
// falha (sem API key, rate limit, JSON malformado, nome sugerido que não
// existe) só resulta em "sem sugestão" — nunca derruba o caller nem inventa
// categoria fora da lista real.
export async function suggestCategoriesForBatch(
  batch: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  categories: CategoryHint[],
  ai: WorkspaceAi,
  source: string,
  examples: CategoryExample[] = [],
): Promise<Map<number, string>> {
  const suggestions = new Map<number, string>()
  const batchExamples = pickExamplesForBatch(batch, examples, categories)
  const prompt = buildCategorizePrompt(batch, categories, batchExamples)

  // Timeout por lote (dentro do aiChat): lote lento vira "sem sugestão" em vez
  // de travar a importação inteira.
  const AI_CATEGORIZE_BATCH_TIMEOUT_MS = 30_000
  console.log(`[ai-categorize] lote de ${batch.length} linhas, ${batchExamples.length} exemplos — chamando IA (timeout ${AI_CATEGORIZE_BATCH_TIMEOUT_MS}ms)`)
  const result = await aiChat(ai, 'classification', {
    messages: [{ role: 'user', content: prompt }],
    temperature: 0,
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'category_suggestions',
        strict: true,
        schema: {
          type: 'object',
          properties: {
            suggestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  rowNumber: { type: 'integer' },
                  category: { type: 'string' },
                },
                required: ['rowNumber', 'category'],
                additionalProperties: false,
              },
            },
          },
          required: ['suggestions'],
          additionalProperties: false,
        },
      },
    },
  }, { source, title: 'Domus Import', timeoutMs: AI_CATEGORIZE_BATCH_TIMEOUT_MS })

  if (!result.ok) {
    console.error(`[ai-categorize] falhou (${result.status}):`, result.error)
    return suggestions
  }

  const data = result.data
  const content = aiMessageContent(data)
  console.log(`[ai-categorize] ${result.provider}/${result.model ?? '?'} — finish_reason: ${data.choices?.[0]?.finish_reason ?? '?'} — content presente: ${!!content} (${content?.length ?? 0} chars)`)
  if (!content) {
    console.error(`[ai-categorize] content vazio — resposta completa:`, JSON.stringify(data).slice(0, 2000))
    return suggestions
  }

  let parsed: { suggestions?: { rowNumber: number; category: string }[] }
  try {
    parsed = JSON.parse(content)
  } catch (parseErr) {
    console.error(`[ai-categorize] JSON.parse do content falhou:`, parseErr instanceof Error ? parseErr.message : parseErr, '— content bruto:', content.slice(0, 2000))
    return suggestions
  }
  for (const s of parsed.suggestions ?? []) {
    if (s.category) suggestions.set(s.rowNumber, s.category)
  }
  console.log(`[ai-categorize] parsed.suggestions.length: ${parsed.suggestions?.length ?? 0} — matched: ${suggestions.size}`)
  console.log(`[ai-categorize] lote de ${batch.length} linhas terminou — ${suggestions.size} sugestões`)

  return suggestions
}

export async function suggestCategoriesForRows(
  rows: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  categories: CategoryHint[],
  ai: WorkspaceAi | null,
  source: string,
  onProgress?: (processed: number, total: number) => void | Promise<void>,
  examples: CategoryExample[] = [],
): Promise<Map<number, string>> {
  if (!ai?.configured('classification') || rows.length === 0 || categories.length === 0) return new Map()

  const batches: typeof rows[number][][] = []
  for (let i = 0; i < rows.length; i += AI_CATEGORIZE_BATCH_SIZE) {
    batches.push(rows.slice(i, i + AI_CATEGORIZE_BATCH_SIZE))
  }

  console.log(`[ai-categorize] ${rows.length} linhas — ${batches.length} lotes de até ${AI_CATEGORIZE_BATCH_SIZE}, concorrência ${AI_CATEGORIZE_CONCURRENCY}`)
  const merged = new Map<number, string>()
  let processed = 0
  for (let i = 0; i < batches.length; i += AI_CATEGORIZE_CONCURRENCY) {
    const group = batches.slice(i, i + AI_CATEGORIZE_CONCURRENCY)
    console.log(`[ai-categorize] iniciando grupo de ${group.length} lotes em paralelo (${i}-${i + group.length} de ${batches.length})`)
    const results = await Promise.all(group.map((batch) => suggestCategoriesForBatch(batch, categories, ai, source, examples)))
    console.log(`[ai-categorize] grupo terminou`)
    for (const result of results) {
      for (const [rowNumber, category] of result) merged.set(rowNumber, category)
    }
    processed += group.reduce((sum, batch) => sum + batch.length, 0)
    await onProgress?.(Math.min(processed, rows.length), rows.length)
  }
  console.log(`[ai-categorize] terminou tudo — ${merged.size} sugestões de ${rows.length} linhas`)
  return merged
}
