import { logAIUsage, extractUsage } from './openrouter.ts'
import { normalize } from './ai-categorize.ts'

// Mesmo padrão de ai-categorize.ts, adaptado pra multi-label: uma transação
// pode ganhar 0, 1 ou mais tags (categoria é sempre 0 ou 1).

// nex-agi/nex-n2.5-mini:free tirado (14/09/2026): confirmado em produção
// devolvendo response 200 com content vazio — ver ai-categorize.ts pro
// detalhe completo (mesmo modelo usado ali, mesmo bug).
const AI_TAG_MODELS = ['deepseek/deepseek-v4-flash-0731']
const AI_TAG_BATCH_SIZE = 40
const AI_TAG_CONCURRENCY = 6

export interface Tag {
  id: string
  name: string
}

// Hint pro prompt — nome + instruções opcionais cadastradas na tag
// (Management > Tags), mesmo espírito de CategoryHint em ai-categorize.ts.
export interface TagHint {
  name: string
  aiInstructions?: string | null
}

// Resolve os nomes sugeridos contra a lista real de tags do workspace —
// nunca cria tag nova, descarta silenciosamente qualquer nome que não bata.
// Usar só em contexto que não deva criar tag (resolveOrCreateTags é o
// caminho normal pros fluxos de sugestão por IA, ver abaixo).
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

// Mesma sanitização de Tags.vue (Management > Tags) — lowercase, só
// [a-z0-9-], sem hífen duplo/nas pontas — pra tag criada pela IA seguir a
// mesma convenção de nome de uma tag criada manualmente.
function sanitizeTagName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

// Orçamento de quantas tags novas a IA pode criar numa mesma execução (ex:
// 1 rodada de "Sugerir tags pendentes" processando centenas de linhas) —
// sem isso, um modelo "criativo" poderia gerar uma tag nova por transação.
// Compartilhado entre chamadas (mesma referência de objeto) pelo caller.
export interface NewTagBudget {
  remaining: number
}

// Resolve os nomes sugeridos contra a lista real de tags do workspace — o
// que não bate com nenhuma tag existente e sobrar orçamento (budget), cria
// como tag nova (sanitizada) e usa daí em diante. `existingTags` é mutado
// (tag nova é adicionada nele) pra chamadas seguintes no mesmo run reusarem
// em vez de tentar criar de novo.
export async function resolveOrCreateTags(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  workspaceId: string,
  names: string[],
  existingTags: Tag[],
  budget?: NewTagBudget,
): Promise<Tag[]> {
  const resolved: Tag[] = []
  const seen = new Set<string>()

  for (const rawName of names) {
    const match = existingTags.find((t) => normalize(t.name) === normalize(rawName))
    if (match) {
      if (!seen.has(match.id)) {
        resolved.push(match)
        seen.add(match.id)
      }
      continue
    }

    if (budget && budget.remaining <= 0) continue

    const sanitized = sanitizeTagName(rawName)
    if (!sanitized) continue

    try {
      const { data, error } = await supabase
        .from('tags')
        .insert({ workspace_id: workspaceId, name: sanitized, color: '#64748b' })
        .select('id, name')
        .single()
      // Corrida (2 linhas sugerindo a mesma tag nova em chamadas próximas) ou
      // nome já existente com outra grafia — best-effort, só ignora e segue.
      if (error || !data) continue

      const created: Tag = { id: data.id, name: data.name }
      existingTags.push(created)
      resolved.push(created)
      seen.add(created.id)
      if (budget) budget.remaining -= 1
    } catch (err) {
      console.error('Erro ao criar tag via IA:', err)
    }
  }

  return resolved
}

// Sugere tags pra linhas sem nenhuma tag. Best-effort: qualquer falha (sem
// API key, rate limit, JSON malformado) só resulta em "sem sugestão" —
// nunca derruba o caller. Diferente de categoria: aqui a IA PODE propor um
// nome de tag fora da lista (a criação de fato é feita por quem chama, via
// resolveOrCreateTags — essa function só sugere o texto).
async function suggestTagsForBatch(
  batch: { rowNumber: number; description: string; amount: number; type: 'income' | 'expense'; notes: string }[],
  tags: TagHint[],
  apiKey: string,
  workspaceId: string,
  source: string,
): Promise<Map<number, string[]>> {
  const suggestions = new Map<number, string[]>()
  const tagLines = tags.map((t) => (t.aiInstructions ? `- ${t.name} (dica: ${t.aiInstructions})` : `- ${t.name}`))
  const prompt = [
    'Você marca transações financeiras pessoais com tags. Para cada transação numerada abaixo, escolha',
    '0, 1 ou mais tags da lista abaixo que façam sentido, usando o nome EXATAMENTE como aparece na lista',
    '(ignore a "dica" na escolha do nome — ela só ajuda a decidir se a tag encaixa).',
    'Se nenhuma tag da lista fizer sentido mas o contexto sugerir um tema claro e útil (ex: um evento,',
    'viagem ou projeto específico mencionado na descrição), pode propor um nome de tag NOVO, curto',
    '(1 a 3 palavras, em português) — só quando fizer sentido de verdade, não force. Nunca proponha',
    'um nome novo que seja só uma variação/sinônimo de uma tag que já existe na lista.',
    '',
    tags.length > 0 ? 'Tags disponíveis:' : 'Nenhuma tag cadastrada ainda neste workspace.',
    ...tagLines,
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
  tags: TagHint[],
  apiKey: string | null,
  workspaceId: string,
  source: string,
): Promise<Map<number, string[]>> {
  if (!apiKey || rows.length === 0) return new Map()

  const batches: typeof rows[number][][] = []
  for (let i = 0; i < rows.length; i += AI_TAG_BATCH_SIZE) {
    batches.push(rows.slice(i, i + AI_TAG_BATCH_SIZE))
  }

  const merged = new Map<number, string[]>()
  for (let i = 0; i < batches.length; i += AI_TAG_CONCURRENCY) {
    const group = batches.slice(i, i + AI_TAG_CONCURRENCY)
    const results = await Promise.all(group.map((batch) => suggestTagsForBatch(batch, tags, apiKey, workspaceId, source)))
    for (const result of results) {
      for (const [rowNumber, tagNames] of result) merged.set(rowNumber, tagNames)
    }
  }
  return merged
}
