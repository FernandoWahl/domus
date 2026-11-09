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
// Texto colado sem IA
// ---------------------------------------------------------------------------
// Entende o modelo do Domus (RECIPE_TEMPLATE, abaixo) e receitas "soltas"
// copiadas de outra IA, de um site ou do Google Docs:
//  - seções pelo começo da linha: "Ingredientes", "Ingredientes da marinada",
//    "Modo de preparo", "Passo a passo do cozimento", "Dicas"…;
//  - "Rótulo: valor" — ou rótulo e valor em linhas seguidas, como sai uma
//    tabela copiada (ficha técnica) — pra rendimento, tempo, proteína, tipo,
//    equipamentos…; o que não tem campo próprio vai pras anotações;
//  - subtítulo terminado em ":" e título de parte ("2. Preparo e assado")
//    viram grupo: nota do ingrediente e prefixo do primeiro passo do grupo.
type PlainSection = 'intro' | 'ingredients' | 'steps' | 'notes'

const SECTION_RULES: [Exclude<PlainSection, 'intro'>, RegExp][] = [
  ['ingredients', /^(lista de ingredientes|ingredientes|ingrediente|voce vai precisar)(.*)$/],
  ['steps', /^(modo de preparo|modo de fazer|preparo|como fazer|instrucoes|passo a passo|preparacao)(.*)$/],
  ['notes', /^(dicas|dica|anotacoes|observacoes|notas)(.*)$/],
]
// O que pode vir depois da palavra da seção ("Ingredientes da marinada:").
const SECTION_SUFFIX = /^(\s*[:\-–]?\s*$|\s+(de|da|do|das|dos|para|pra|e|na|no)\b|\s*\()/

type MetaField = 'title' | 'description' | 'servings' | 'total_minutes' | 'difficulty' | 'protein' | 'meal_type'
  | 'cuisine' | 'main_ingredients' | 'equipment' | 'tags' | 'source_url'

const META_KEYS: [RegExp, MetaField][] = [
  [/^(titulo|nome|nome da receita|receita)$/, 'title'],
  [/^(descricao|sobre)$/, 'description'],
  [/^(rendimento|rende|porcoes|serve)$/, 'servings'],
  [/^(tempo total|tempo de preparo|tempo)$/, 'total_minutes'],
  [/^(dificuldade|nivel)$/, 'difficulty'],
  [/^(proteina|proteina principal)$/, 'protein'],
  [/^(tipo|tipo de prato|categoria|refeicao)$/, 'meal_type'],
  [/^(culinaria|cozinha)$/, 'cuisine'],
  [/^ingredientes principais$/, 'main_ingredients'],
  [/^(equipamento|equipamentos|utensilio|utensilios|utensilio principal|utensilios principais)$/, 'equipment'],
  [/^(tags|tag|etiquetas)$/, 'tags'],
  [/^(link|fonte|url)$/, 'source_url'],
]
const TABLE_START = /^(ficha tecnica|informacoes|detalhes da receita|resumo da receita)\b/
const TABLE_HEADER = new Set(['parametro', 'detalhe', 'item', 'valor', 'campo', 'informacao'])

const plainKey = (s: string) => stripAccents(s.toLowerCase()).replace(/\s+/g, ' ').trim()
const metaFieldFor = (key: string): MetaField | null => META_KEYS.find(([re]) => re.test(plainKey(key)))?.[1] ?? null
const stripBullet = (s: string) => s.replace(/^[-•*–·▪◦]\s*/, '').trim()
const isShortLabel = (s: string) => s.length <= 70 && !/[.!?]$/.test(s)
const isPartTitleLine = (s: string) => /^\d+[.)]\s+\S/.test(s) && isShortLabel(s) && !/:$/.test(s)

function sectionOf(line: string): { section: Exclude<PlainSection, 'intro'>; group: string } | null {
  const clean = stripBullet(line).replace(/^\d+[.)]\s+/, '')
  if (!isShortLabel(clean.replace(/:$/, ''))) return null
  const plain = plainKey(clean)
  if (plain.startsWith('ingredientes principais')) return null
  for (const [section, re] of SECTION_RULES) {
    const m = plain.match(re)
    if (!m || !SECTION_SUFFIX.test(m[2])) continue
    // Grupo = o que vem depois da palavra, sem conectivo ("da Marinada" → "Marinada").
    const group = clean.slice(m[1].length).replace(/^[\s:\-–]+|[\s:]+$/g, '')
      .replace(/^(de|da|do|das|dos|para a|para o|para|pra|e|na|no)\s+/i, '').replace(/^\((.*)\)$/, '$1').trim()
    return { section, group: group.slice(0, 60) }
  }
  return null
}

export function parseRecipeTextPlain(text: string): NormalizeResult {
  const lines = (text ?? '').replace(/\r/g, '').split('\n')
    // Tabela copiada vem com TAB entre as colunas: "Rendimento⇥4 porções".
    .map((l) => l.replace(/[*_#>`]+/g, '').trim().replace(/^([^\t:]{2,40})\t+(?=\S)/, '$1: ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  const meta: Partial<Record<MetaField, string>> = {}
  const setMeta = (field: MetaField, value: string) => { if (value.trim() && !meta[field]) meta[field] = value.trim() }
  const intro: string[] = []
  const notes: string[] = []
  const ingredients: { line: string; group: string }[] = []
  const steps: { text: string; group: string }[] = []

  let section: PlainSection = 'intro'
  let group = ''
  let tableMode = false
  let firstContentSeen = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const next = lines[i + 1] ?? ''

    const header = sectionOf(line)
    if (header) {
      section = header.section
      group = header.group
      tableMode = false
      continue
    }

    // Título de parte ("1. Marinada cítrica", "2. Preparo e assado"): linha
    // numerada, curta, sem ponto final, logo antes de uma seção. Só numerada —
    // senão o último ingrediente antes do "Modo de preparo" sumiria.
    const isPartTitle = isPartTitleLine(line) && !!sectionOf(next)
    if (isPartTitle && section !== 'intro') continue

    // "Rótulo: valor"
    const kv = stripBullet(line).match(/^([^:]{2,40}):\s*(.+)$/)
    if (kv && TABLE_HEADER.has(plainKey(kv[1])) && TABLE_HEADER.has(plainKey(kv[2]))) continue
    if (kv && section !== 'steps' && section !== 'notes') {
      const field = metaFieldFor(kv[1])
      if (field) { setMeta(field, kv[2]); continue }
      if (section === 'intro') { notes.push(`${kv[1].trim()}: ${kv[2].trim()}`); continue }
    }

    if (section === 'intro') {
      const plain = plainKey(line)
      if (TABLE_START.test(plain)) { tableMode = true; continue }
      if (TABLE_HEADER.has(plain) && TABLE_HEADER.has(plainKey(next))) { tableMode = true; i++; continue }
      // Rótulo sozinho com o valor na linha de baixo (tabela copiada).
      const field = metaFieldFor(line)
      if ((field || tableMode) && next && !sectionOf(next) && line.length <= 40) {
        if (field) setMeta(field, next)
        else notes.push(`${line}: ${next}`)
        i++
        continue
      }
      if (!firstContentSeen && !meta.title) { setMeta('title', line.replace(/^receita( de)?:?\s*/i, '')); firstContentSeen = true; continue }
      firstContentSeen = true
      // Antes de qualquer seção, "Título de parte" também pode aparecer.
      if (isPartTitle) continue
      intro.push(line)
      continue
    }

    const item = stripBullet(line)
    if (!item) continue
    // Subtítulo dentro da seção ("Marinada:", "Selagem:") vira grupo.
    if (/:$/.test(item) && isShortLabel(item.slice(0, -1)) && section !== 'notes') {
      group = item.slice(0, -1).trim().slice(0, 60)
      continue
    }
    if (section === 'ingredients') ingredients.push({ line: item, group })
    else if (section === 'steps') steps.push({ text: item.replace(/^\d+[.)º]\s*/, ''), group })
    else notes.push(item)
  }

  // Grupo só entra quando há mais de um (receita com partes).
  const ingredientGroups = new Set(ingredients.map((i) => i.group))
  const parsedIngredients = ingredients.map(({ line, group: g }) => {
    const parsed = parseIngredientLine(line)
    if (!parsed) return null
    if (ingredientGroups.size < 2 || !g) return parsed
    return { ...parsed, note: parsed.note ? `${g} · ${parsed.note}` : g }
  }).filter(Boolean)

  const stepGroups = new Set(steps.map((s) => s.group))
  let lastGroup = ''
  const parsedSteps = steps.map(({ text: t, group: g }) => {
    const prefix = stepGroups.size >= 2 && g && g !== lastGroup ? `${g}: ` : ''
    lastGroup = g
    return `${prefix}${t}`
  })

  const list = (v?: string) => (v ? v.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : [])
  return normalizeRecipeInput({
    title: meta.title ?? '',
    description: meta.description ?? (intro.join(' ').slice(0, 2000) || null),
    servings: meta.servings?.match(/\d+/)?.[0] ?? null,
    total_minutes: meta.total_minutes ?? null,
    difficulty: meta.difficulty ?? null,
    protein: meta.protein ?? null,
    meal_type: meta.meal_type ?? null,
    cuisine: meta.cuisine ?? null,
    main_ingredients: list(meta.main_ingredients),
    equipment: list(meta.equipment),
    tags: list(meta.tags),
    source_url: meta.source_url ?? null,
    notes: notes.join('\n').slice(0, 4000) || null,
    ingredients: parsedIngredients,
    steps: parsedSteps,
  })
}

// ---------------------------------------------------------------------------
// Modelo pra pedir a receita a outra IA (Gemini, ChatGPT…) e colar no Domus.
// parseRecipeTextPlain lê esse formato inteiro sem IA.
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

// Resposta no modelo acima (rótulo "Título:" + seção "Ingredientes:").
export const looksLikeDomusTemplate = (text: string): boolean =>
  /^\s*t[ií]tulo\s*:/im.test(text ?? '') && /^\s*ingredientes\s*:?\s*$/im.test(text ?? '')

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
