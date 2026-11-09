// Receitas (Casa › Cozinha) — regras sem IA, compartilhadas por Cato, MCP,
// Telegram e a function recipe-ai. Banco: migration 20261108224456_recipes
// (RPCs upsert_recipe_complete, search_recipes, get_recipe,
// log_recipe_cooked, add_recipe_to_shopping). v1 sem Estoque: nada aqui lê
// ou grava estoque_*. Plano: docs/14-receitas.md.
//
// ESPELHO: este arquivo existe igual em supabase/functions/_shared/recipes.ts
// (edge functions, Deno) e src/utils/recipes.ts (app web) — não há bundle
// compartilhado. Mudou um, copie pro outro; tests/unit/recipesMirror.test.ts
// falha se divergirem.

export const RECIPES_APP_URL = 'https://domus.fwahl.me/kitchen/recipes'
export const recipeUrl = (id: string) => `${RECIPES_APP_URL}/${id}`

export const PROTEIN_LABELS: Record<string, string> = {
  frango: 'Frango',
  carne: 'Carne',
  porco: 'Porco',
  peixe: 'Peixe',
  frutos_do_mar: 'Frutos do mar',
  ovos: 'Ovos',
  vegetariano: 'Vegetariano',
  vegano: 'Vegano',
  outro: 'Outro',
}

export const MEAL_TYPE_LABELS: Record<string, string> = {
  cafe_da_manha: 'Café da manhã',
  prato_principal: 'Prato principal',
  acompanhamento: 'Acompanhamento',
  lanche: 'Lanche',
  sobremesa: 'Sobremesa',
  bebida: 'Bebida',
  molho: 'Molho',
}

export const DIFFICULTY_LABELS: Record<string, string> = { facil: 'Fácil', media: 'Média', dificil: 'Difícil' }

const PROTEIN_ALIASES: Record<string, string> = {
  galinha: 'frango', aves: 'frango', ave: 'frango', peru: 'frango',
  boi: 'carne', bovina: 'carne', carne_bovina: 'carne', carne_de_boi: 'carne', carnes: 'carne',
  suino: 'porco', suina: 'porco', carne_suina: 'porco', carne_de_porco: 'porco', linguica: 'porco', bacon: 'porco',
  peixes: 'peixe', salmao: 'peixe', tilapia: 'peixe', atum: 'peixe', bacalhau: 'peixe',
  frutos_do_mar: 'frutos_do_mar', fruto_do_mar: 'frutos_do_mar', mariscos: 'frutos_do_mar', camarao: 'frutos_do_mar',
  ovo: 'ovos',
  vegetariana: 'vegetariano', veg: 'vegetariano',
  vegana: 'vegano',
}

const MEAL_TYPE_ALIASES: Record<string, string> = {
  cafe: 'cafe_da_manha', cafe_da_manha: 'cafe_da_manha', desjejum: 'cafe_da_manha',
  principal: 'prato_principal', almoco: 'prato_principal', jantar: 'prato_principal', janta: 'prato_principal',
  acompanhamentos: 'acompanhamento', guarnicao: 'acompanhamento', salada: 'acompanhamento',
  lanches: 'lanche', petisco: 'lanche', aperitivo: 'lanche',
  sobremesas: 'sobremesa', doce: 'sobremesa', doces: 'sobremesa',
  bebidas: 'bebida', drink: 'bebida', suco: 'bebida',
  molhos: 'molho',
}

const DIFFICULTY_ALIASES: Record<string, string> = { medio: 'media', facilimo: 'facil', simples: 'facil', dificl: 'dificil' }

// "Frutos do Mar" → "frutos_do_mar" (sem acento, minúsculas).
export function enumKey(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function normalizeEnum(value: unknown, labels: Record<string, string>, aliases: Record<string, string>): string | null {
  const key = enumKey(value)
  if (!key) return null
  if (labels[key]) return key
  if (aliases[key]) return aliases[key]
  // "Prato Principal" e "prato-principal" já caem acima; aceita também o rótulo.
  const byLabel = Object.entries(labels).find(([, label]) => enumKey(label) === key)
  return byLabel ? byLabel[0] : null
}

export const normalizeProtein = (v: unknown) => normalizeEnum(v, PROTEIN_LABELS, PROTEIN_ALIASES)
export const normalizeMealType = (v: unknown) => normalizeEnum(v, MEAL_TYPE_LABELS, MEAL_TYPE_ALIASES)
export const normalizeDifficulty = (v: unknown) => normalizeEnum(v, DIFFICULTY_LABELS, DIFFICULTY_ALIASES)

// ---------------------------------------------------------------------------
// Quantidade e unidade
// ---------------------------------------------------------------------------
const UNICODE_FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 }

// "1,5" "1.5" "1/2" "½" "1 1/2" "1½" → número; outra coisa → null.
export function parseQuantity(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? round3(value) : null
  if (typeof value !== 'string') return null
  const s = value.trim()
  if (!s) return null
  let m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/)
  if (m) return round3(Number(m[1]) + UNICODE_FRACTIONS[m[2]])
  if (UNICODE_FRACTIONS[s] !== undefined) return round3(UNICODE_FRACTIONS[s])
  m = s.match(/^(\d+)\s+(?:e\s+)?(\d+)\/(\d+)$/)
  if (m && Number(m[3]) > 0) return round3(Number(m[1]) + Number(m[2]) / Number(m[3]))
  m = s.match(/^(\d+)\/(\d+)$/)
  if (m && Number(m[2]) > 0) return round3(Number(m[1]) / Number(m[2]))
  m = s.match(/^\d+([.,]\d+)?$/)
  if (m) {
    const n = Number(s.replace(',', '.'))
    return n > 0 ? round3(n) : null
  }
  return null
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

// Alias (sem acento, minúsculas) → unidade gravada. Ordem: mais longo primeiro.
const UNIT_ALIASES: [string, string][] = ([
  ['colheres de sobremesa', 'col. sobremesa'], ['colher de sobremesa', 'col. sobremesa'],
  ['colheres (sobremesa)', 'col. sobremesa'], ['colher (sobremesa)', 'col. sobremesa'],
  ['colheres (sopa)', 'col. sopa'], ['colher (sopa)', 'col. sopa'], ['colheres (cha)', 'col. chá'], ['colher (cha)', 'col. chá'],
  ['colheres de sopa', 'col. sopa'], ['colher de sopa', 'col. sopa'], ['colheres sopa', 'col. sopa'], ['colher sopa', 'col. sopa'],
  ['col. de sopa', 'col. sopa'], ['col. sopa', 'col. sopa'], ['col sopa', 'col. sopa'],
  ['colheres de cha', 'col. chá'], ['colher de cha', 'col. chá'], ['colheres cha', 'col. chá'], ['colher cha', 'col. chá'],
  ['col. de cha', 'col. chá'], ['col. cha', 'col. chá'], ['col cha', 'col. chá'],
  ['colheres', 'colher'], ['colher', 'colher'],
  ['xicaras', 'xícara'], ['xicara', 'xícara'], ['xic.', 'xícara'], ['xic', 'xícara'],
  ['copos', 'copo'], ['copo', 'copo'],
  ['quilos', 'kg'], ['quilo', 'kg'], ['kg', 'kg'],
  ['gramas', 'g'], ['grama', 'g'], ['gr', 'g'], ['g', 'g'],
  ['mg', 'mg'],
  ['litros', 'L'], ['litro', 'L'], ['ml', 'ml'], ['l', 'L'],
  ['dentes', 'dente'], ['dente', 'dente'],
  ['pitadas', 'pitada'], ['pitada', 'pitada'],
  ['latas', 'lata'], ['lata', 'lata'],
  ['caixinhas', 'caixa'], ['caixinha', 'caixa'], ['caixas', 'caixa'], ['caixa', 'caixa'],
  ['pacotes', 'pacote'], ['pacote', 'pacote'], ['pct', 'pacote'],
  ['macos', 'maço'], ['maco', 'maço'],
  ['fatias', 'fatia'], ['fatia', 'fatia'],
  ['unidades', 'un'], ['unidade', 'un'], ['un.', 'un'], ['un', 'un'],
  ['ramos', 'ramo'], ['ramo', 'ramo'],
  ['folhas', 'folha'], ['folha', 'folha'],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length)

const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

export function normalizeUnit(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  const key = stripAccents(raw.toLowerCase())
  const hit = UNIT_ALIASES.find(([alias]) => alias === key)
  return (hit ? hit[1] : raw).slice(0, 20)
}

export interface RecipeIngredient {
  qty: number | null
  unit: string | null
  name: string
  note: string | null
}

const QTY_RE = /^(\d+\s*[½¼¾⅓⅔⅛]|[½¼¾⅓⅔⅛]|\d+\s+(?:e\s+)?\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)\s*/
// "6 a 8 dentes", "150 ml a 200 ml", "1-2 colheres": faixa não vira número.
const RANGE_RE = /^(a|ou|-|–|até)\s*\d/i

// "600 g de peito de frango (em cubos)" → {qty 600, unit g, name "peito de frango", note "em cubos"}.
export function parseIngredientLine(line: string): RecipeIngredient | null {
  let rest = line.replace(/\s+/g, ' ').trim().replace(/^[-•*–·]\s*/, '').replace(/^\d+[.)]\s+(?=\D)/, '').trim()
  if (!rest) return null

  let note: string | null = null
  const paren = rest.match(/^(.*?)\s*\(([^)]*)\)\s*$/)
  if (paren && paren[1].trim()) {
    rest = paren[1].trim()
    note = paren[2].trim() || null
  }

  let qty: number | null = null
  let unit: string | null = null
  const q = rest.match(QTY_RE)
  if (q) {
    const parsed = parseQuantity(q[1])
    const after = rest.slice(q[0].length)
    const afterUnit = after.replace(/^[a-zà-ú.]{1,6}\s+/i, '')
    if (parsed !== null && !RANGE_RE.test(after) && !RANGE_RE.test(afterUnit)) {
      qty = parsed
      rest = after
      const lower = stripAccents(rest.toLowerCase())
      const hit = UNIT_ALIASES.find(([alias]) => lower.startsWith(alias) && (lower.length === alias.length || /[\s.,]/.test(lower[alias.length])))
      if (hit) {
        unit = hit[1]
        rest = rest.slice(hit[0].length).replace(/^[.,]?\s*/, '')
      }
      rest = rest.replace(/^(de|do|da|dos|das)\s+/i, '')
    }
  }
  const name = rest.trim().slice(0, 160)
  if (!name) return null
  return { qty, unit, name, note: note ? note.slice(0, 200) : null }
}

// ---------------------------------------------------------------------------
// Receita normalizada
// ---------------------------------------------------------------------------
export interface RecipeStep {
  instruction: string
  minutes: number | null
}

export interface RecipeInput {
  title: string
  description: string | null
  servings: number | null
  total_minutes: number | null
  difficulty: string | null
  protein: string | null
  meal_type: string | null
  cuisine: string | null
  main_ingredients: string[]
  tags: string[]
  equipment: string[]
  rating: number | null
  notes: string | null
  source_url: string | null
  ingredients: RecipeIngredient[]
  steps: RecipeStep[]
}

export interface NormalizeResult {
  recipe: RecipeInput
  errors: string[]
  warnings: string[]
}

const cleanText = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const s = v.replace(/[ \t]+/g, ' ').trim()
  return s ? s.slice(0, max) : null
}

function cleanList(v: unknown, max: number, lower: boolean): string[] {
  const items = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of items) {
    if (typeof raw !== 'string') continue
    let s = raw.replace(/\s+/g, ' ').trim().slice(0, 60)
    if (lower) s = s.toLowerCase()
    const key = stripAccents(s.toLowerCase())
    if (!s || seen.has(key)) continue
    seen.add(key)
    out.push(s)
    if (out.length >= max) break
  }
  return out
}

function intInRange(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+([.,]\d+)?\s*$/.test(v) ? Number(v.replace(',', '.')) : NaN
  if (!Number.isFinite(n)) return null
  const r = Math.round(n)
  return r >= min && r <= max ? r : null
}

// 35, "35", "35 min", "1h10", "1 h 10 min", "2 horas" → minutos.
export function parseMinutes(v: unknown): number | null {
  if (typeof v === 'number') return intInRange(v, 1, 2880)
  if (typeof v !== 'string') return null
  const s = stripAccents(v.toLowerCase()).trim()
  if (!s) return null
  const h = s.match(/(\d+)\s*h(?:oras?|rs?)?\s*(?:e\s*)?(\d+)?\s*(?:min(?:utos?)?)?/)
  if (h) return intInRange(Number(h[1]) * 60 + (h[2] ? Number(h[2]) : 0), 1, 2880)
  const m = s.match(/^(\d+)\s*(?:min(?:utos?)?)?$/)
  return m ? intInRange(Number(m[1]), 1, 2880) : null
}

function normalizeIngredients(v: unknown): RecipeIngredient[] {
  if (!Array.isArray(v)) return []
  const out: RecipeIngredient[] = []
  for (const raw of v) {
    if (typeof raw === 'string') {
      const parsed = parseIngredientLine(raw)
      if (parsed) out.push(parsed)
    } else if (raw && typeof raw === 'object') {
      const o = raw as Record<string, unknown>
      const name = cleanText(o.name, 160)
      if (!name) continue
      const qty = parseQuantity(o.qty ?? o.quantity)
      const unit = normalizeUnit(o.unit)
      const note = cleanText(o.note, 200)
      // Modelo mandou a linha inteira em "name" ("2 xícaras de arroz").
      if (qty === null && !unit) {
        const parsed = parseIngredientLine(name)
        if (parsed) {
          out.push({ ...parsed, note: note ?? parsed.note })
          continue
        }
      }
      out.push({ qty, unit, name, note })
    }
    if (out.length >= 80) break
  }
  return out
}

function normalizeSteps(v: unknown): RecipeStep[] {
  if (!Array.isArray(v)) return []
  const out: RecipeStep[] = []
  for (const raw of v) {
    let text: string | null = null
    let minutes: number | null = null
    if (typeof raw === 'string') text = raw
    else if (raw && typeof raw === 'object') {
      const o = raw as Record<string, unknown>
      text = typeof o.instruction === 'string' ? o.instruction : typeof o.text === 'string' ? o.text : null
      minutes = intInRange(o.minutes, 1, 1440)
    }
    const clean = cleanText(text?.replace(/^\s*(?:passo\s*)?\d+\s*[.)º:-]\s*/i, ''), 2000)
    if (!clean) continue
    out.push({ instruction: clean, minutes })
    if (out.length >= 60) break
  }
  return out
}

// Aceita o que veio do modelo, do MCP ou da tela e devolve a receita limpa.
// Enum/nota/porções fora do padrão viram null com aviso (não bloqueiam).
export function normalizeRecipeInput(raw: unknown): NormalizeResult {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const errors: string[] = []
  const warnings: string[] = []

  const title = cleanText(o.title, 140)?.replace(/\s+/g, ' ') ?? ''
  if (!title) errors.push('Diga o título da receita.')

  const protein = normalizeProtein(o.protein)
  if (o.protein && !protein) warnings.push(`Proteína "${o.protein}" não reconhecida — ficou em branco.`)
  const meal_type = normalizeMealType(o.meal_type)
  if (o.meal_type && !meal_type) warnings.push(`Tipo de prato "${o.meal_type}" não reconhecido — ficou em branco.`)
  const difficulty = normalizeDifficulty(o.difficulty)

  const rating = o.rating == null || o.rating === '' ? null : intInRange(o.rating, 1, 5)
  if (o.rating != null && o.rating !== '' && rating === null) warnings.push('Nota precisa ser de 1 a 5 — ficou sem nota.')

  const ingredients = normalizeIngredients(o.ingredients)
  const steps = normalizeSteps(o.steps)
  if (!ingredients.length && !steps.length) errors.push('Mande os ingredientes ou o modo de preparo.')

  const sourceUrl = cleanText(o.source_url, 2000)

  return {
    recipe: {
      title,
      description: cleanText(o.description, 2000),
      servings: intInRange(o.servings, 1, 100),
      total_minutes: parseMinutes(o.total_minutes),
      difficulty,
      protein,
      meal_type,
      cuisine: cleanText(o.cuisine, 60),
      main_ingredients: cleanList(o.main_ingredients, 12, true),
      tags: cleanList(o.tags, 20, false),
      equipment: cleanList(o.equipment, 10, false),
      rating,
      notes: cleanText(o.notes, 4000),
      source_url: sourceUrl && /^https?:\/\//i.test(sourceUrl) ? sourceUrl : null,
      ingredients,
      steps,
    },
    errors,
    warnings,
  }
}

export const needsCatalog = (r: RecipeInput) => !r.protein || !r.meal_type || r.main_ingredients.length === 0

// ---------------------------------------------------------------------------
// Modelo pra pedir a receita a outra IA (Gemini, ChatGPT…) e colar no Domus
// (Colar texto). Quem lê o texto colado é sempre a IA (recipe-ai).
// ---------------------------------------------------------------------------
export const RECIPE_TEMPLATE = `Título: (nome da receita)
Descrição: (uma ou duas frases)
Rendimento: (número de porções)
Tempo total: (em minutos, ex.: 50 min)
Dificuldade: (fácil, média ou difícil)
Proteína: (frango, carne, porco, peixe, frutos do mar, ovos, vegetariano, vegano ou outro)
Tipo: (café da manhã, prato principal, acompanhamento, lanche, sobremesa, bebida ou molho)
Culinária: (ex.: Brasileira)
Ingredientes principais: (de 1 a 5, separados por vírgula)
Equipamentos: (separados por vírgula)
Tags: (até 5, separadas por vírgula)

Ingredientes:
(nome da parte, só se a receita tiver partes):
- (quantidade) (unidade) de (ingrediente) (observação entre parênteses)

Modo de preparo:
(nome da parte, só se a receita tiver partes):
1. (um passo por linha)

Dicas:
- (opcional: dicas, variações, ponto, temperatura do forno)`

export function buildRecipeTemplatePrompt(request?: string | null): string {
  const what = request?.trim() ? request.trim() : '[descreva a receita que você quer]'
  return [
    `Escreva a receita de: ${what}`,
    '',
    'Responda SOMENTE no formato abaixo, em português do Brasil, em texto simples: sem tabela, sem negrito, sem emoji e sem texto antes ou depois.',
    'Troque cada parte entre parênteses pelo valor e mantenha os rótulos exatamente como estão (Título:, Rendimento:, Ingredientes:, Modo de preparo:…).',
    'Um ingrediente por linha, começando com "- ", e um passo por linha, numerado.',
    'Se a receita tiver partes (ex.: marinada e cozimento), use uma linha com o nome da parte terminando em dois-pontos dentro de Ingredientes e de Modo de preparo. Sem partes, não use essas linhas.',
    'Em Dificuldade, Proteína e Tipo escolha UMA das opções listadas.',
    '',
    RECIPE_TEMPLATE,
  ].join('\n')
}

// ---------------------------------------------------------------------------
// Apresentação
// ---------------------------------------------------------------------------
const UNIT_PLURALS: Record<string, string> = {
  'xícara': 'xícaras', colher: 'colheres', dente: 'dentes', pitada: 'pitadas', lata: 'latas', caixa: 'caixas', pacote: 'pacotes',
  'maço': 'maços', fatia: 'fatias', copo: 'copos', ramo: 'ramos', folha: 'folhas',
}

// "2 dente" → "2 dentes" (a unidade é gravada no singular; parseIngredientLine lê os dois).
export const unitLabel = (unit: string | null | undefined, qty: number | null | undefined): string =>
  !unit ? '' : qty != null && qty >= 2 ? UNIT_PLURALS[unit] ?? unit : unit

export function formatIngredient(i: Pick<RecipeIngredient, 'qty' | 'unit' | 'name'>): string {
  const qty = i.qty == null ? '' : Number(i.qty).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  return [qty, unitLabel(i.unit, i.qty), i.name].filter(Boolean).join(' ')
}

export function recipeMeta(r: { protein?: string | null; meal_type?: string | null; total_minutes?: number | null; servings?: number | null; rating?: number | null }): string {
  return [
    r.rating ? `${r.rating} de 5` : null,
    r.protein ? PROTEIN_LABELS[r.protein] ?? r.protein : null,
    r.meal_type ? MEAL_TYPE_LABELS[r.meal_type] ?? r.meal_type : null,
    r.total_minutes ? `${r.total_minutes} min` : null,
    r.servings ? `${r.servings} ${r.servings === 1 ? 'porção' : 'porções'}` : null,
  ].filter(Boolean).join(' · ')
}

// Card do Cato (propose_*): mesmo formato de render_card.
export function buildRecipeCard(r: RecipeInput) {
  const shown = r.ingredients.slice(0, 12)
  return {
    title: r.title,
    subtitle: recipeMeta(r) || 'Receita',
    items: [
      ...(r.main_ingredients.length ? [{ label: 'Ingredientes principais', value: r.main_ingredients.join(', ') }] : []),
      ...(r.tags.length ? [{ label: 'Tags', value: r.tags.join(', ') }] : []),
      ...shown.map((i) => ({ label: i.name, value: i.qty == null && !i.unit ? '—' : formatIngredient({ ...i, name: '' }).trim() })),
    ],
    footer: [
      r.ingredients.length > shown.length ? `+ ${r.ingredients.length - shown.length} ingredientes` : null,
      `${r.steps.length} ${r.steps.length === 1 ? 'passo' : 'passos'}`,
    ].filter(Boolean).join(' · '),
  }
}

export type RecipeTextSource = Parameters<typeof recipeMeta>[0] & {
  id?: string
  title: string
  notes?: string | null
  ingredients?: Pick<RecipeIngredient, 'qty' | 'unit' | 'name' | 'note'>[]
  steps?: Pick<RecipeStep, 'instruction'>[]
}

export function recipeToText(r: RecipeTextSource): string {
  const lines = [`**${r.title}**`, recipeMeta(r)]
  if (Array.isArray(r.ingredients) && r.ingredients.length) {
    lines.push('', 'Ingredientes:', ...r.ingredients.map((i) => `- ${formatIngredient(i)}${i.note ? ` (${i.note})` : ''}`))
  }
  if (Array.isArray(r.steps) && r.steps.length) {
    lines.push('', 'Modo de preparo:', ...r.steps.map((s, idx) => `${idx + 1}. ${s.instruction}`))
  }
  if (r.notes) lines.push('', `Anotações: ${r.notes}`)
  if (r.id) lines.push('', `Abrir: ${recipeUrl(r.id)}`)
  return lines.filter((l, idx) => l !== '' || idx > 0).join('\n')
}

// Payload pro RPC upsert_recipe_complete (criação: receita inteira).
export function toRpcRecipe(r: RecipeInput, source: 'manual' | 'cato' | 'mcp' | 'paste' | 'link') {
  return { ...r, source }
}
