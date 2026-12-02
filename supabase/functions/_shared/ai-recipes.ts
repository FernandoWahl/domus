import { aiChat, aiMessageContent, type WorkspaceAi } from './ai-client.ts'
import {
  DIFFICULTY_LABELS,
  INGREDIENT_UNIT_HINT,
  MEAL_TYPE_LABELS,
  normalizeDifficulty,
  normalizeMealType,
  normalizeProtein,
  normalizeRecipeInput,
  type NormalizeResult,
  PROTEIN_LABELS,
  type RecipeInput,
} from './recipes.ts'

// IA nas receitas (docs/14-receitas.md, Fase 2). Três usos, cada um em UMA
// chamada e sempre opcional:
//   - catalogar: preenche proteína, tipo, ingredientes principais e tags que
//     faltam (nunca sobrescreve o que veio);
//   - ler texto colado (Gemini, ChatGPT, site) → receita estruturada;
//   - gerar ideias a partir de um pedido. v1 sem Estoque: não consulta
//     estoque_* em nenhum dos três.
// Sem IA configurada ou com erro: catalogar devolve {}, ler/gerar devolvem
// { ok: false } com o motivo. Não há leitura "sem IA" do texto colado.
//
// Ler e gerar usam a tarefa 'chat' (o modelo de conversa do espaço — no
// 9Router, o mesmo do Cato; OpenRouter de reserva): receita longa em JSON
// estourava o tempo nos modelos leves de 'short_text'.

const AI_TASK = 'chat' as const
// Uma tentativa pode usar até 110s; as duas juntas (9Router → OpenRouter),
// 135s — abaixo do limite de ~150s da Edge Function.
const LONG_TIMEOUT_MS = 110_000
const LONG_BUDGET_MS = 135_000

// Alguns modelos (via 9Router) ignoram o json_schema e devolvem o JSON em
// bloco de código ou com texto em volta: pega do primeiro "{" ao último "}".
export function jsonFromContent(content: string | null | undefined): string | null {
  if (!content) return null
  const unfenced = content.trim().replace(/^```(?:json)?\s*/i, '')
  const t = unfenced.endsWith('```') ? unfenced.slice(0, -3).trimEnd() : unfenced
  const a = t.indexOf('{')
  const b = t.lastIndexOf('}')
  return a >= 0 && b > a ? t.slice(a, b + 1) : null
}

const PROTEINS = Object.keys(PROTEIN_LABELS)
const MEAL_TYPES = Object.keys(MEAL_TYPE_LABELS)
const DIFFICULTIES = Object.keys(DIFFICULTY_LABELS)
const MAX_TEXT = 15_000

const nullable = (type: string) => ({ type: [type, 'null'] })

const ingredientSchema = {
  type: 'object',
  properties: { qty: nullable('string'), unit: nullable('string'), name: { type: 'string' }, note: nullable('string') },
  required: ['qty', 'unit', 'name', 'note'],
  additionalProperties: false,
}

const recipeSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    description: nullable('string'),
    servings: nullable('integer'),
    total_minutes: nullable('integer'),
    difficulty: { type: ['string', 'null'], enum: [...DIFFICULTIES, null] },
    protein: { type: ['string', 'null'], enum: [...PROTEINS, null] },
    meal_type: { type: ['string', 'null'], enum: [...MEAL_TYPES, null] },
    cuisine: nullable('string'),
    main_ingredients: { type: 'array', items: { type: 'string' } },
    tags: { type: 'array', items: { type: 'string' } },
    equipment: { type: 'array', items: { type: 'string' } },
    ingredients: { type: 'array', items: ingredientSchema },
    steps: { type: 'array', items: { type: 'string' } },
    notes: nullable('string'),
  },
  required: ['title', 'description', 'servings', 'total_minutes', 'difficulty', 'protein', 'meal_type', 'cuisine',
    'main_ingredients', 'tags', 'equipment', 'ingredients', 'steps', 'notes'],
  additionalProperties: false,
}

const VOCABULARY = [
  `protein: um de ${PROTEINS.join(', ')} (a proteína principal; sem carne/peixe/ovo como base → vegetariano; sem nada de origem animal → vegano).`,
  `meal_type: um de ${MEAL_TYPES.join(', ')}.`,
  `difficulty: um de ${DIFFICULTIES.join(', ')}.`,
  'main_ingredients: de 1 a 5 ingredientes que definem o prato, em minúsculas, sem quantidade (ex.: "frango", "abobrinha").',
  'tags: até 5 rótulos curtos úteis pra busca (ex.: "Rápida", "Air fryer", "Uma panela", "Sem lactose", "Italiana").',
].join('\n')

// ---------------------------------------------------------------------------
// Catalogar
// ---------------------------------------------------------------------------
export interface RecipeCatalog {
  protein?: string
  meal_type?: string
  difficulty?: string
  cuisine?: string
  main_ingredients?: string[]
  tags?: string[]
}

export function buildCatalogPrompt(r: Pick<RecipeInput, 'title' | 'description' | 'ingredients' | 'steps'>): string {
  return [
    'Você cataloga receitas de uma família brasileira para facilitar a busca depois.',
    'Use SOMENTE os valores permitidos abaixo. Se não der pra saber, use null (ou lista vazia).',
    VOCABULARY,
    'cuisine: culinária em 1 ou 2 palavras (ex.: "Brasileira", "Chinesa") ou null.',
    '',
    `Título: ${r.title}`,
    r.description ? `Descrição: ${r.description.slice(0, 500)}` : '',
    `Ingredientes: ${r.ingredients.map((i) => i.name).join('; ').slice(0, 1500)}`,
    r.steps.length ? `Preparo (resumo): ${r.steps.map((s) => s.instruction).join(' ').slice(0, 1200)}` : '',
  ].filter(Boolean).join('\n')
}

export function parseCatalog(content: string | null | undefined): RecipeCatalog {
  if (!content) return {}
  try {
    // deno-lint-ignore no-explicit-any
    const p = JSON.parse(jsonFromContent(content) ?? content) as any
    const out: RecipeCatalog = {}
    const protein = normalizeProtein(p.protein)
    if (protein) out.protein = protein
    const meal = normalizeMealType(p.meal_type)
    if (meal) out.meal_type = meal
    const difficulty = normalizeDifficulty(p.difficulty)
    if (difficulty) out.difficulty = difficulty
    if (typeof p.cuisine === 'string' && p.cuisine.trim()) out.cuisine = p.cuisine.trim().slice(0, 60)
    const list = (v: unknown, lower: boolean) =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => (lower ? x.trim().toLowerCase() : x.trim()).slice(0, 60)).slice(0, 5) : []
    const main = list(p.main_ingredients, true)
    if (main.length) out.main_ingredients = main
    const tags = list(p.tags, false)
    if (tags.length) out.tags = tags
    return out
  } catch (err) {
    console.error('[recipes] catalogação: JSON inválido da IA:', err instanceof Error ? err.message : err)
    return {}
  }
}

// Preenche só o que falta; tags só se a receita não tiver nenhuma.
export function applyCatalog(r: RecipeInput, c: RecipeCatalog): RecipeInput {
  return {
    ...r,
    protein: r.protein ?? c.protein ?? null,
    meal_type: r.meal_type ?? c.meal_type ?? null,
    difficulty: r.difficulty ?? c.difficulty ?? null,
    cuisine: r.cuisine ?? c.cuisine ?? null,
    main_ingredients: r.main_ingredients.length ? r.main_ingredients : c.main_ingredients ?? [],
    tags: r.tags.length ? r.tags : c.tags ?? [],
  }
}

const catalogSchema = {
  type: 'object',
  properties: {
    protein: recipeSchema.properties.protein,
    meal_type: recipeSchema.properties.meal_type,
    difficulty: recipeSchema.properties.difficulty,
    cuisine: nullable('string'),
    main_ingredients: { type: 'array', items: { type: 'string' } },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['protein', 'meal_type', 'difficulty', 'cuisine', 'main_ingredients', 'tags'],
  additionalProperties: false,
}

export async function catalogRecipe(r: RecipeInput, ai: WorkspaceAi | null): Promise<RecipeCatalog> {
  if (!ai?.configured('classification')) return {}
  try {
    const result = await aiChat(ai, 'classification', {
      messages: [{ role: 'user', content: buildCatalogPrompt(r) }],
      temperature: 0.1,
      response_format: { type: 'json_schema', json_schema: { name: 'recipe_catalog', strict: true, schema: catalogSchema } },
    }, { source: 'recipe-catalog', title: 'Domus Receitas - catalogação', timeoutMs: 30_000 })
    if (!result.ok) {
      console.error(`[recipes] catalogação falhou (${result.status}):`, result.error)
      return {}
    }
    return parseCatalog(aiMessageContent(result.data))
  } catch (err) {
    console.error('[recipes] erro na catalogação:', err instanceof Error ? err.message : err)
    return {}
  }
}

// ---------------------------------------------------------------------------
// Ler texto colado
// ---------------------------------------------------------------------------
export function buildParsePrompt(text: string): string {
  return [
    'Transforme o texto abaixo (uma receita copiada de outra IA ou de um site) em JSON estruturado.',
    'Regras: não invente ingredientes, quantidades nem passos que não estejam no texto; mantenha o português do texto.',
    `Em cada ingrediente separe qty (número em texto, ex.: "1,5" ou "1/2"; faixa como "6 a 8"; "a gosto" quando o texto disser; null se não tiver), unit (a medida inteira como está no texto, sem cortar o complemento: ${INGREDIENT_UNIT_HINT}; null se não tiver), name (só o ingrediente, sem medida) e note (ex.: "em cubos"; null).`,
    'steps: um passo por item, sem numeração, com o texto completo do passo.',
    'Se a receita tiver partes (ex.: marinada, cozimento, montagem): no ingrediente ponha o nome da parte em note (ex.: "Marinada" ou "Marinada · em cubos"); no PRIMEIRO passo de cada parte ou subtítulo, comece com o nome seguido de dois-pontos (ex.: "Selagem: Aqueça a panela…").',
    'servings: número de porções (ou de unidades que a receita rende). total_minutes: tempo total em minutos, se o texto disser.',
    'notes: o que não cabe nos outros campos — temperatura do forno, tempo de marinada, ponto, dicas, variações (uma por linha); null se não houver.',
    'Se o texto não for uma receita, devolva title vazio e listas vazias.',
    VOCABULARY,
    '',
    'TEXTO:',
    '"""',
    text.slice(0, MAX_TEXT),
    '"""',
  ].join('\n')
}

export function parseRecipeResponse(content: string | null | undefined): NormalizeResult | null {
  if (!content) return null
  try {
    return normalizeRecipeInput(JSON.parse(jsonFromContent(content) ?? content))
  } catch (err) {
    console.error('[recipes] leitura: JSON inválido da IA:', err instanceof Error ? err.message : err)
    return null
  }
}

export async function parseRecipeText(text: string, ai: WorkspaceAi | null): Promise<{ ok: true; result: NormalizeResult } | { ok: false; error: string }> {
  if (!text?.trim()) return { ok: false, error: 'Cole o texto da receita.' }
  if (!ai?.configured(AI_TASK)) return { ok: false, error: 'IA não configurada neste espaço (Configurações › IA).' }
  try {
    const result = await aiChat(ai, AI_TASK, {
      messages: [{ role: 'user', content: buildParsePrompt(text) }],
      temperature: 0,
      response_format: { type: 'json_schema', json_schema: { name: 'recipe', strict: true, schema: recipeSchema } },
    }, { source: 'recipe-parse', title: 'Domus Receitas - texto colado', timeoutMs: LONG_TIMEOUT_MS, budgetMs: LONG_BUDGET_MS })
    if (!result.ok) {
      return { ok: false, error: result.status === 504 ? 'A IA demorou demais pra responder. Tente de novo.' : `A IA não respondeu (${result.status}).` }
    }
    const parsed = parseRecipeResponse(aiMessageContent(result.data))
    if (!parsed) return { ok: false, error: 'A IA devolveu algo que não deu pra ler.' }
    return { ok: true, result: parsed }
  } catch (err) {
    console.error('[recipes] erro lendo texto colado:', err instanceof Error ? err.message : err)
    return { ok: false, error: 'Erro ao ler o texto com a IA.' }
  }
}

// ---------------------------------------------------------------------------
// Gerar ideias
// ---------------------------------------------------------------------------
export interface IdeaConstraints {
  max_minutes?: number | null
  servings?: number | null
  equipment?: string[]
  diet?: string[]
}

export function buildIdeasPrompt(request: string, c: IdeaConstraints = {}, count = 3): string {
  return [
    `Sugira ${count} receitas caseiras diferentes entre si para uma família brasileira, em português do Brasil.`,
    'Cada receita precisa estar completa: ingredientes com quantidade e modo de preparo em passos curtos.',
    'Prefira ingredientes fáceis de achar no mercado. Não invente marca nem preço.',
    c.max_minutes ? `Tempo total de no máximo ${c.max_minutes} minutos.` : '',
    c.servings ? `Para ${c.servings} ${c.servings === 1 ? 'porção' : 'porções'}.` : '',
    c.equipment?.length ? `Equipamento disponível/preferido: ${c.equipment.join(', ')}.` : '',
    c.diet?.length ? `Restrições: ${c.diet.join(', ')}.` : '',
    VOCABULARY,
    '',
    `PEDIDO: ${request.slice(0, 1000)}`,
  ].filter(Boolean).join('\n')
}

const ideasSchema = {
  type: 'object',
  properties: { recipes: { type: 'array', items: recipeSchema } },
  required: ['recipes'],
  additionalProperties: false,
}

export function parseIdeasResponse(content: string | null | undefined, count = 3): RecipeInput[] {
  if (!content) return []
  try {
    // deno-lint-ignore no-explicit-any
    const p = JSON.parse(jsonFromContent(content) ?? content) as any
    if (!Array.isArray(p?.recipes)) return []
    return p.recipes
      .map((r: unknown) => normalizeRecipeInput(r))
      .filter((n: NormalizeResult) => n.errors.length === 0)
      .map((n: NormalizeResult) => n.recipe)
      .slice(0, count)
  } catch (err) {
    console.error('[recipes] ideias: JSON inválido da IA:', err instanceof Error ? err.message : err)
    return []
  }
}

export async function generateRecipeIdeas(request: string, c: IdeaConstraints, ai: WorkspaceAi | null, count = 3): Promise<{ ok: true; ideas: RecipeInput[] } | { ok: false; error: string }> {
  if (!request?.trim()) return { ok: false, error: 'Diga o que você quer cozinhar.' }
  if (!ai?.configured(AI_TASK)) return { ok: false, error: 'IA não configurada neste espaço (Configurações › IA).' }
  try {
    const result = await aiChat(ai, AI_TASK, {
      messages: [{ role: 'user', content: buildIdeasPrompt(request, c, count) }],
      temperature: 0.7,
      response_format: { type: 'json_schema', json_schema: { name: 'recipe_ideas', strict: true, schema: ideasSchema } },
    }, { source: 'recipe-ideas', title: 'Domus Receitas - ideias', timeoutMs: LONG_TIMEOUT_MS, budgetMs: LONG_BUDGET_MS })
    if (!result.ok) {
      return { ok: false, error: result.status === 504 ? 'A IA demorou demais pra responder. Tente de novo.' : `A IA não respondeu (${result.status}).` }
    }
    const ideas = parseIdeasResponse(aiMessageContent(result.data), count)
    if (!ideas.length) return { ok: false, error: 'A IA não trouxe nenhuma receita completa. Tente reformular o pedido.' }
    return { ok: true, ideas }
  } catch (err) {
    console.error('[recipes] erro gerando ideias:', err instanceof Error ? err.message : err)
    return { ok: false, error: 'Erro ao gerar ideias com a IA.' }
  }
}
