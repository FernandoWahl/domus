import { logAIUsage, extractUsage } from './openrouter.ts'
import { normalize } from './ai-categorize.ts'
import { resolveOrCreateTags, type NewTagBudget, type Tag } from './ai-tags.ts'

// Mesmo padrão de ai-categorize.ts/ai-tags.ts, adaptado pro shape de item de
// estoque (nome/marca/notas) em vez de transação (descrição/valor/tipo).
// Usado tanto pelas functions de 1 item (suggest-estoque-item-category/tags,
// botão "IA" do ItemModal) quanto pelas de lote (categorize-pending-estoque-
// items/suggest-tags-pending-estoque-items, menu "IA" da listagem).

export { type NewTagBudget, type Tag, resolveOrCreateTags, normalize }

export interface EstoqueCategoryHint {
  name: string
  aiInstructions?: string | null
}

export interface EstoqueTagHint {
  name: string
  aiInstructions?: string | null
}

export interface EstoqueLocationHint {
  name: string
}

export interface EstoqueItemRow {
  rowNumber: number
  id: string
  name: string
  brand: string
  notes: string
}

// Trio escolhido em 14/09/2026 por preço + track record — ver ai-categorize.ts.
const OPENROUTER_MODELS = ['mistralai/mistral-small-24b-instruct-2501', 'mistralai/mistral-nemo', 'meta-llama/llama-3.1-8b-instruct']
const BATCH_SIZE = 40
const CONCURRENCY = 6

const itemLine = (r: EstoqueItemRow) => `${r.rowNumber}. ${r.name}${r.brand ? ` — marca ${r.brand}` : ''}${r.notes ? ` (${r.notes})` : ''}`

export async function suggestEstoqueCategoriesForBatch(
  batch: EstoqueItemRow[],
  categories: EstoqueCategoryHint[],
  apiKey: string,
  workspaceId: string,
  source: string,
): Promise<Map<number, string>> {
  const suggestions = new Map<number, string>()
  const categoryLines = categories.map((c) => (c.aiInstructions ? `- ${c.name} (dica: ${c.aiInstructions})` : `- ${c.name}`))
  const prompt = [
    'Você categoriza itens de estoque doméstico (despensa, produtos de limpeza, higiene etc). Para cada item',
    'numerado abaixo, escolha a categoria mais adequada usando o nome EXATAMENTE como aparece na lista de',
    'categorias disponíveis (ignore a "dica" na escolha do nome — ela só ajuda a decidir qual encaixa melhor).',
    'Se nenhuma categoria da lista fizer sentido pro item, use uma string vazia "". Nunca invente um nome de',
    'categoria que não esteja na lista.',
    '',
    'Categorias disponíveis:',
    ...categoryLines,
    '',
    'Itens:',
    ...batch.map(itemLine),
  ].join('\n')

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Estoque',
      },
      body: JSON.stringify({
        models: OPENROUTER_MODELS,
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
                    properties: { rowNumber: { type: 'integer' }, category: { type: 'string' } },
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

    if (!response.ok) {
      console.error(`Erro OpenRouter categorização estoque (${response.status}):`, await response.text())
      return suggestions
    }

    const data = await response.json()
    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { workspaceId, source, ...usage })
    }

    const content = data.choices?.[0]?.message?.content
    if (!content) return suggestions

    const parsed = JSON.parse(content) as { suggestions?: { rowNumber: number; category: string }[] }
    for (const s of parsed.suggestions ?? []) {
      if (s.category) suggestions.set(s.rowNumber, s.category)
    }
  } catch (err) {
    console.error('Erro ao chamar categorização de estoque por IA:', err)
  }

  return suggestions
}

export async function suggestEstoqueCategoriesForRows(
  rows: EstoqueItemRow[],
  categories: EstoqueCategoryHint[],
  apiKey: string | null,
  workspaceId: string,
  source: string,
): Promise<Map<number, string>> {
  if (!apiKey || rows.length === 0 || categories.length === 0) return new Map()

  const batches: EstoqueItemRow[][] = []
  for (let i = 0; i < rows.length; i += BATCH_SIZE) batches.push(rows.slice(i, i + BATCH_SIZE))

  const merged = new Map<number, string>()
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const group = batches.slice(i, i + CONCURRENCY)
    const results = await Promise.all(group.map((batch) => suggestEstoqueCategoriesForBatch(batch, categories, apiKey, workspaceId, source)))
    for (const result of results) for (const [rowNumber, category] of result) merged.set(rowNumber, category)
  }
  return merged
}

export async function suggestEstoqueLocationForBatch(
  batch: EstoqueItemRow[],
  locations: EstoqueLocationHint[],
  apiKey: string,
  workspaceId: string,
  source: string,
): Promise<Map<number, string>> {
  const suggestions = new Map<number, string>()
  const prompt = [
    'Você escolhe onde guardar itens de estoque doméstico (despensa, produtos de limpeza, higiene etc) dentro',
    'de casa. Para cada item numerado abaixo, escolha o local mais adequado usando o nome EXATAMENTE como',
    'aparece na lista de locais disponíveis. Se nenhum local da lista fizer sentido pro item, ou não houver',
    'informação suficiente pra decidir, use uma string vazia "". Nunca invente um nome de local que não esteja',
    'na lista.',
    '',
    'Locais disponíveis:',
    ...locations.map((l) => `- ${l.name}`),
    '',
    'Itens:',
    ...batch.map(itemLine),
  ].join('\n')

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Estoque',
      },
      body: JSON.stringify({
        models: OPENROUTER_MODELS,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'location_suggestions',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                suggestions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: { rowNumber: { type: 'integer' }, location: { type: 'string' } },
                    required: ['rowNumber', 'location'],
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
      console.error(`Erro OpenRouter localização estoque (${response.status}):`, await response.text())
      return suggestions
    }

    const data = await response.json()
    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { workspaceId, source, ...usage })
    }

    const content = data.choices?.[0]?.message?.content
    if (!content) return suggestions

    const parsed = JSON.parse(content) as { suggestions?: { rowNumber: number; location: string }[] }
    for (const s of parsed.suggestions ?? []) {
      if (s.location) suggestions.set(s.rowNumber, s.location)
    }
  } catch (err) {
    console.error('Erro ao chamar sugestão de localização de estoque por IA:', err)
  }

  return suggestions
}

export async function suggestEstoqueTagsForBatch(
  batch: EstoqueItemRow[],
  tags: EstoqueTagHint[],
  apiKey: string,
  workspaceId: string,
  source: string,
): Promise<Map<number, string[]>> {
  const suggestions = new Map<number, string[]>()
  const tagLines = tags.map((t) => (t.aiInstructions ? `- ${t.name} (dica: ${t.aiInstructions})` : `- ${t.name}`))
  const prompt = [
    'Você marca itens de estoque doméstico (despensa, produtos de limpeza, higiene etc) com tags. Para cada',
    'item numerado abaixo, escolha 0, 1 ou mais tags da lista abaixo que façam sentido, usando o nome',
    'EXATAMENTE como aparece na lista (ignore a "dica" na escolha do nome — ela só ajuda a decidir se encaixa).',
    'Se nenhuma tag da lista fizer sentido mas o item sugerir um tema claro e útil, pode propor um nome de',
    'tag NOVO, curto (1 a 3 palavras, em português) — só quando fizer sentido de verdade, não force. Nunca',
    'proponha um nome novo que seja só uma variação/sinônimo de uma tag que já existe na lista.',
    '',
    tags.length > 0 ? 'Tags disponíveis:' : 'Nenhuma tag cadastrada ainda neste workspace.',
    ...tagLines,
    '',
    'Itens:',
    ...batch.map(itemLine),
  ].join('\n')

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Estoque',
      },
      body: JSON.stringify({
        models: OPENROUTER_MODELS,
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
                    properties: { rowNumber: { type: 'integer' }, tags: { type: 'array', items: { type: 'string' } } },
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
      console.error(`Erro OpenRouter tags estoque (${response.status}):`, await response.text())
      return suggestions
    }

    const data = await response.json()
    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { workspaceId, source, ...usage })
    }

    const content = data.choices?.[0]?.message?.content
    if (!content) return suggestions

    const parsed = JSON.parse(content) as { suggestions?: { rowNumber: number; tags: string[] }[] }
    for (const s of parsed.suggestions ?? []) {
      if (s.tags?.length) suggestions.set(s.rowNumber, s.tags)
    }
  } catch (err) {
    console.error('Erro ao chamar sugestão de tags de estoque por IA:', err)
  }

  return suggestions
}

export async function suggestEstoqueTagsForRows(
  rows: EstoqueItemRow[],
  tags: EstoqueTagHint[],
  apiKey: string | null,
  workspaceId: string,
  source: string,
): Promise<Map<number, string[]>> {
  if (!apiKey || rows.length === 0) return new Map()

  const batches: EstoqueItemRow[][] = []
  for (let i = 0; i < rows.length; i += BATCH_SIZE) batches.push(rows.slice(i, i + BATCH_SIZE))

  const merged = new Map<number, string[]>()
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const group = batches.slice(i, i + CONCURRENCY)
    const results = await Promise.all(group.map((batch) => suggestEstoqueTagsForBatch(batch, tags, apiKey, workspaceId, source)))
    for (const result of results) for (const [rowNumber, tagNames] of result) merged.set(rowNumber, tagNames)
  }
  return merged
}
