import { logAIUsage, extractUsage } from './openrouter.ts'
import { normalize } from './ai-categorize.ts'

// Mesmo padrão de ai-categorize.ts, adaptado pra multi-label: uma transação
// pode ganhar 0, 1 ou mais tags (categoria é sempre 0 ou 1).

const AI_TAG_MODELS = ['nex-agi/nex-n2.5-mini:free', 'deepseek/deepseek-v4-flash-0731']
const AI_TAG_BATCH_SIZE = 40
const AI_TAG_CONCURRENCY = 6

interface Tag {
  id: string
  name: string
}

// Resolve os nomes sugeridos contra a lista real de tags do workspace —
// nunca cria tag nova, descarta silenciosamente qualquer nome que não bata.
export function resolveTags(names: string[], tags: Tag[]): Tag[] {
  const resolved: Tag[] = []
  const seen = new Set<string>()
  for (const name of names) {
    const match = tags.find((t) => normalize(t.name) === normalize(name))
    if (match && !seen.has(match.id)) {
      resolved.push(match)
      seen.add(match.id)
    }
  }
  return resolved
}

// Sugere tags pra linhas sem nenhuma tag. Best-effort: qualquer falha (sem
// API key, rate limit, JSON malformado, nome sugerido que não existe) só
// resulta em "sem sugestão" — nunca derruba o caller nem inventa tag fora
// da lista real.
async function suggestTagsForBatch(
  batch: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  tagNames: string[],
  apiKey: string,
  workspaceId: string,
  source: string,
): Promise<Map<number, string[]>> {
  const suggestions = new Map<number, string[]>()
  const prompt = [
    'Você marca transações financeiras pessoais com tags. Para cada transação numerada abaixo, escolha',
    '0, 1 ou mais tags da lista abaixo que façam sentido, usando o nome EXATAMENTE como aparece na lista.',
    'Se nenhuma tag da lista fizer sentido pra transação, use um array vazio. Nunca invente um nome de',
    'tag que não esteja na lista.',
    '',
    `Tags disponíveis: ${tagNames.join(', ')}`,
    '',
    'Transações:',
    ...batch.map((r) => `${r.rowNumber}. [${r.type === 'income' ? 'receita' : 'despesa'}] ${r.description}${r.notes ? ` (${r.notes})` : ''} — R$ ${r.amount.toFixed(2)}`),
  ].join('\n')

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Tags',
      },
      body: JSON.stringify({
        models: AI_TAG_MODELS,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'tag_suggestions',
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
                      tags: { type: 'array', items: { type: 'string' } },
                    },
                    required: ['rowNumber', 'tags'],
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

    if (!response.ok) {
      console.error(`Erro OpenRouter tags (${response.status}):`, await response.text())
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
    if (!content) return suggestions

    const parsed = JSON.parse(content) as { suggestions?: { rowNumber: number; tags: string[] }[] }
    for (const s of parsed.suggestions ?? []) {
      if (s.tags?.length) suggestions.set(s.rowNumber, s.tags)
    }
  } catch (err) {
    console.error('Erro ao chamar sugestão de tags por IA:', err)
  }

  return suggestions
}

export async function suggestTagsForRows(
  rows: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  tagNames: string[],
  apiKey: string | null,
  workspaceId: string,
  source: string,
): Promise<Map<number, string[]>> {
  if (!apiKey || rows.length === 0 || tagNames.length === 0) return new Map()

  const batches: typeof rows[number][][] = []
  for (let i = 0; i < rows.length; i += AI_TAG_BATCH_SIZE) {
    batches.push(rows.slice(i, i + AI_TAG_BATCH_SIZE))
  }

  const merged = new Map<number, string[]>()
  for (let i = 0; i < batches.length; i += AI_TAG_CONCURRENCY) {
    const group = batches.slice(i, i + AI_TAG_CONCURRENCY)
    const results = await Promise.all(group.map((batch) => suggestTagsForBatch(batch, tagNames, apiKey, workspaceId, source)))
    for (const result of results) {
      for (const [rowNumber, tags] of result) merged.set(rowNumber, tags)
    }
  }
  return merged
}
