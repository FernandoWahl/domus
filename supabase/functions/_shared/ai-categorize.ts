import { logAIUsage, extractUsage } from './openrouter.ts'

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
}

export const normalize = (s: unknown) => (s ?? '').toString().trim().toLowerCase()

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

// Free primeiro, fallback pago só se o free falhar (rate-limit do pool
// compartilhado, provider fora do ar etc) — mesmo modelo de fallback nativo
// da OpenRouter (campo "models", tentado em ordem até um responder).
// nex-agi/nex-n2.5-mini:free tirado da lista (14/09/2026): confirmado em
// produção devolvendo response 200 com content vazio (finish_reason: stop,
// só 4 tokens de reasoning corrompido) — como não é erro HTTP, o fallback
// automático de "models" da OpenRouter nunca disparava pro deepseek, então
// a categorização inteira falhava silenciosamente (0 sugestões) enquanto
// a function ficava rodando até estourar timeout/WORKER_RESOURCE_LIMIT.
const OPENROUTER_CATEGORIZE_MODELS = ['deepseek/deepseek-v4-flash-0731']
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
  apiKey: string,
  workspaceId: string,
  source: string,
): Promise<Map<number, string>> {
  const suggestions = new Map<number, string>()
  const categoryLines = categories.map((c) => (c.aiInstructions ? `- ${c.name} (dica: ${c.aiInstructions})` : `- ${c.name}`))
  const prompt = [
    'Você categoriza transações financeiras pessoais. Para cada transação numerada abaixo, escolha a',
    'categoria mais adequada usando o nome EXATAMENTE como aparece na lista de categorias disponíveis',
    '(ignore a "dica" na escolha do nome — ela só ajuda a decidir qual categoria encaixa melhor).',
    'Se nenhuma categoria da lista fizer sentido pra transação, use uma string vazia "". Nunca invente',
    'um nome de categoria que não esteja na lista.',
    '',
    'Categorias disponíveis:',
    ...categoryLines,
    '',
    'Transações:',
    ...batch.map((r) => `${r.rowNumber}. [${r.type === 'income' ? 'receita' : 'despesa'}] ${r.description}${r.notes ? ` (${r.notes})` : ''} — R$ ${r.amount.toFixed(2)}`),
  ].join('\n')

  // fetch sem timeout travava a Edge Function inteira (e a isolate levava
  // shutdown forçado da plataforma, sem erro nenhum pra tratar) se a
  // OpenRouter demorasse demais/nunca respondesse pra um lote. AbortController
  // garante que o lote falha rápido (cai no catch, vira "sem sugestão" pro
  // lote, best-effort) em vez de travar a importação inteira.
  const AI_CATEGORIZE_BATCH_TIMEOUT_MS = 30_000
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), AI_CATEGORIZE_BATCH_TIMEOUT_MS)

  try {
    console.log(`[ai-categorize] lote de ${batch.length} linhas — chamando OpenRouter (timeout ${AI_CATEGORIZE_BATCH_TIMEOUT_MS}ms)`)
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Import',
      },
      body: JSON.stringify({
        models: OPENROUTER_CATEGORIZE_MODELS,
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
        usage: { include: true },
      }),
    })

    console.log(`[ai-categorize] OpenRouter respondeu — status ${response.status}`)
    if (!response.ok) {
      console.error(`Erro OpenRouter categorização (${response.status}):`, await response.text())
      return suggestions
    }

    const data = await response.json()

    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
        workspaceId,
        source,
        ...usage,
      })
    }

    const content = data.choices?.[0]?.message?.content
    console.log(`[ai-categorize] modelo que respondeu: ${data.model ?? '?'} — finish_reason: ${data.choices?.[0]?.finish_reason ?? '?'} — content presente: ${!!content} (${content?.length ?? 0} chars)`)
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
  } catch (err) {
    if (controller.signal.aborted) {
      console.error(`[ai-categorize] lote de ${batch.length} linhas ABORTADO por timeout (${AI_CATEGORIZE_BATCH_TIMEOUT_MS}ms) — seguindo sem sugestão pra esse lote`)
    } else {
      console.error('Erro ao chamar categorização por IA:', err)
    }
  } finally {
    clearTimeout(timeoutId)
  }
  console.log(`[ai-categorize] lote de ${batch.length} linhas terminou — ${suggestions.size} sugestões`)

  return suggestions
}

export async function suggestCategoriesForRows(
  rows: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  categories: CategoryHint[],
  apiKey: string | null,
  workspaceId: string,
  source: string,
  onProgress?: (processed: number, total: number) => void | Promise<void>,
): Promise<Map<number, string>> {
  if (!apiKey || rows.length === 0 || categories.length === 0) return new Map()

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
    const results = await Promise.all(group.map((batch) => suggestCategoriesForBatch(batch, categories, apiKey, workspaceId, source)))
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
