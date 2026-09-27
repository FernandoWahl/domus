import { aiChat, type WorkspaceAi } from './ai-client.ts'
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
  aiInstructions?: string | null
}

// Marca como vai no prompt dos itens: nome + dica (estoque_brands.ai_instructions)
// quando houver — ajuda a IA a categorizar/etiquetar itens da marca.
export function brandLabel(name: string | null | undefined, aiInstructions?: string | null): string {
  if (!name) return ''
  const hint = aiInstructions?.trim()
  return hint ? `${name} (${hint})` : name
}

// Chave de comparação de nome de marca: sem caixa, espaço extra nem acento
// ("ype" digitado no Cato bate com "Ypê" cadastrada).
const brandKey = (value: string) => normalize(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// As telas (web e app) mandam só o NOME da marca pras sugestões de 1 item —
// aqui resolve a dica cadastrada (match por nome normalizado, no workspace).
// Best-effort: qualquer falha devolve só o nome, sem travar a sugestão.
// deno-lint-ignore no-explicit-any
export async function resolveBrandLabel(supabase: any, workspaceId: string, brandName: string): Promise<string> {
  const name = brandName.trim()
  if (!name) return ''
  try {
    const { data, error } = await supabase
      .from('estoque_brands')
      .select('name, ai_instructions')
      .eq('workspace_id', workspaceId)
    if (error) {
      console.error('Erro ao buscar dica da marca:', error.message)
      return name
    }
    const key = brandKey(name)
    const match = (data ?? []).find((b: { name: string }) => brandKey(b.name) === key)
    return match ? brandLabel(match.name, match.ai_instructions) : name
  } catch (err) {
    console.error('Erro ao buscar dica da marca:', err)
    return name
  }
}

export interface EstoqueItemRow {
  rowNumber: number
  id: string
  name: string
  brand: string
  notes: string
}

// Modelos: tarefa 'classification' do _shared/ai-client.ts.
const BATCH_SIZE = 40
const CONCURRENCY = 6

const itemLine = (r: EstoqueItemRow) => `${r.rowNumber}. ${r.name}${r.brand ? ` — marca ${r.brand}` : ''}${r.notes ? ` (${r.notes})` : ''}`

export async function suggestEstoqueCategoriesForBatch(
  batch: EstoqueItemRow[],
  categories: EstoqueCategoryHint[],
  ai: WorkspaceAi,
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
    const aiResult = await aiChat(ai, 'classification', {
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
    }, { source: source, title: 'Domus Estoque' })
    const response = { ok: aiResult.ok, status: aiResult.ok ? 200 : aiResult.status, text: async () => (aiResult.ok ? '' : aiResult.error) }

    if (!response.ok) {
      console.error(`Erro OpenRouter categorização estoque (${response.status}):`, await response.text())
      return suggestions
    }

    const data = (aiResult.ok ? aiResult.data : null)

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
  ai: WorkspaceAi | null,
  workspaceId: string,
  source: string,
): Promise<Map<number, string>> {
  if (!ai?.configured('classification') || rows.length === 0 || categories.length === 0) return new Map()

  const batches: EstoqueItemRow[][] = []
  for (let i = 0; i < rows.length; i += BATCH_SIZE) batches.push(rows.slice(i, i + BATCH_SIZE))

  const merged = new Map<number, string>()
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const group = batches.slice(i, i + CONCURRENCY)
    const results = await Promise.all(group.map((batch) => suggestEstoqueCategoriesForBatch(batch, categories, ai, workspaceId, source)))
    for (const result of results) for (const [rowNumber, category] of result) merged.set(rowNumber, category)
  }
  return merged
}

export async function suggestEstoqueLocationForBatch(
  batch: EstoqueItemRow[],
  locations: EstoqueLocationHint[],
  ai: WorkspaceAi,
  workspaceId: string,
  source: string,
): Promise<Map<number, string>> {
  const suggestions = new Map<number, string>()
  const prompt = [
    'Você escolhe onde guardar itens de estoque doméstico (despensa, produtos de limpeza, higiene etc) dentro',
    'de casa. Para cada item numerado abaixo, escolha o local mais adequado usando o nome EXATAMENTE como',
    'aparece na lista de locais disponíveis (ignore a "dica" no nome — ela só ajuda a decidir). Se nenhum local da lista fizer sentido pro item, ou não houver',
    'informação suficiente pra decidir, use uma string vazia "". Nunca invente um nome de local que não esteja',
    'na lista.',
    '',
    'Locais disponíveis:',
    ...locations.map((l) => (l.aiInstructions ? `- ${l.name} (dica: ${l.aiInstructions})` : `- ${l.name}`)),
    '',
    'Itens:',
    ...batch.map(itemLine),
  ].join('\n')

  try {
    const aiResult = await aiChat(ai, 'classification', {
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
    }, { source: source, title: 'Domus Estoque' })
    const response = { ok: aiResult.ok, status: aiResult.ok ? 200 : aiResult.status, text: async () => (aiResult.ok ? '' : aiResult.error) }

    if (!response.ok) {
      console.error(`Erro OpenRouter localização estoque (${response.status}):`, await response.text())
      return suggestions
    }

    const data = (aiResult.ok ? aiResult.data : null)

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
  ai: WorkspaceAi,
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
    const aiResult = await aiChat(ai, 'classification', {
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
    }, { source: source, title: 'Domus Estoque' })
    const response = { ok: aiResult.ok, status: aiResult.ok ? 200 : aiResult.status, text: async () => (aiResult.ok ? '' : aiResult.error) }

    if (!response.ok) {
      console.error(`Erro OpenRouter tags estoque (${response.status}):`, await response.text())
      return suggestions
    }

    const data = (aiResult.ok ? aiResult.data : null)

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
  ai: WorkspaceAi | null,
  workspaceId: string,
  source: string,
): Promise<Map<number, string[]>> {
  if (!ai?.configured('classification') || rows.length === 0) return new Map()

  const batches: EstoqueItemRow[][] = []
  for (let i = 0; i < rows.length; i += BATCH_SIZE) batches.push(rows.slice(i, i + BATCH_SIZE))

  const merged = new Map<number, string[]>()
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const group = batches.slice(i, i + CONCURRENCY)
    const results = await Promise.all(group.map((batch) => suggestEstoqueTagsForBatch(batch, tags, ai, workspaceId, source)))
    for (const result of results) for (const [rowNumber, tagNames] of result) merged.set(rowNumber, tagNames)
  }
  return merged
}
