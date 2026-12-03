// Receitas (Casa › Cozinha) — regras sem IA, compartilhadas por Cato, MCP,
// Telegram e a function recipe-ai. Banco: migration 20261108224456_recipes
// (RPCs upsert_recipe_complete, search_recipes, get_recipe,
// log_recipe_cooked, add_recipe_to_shopping). v1 sem Estoque: nada aqui lê
// ou grava estoque_*. Plano: docs/14-receitas.md.
//
// Fonte única: o app web usa este mesmo arquivo (src/utils/recipes.ts só
// reexporta). Por isso nada aqui pode depender de Deno nem do navegador.
import { trimChars } from './text-utils.ts'

export const RECIPES_APP_URL = 'https://my.usedomus.app/kitchen/recipes'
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
  return trimChars(value
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '_'), '_')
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

const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

// Unidade gravada quando não há quantidade: "Sal a gosto", "pimenta (q.b.)".
export const TO_TASTE_UNIT = 'a gosto'
const TO_TASTE_RE = /^(?:a\s+gosto|q\.?\s*b\.?|quanto\s+baste)$/i
// O lookbehind faz a busca começar só no início da sequência de separadores
// (sem ele, cada posição dentro dela era uma tentativa nova: tempo quadrático).
const TO_TASTE_TAIL_RE = /(?<![\s,;–-])[\s,;–-]*\(?\b(?:a\s+gosto|q\.?\s*b\.?|quanto\s+baste)\)?\s*$/i

// "uma xícara", "meia lata", "duas e meia" → dígitos, só no começo da linha.
const NUMBER_WORDS: Record<string, string> = {
  um: '1', uma: '1', dois: '2', duas: '2', tres: '3', quatro: '4', cinco: '5', seis: '6', sete: '7', oito: '8',
  nove: '9', dez: '10', onze: '11', doze: '12', meio: '½', meia: '½',
}
const NUMBER_WORD_RE = /^(um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|meio|meia)(\s+e\s+mei[ao])?(?=\s)/i

function wordsToDigits(s: string): string {
  const m = s.match(NUMBER_WORD_RE)
  // "um pouco de sal" não é quantidade.
  if (!m || /^\s+pouc/i.test(s.slice(m[0].length))) return s
  const n = NUMBER_WORDS[stripAccents(m[1].toLowerCase())]
  const half = m[2] && n !== '½' ? '½' : ''
  return n + half + s.slice(m[0].length)
}

// Medidas com variação ("de chá", "(chá)", "chá") e abreviações.
const SPOON_KINDS: [string, string][] = [['sopa', 'sopa'], ['cha', 'chá'], ['sobremesa', 'sobremesa'], ['cafe', 'café']]
const CUP_KINDS: [string, string][] = [['cha', 'chá'], ['cafe', 'café']]

function kindAliases(heads: string[], kind: string): string[] {
  return heads.flatMap((h) => [`${h} de ${kind}`, `${h} (${kind})`, `${h} (de ${kind})`, `${h} ${kind}`])
}

// [unidade gravada, aliases sem acento e minúsculas, mede sem quantidade?]
const UNIT_DEFS: [string, string[], boolean][] = [
  ...SPOON_KINDS.map(([k, label]): [string, string[], boolean] => [
    `col. ${label}`, kindAliases(['colher', 'colheres', 'colherzinha', 'col.', 'col', 'c.'], k), true,
  ]),
  ...CUP_KINDS.map(([k, label]): [string, string[], boolean] => [
    `xícara (${label})`, kindAliases(['xicara', 'xicaras', 'xic.', 'xic'], k), true,
  ]),
  ['colher', ['colher', 'colheres'], true],
  ['xícara', ['xicara', 'xicaras', 'xic.', 'xic'], true],
  ['copo americano', ['copo americano', 'copos americanos', 'copo (americano)', 'copos (americano)', 'copo tipo americano', 'copo de americano'], true],
  ['copo de requeijão', ['copo de requeijao', 'copos de requeijao', 'copo (requeijao)', 'copos (requeijao)'], true],
  ['copo', ['copo', 'copos'], true],
  ['concha', ['concha', 'conchas'], true],
  ['escumadeira', ['escumadeira', 'escumadeiras'], true],
  ['pires', ['pires'], true],
  ['cálice', ['calice', 'calices'], true],
  ['taça', ['taca', 'tacas'], true],
  ['dose', ['dose', 'doses'], true],
  ['punhado', ['punhado', 'punhados', 'punhadinho'], true],
  ['fio', ['fio', 'fios', 'fiozinho'], true],
  ['gota', ['gota', 'gotas', 'gotinha', 'gotinhas'], true],
  ['pitada', ['pitada', 'pitadas', 'pitadinha'], true],
  ['kg', ['quilos', 'quilo', 'quilogramas', 'quilograma', 'kg', 'kgs'], false],
  ['g', ['gramas', 'grama', 'gr', 'grs', 'g'], false],
  ['mg', ['miligramas', 'miligrama', 'mg'], false],
  ['L', ['litros', 'litro', 'lt', 'l'], false],
  ['ml', ['mililitros', 'mililitro', 'ml'], false],
  ['cm', ['centimetros', 'centimetro', 'cm'], false],
  ['dente', ['dentes', 'dente'], false],
  ['lata', ['latas', 'lata', 'latinha', 'latinhas'], false],
  ['caixa', ['caixinhas', 'caixinha', 'caixas', 'caixa', 'cx'], false],
  ['pacote', ['pacotes', 'pacote', 'pacotinho', 'pacotinhos', 'pct', 'pcte'], false],
  ['tablete', ['tabletes', 'tablete'], false],
  ['envelope', ['envelopes', 'envelope'], false],
  ['sachê', ['saches', 'sache', 'sachezinho'], false],
  ['pote', ['potes', 'pote', 'potinho', 'potinhos'], false],
  ['vidro', ['vidros', 'vidro', 'vidrinho'], false],
  ['garrafa', ['garrafas', 'garrafa'], false],
  ['bandeja', ['bandejas', 'bandeja'], false],
  ['embalagem', ['embalagens', 'embalagem'], false],
  ['saco', ['sacos', 'saco', 'saquinho', 'saquinhos'], false],
  ['cubo', ['cubos', 'cubo', 'cubinho', 'cubinhos'], false],
  ['barra', ['barras', 'barra'], false],
  ['maço', ['macos', 'maco', 'macinho'], false],
  ['fatia', ['fatias', 'fatia'], false],
  ['ramo', ['ramos', 'ramo', 'raminho', 'raminhos'], false],
  ['galho', ['galhos', 'galho', 'galhinho', 'galhinhos'], false],
  ['folha', ['folhas', 'folha'], false],
  ['talo', ['talos', 'talo'], false],
  ['cabeça', ['cabecas', 'cabeca'], false],
  ['pé', ['pes', 'pe'], false],
  ['cacho', ['cachos', 'cacho'], false],
  ['pedaço', ['pedacos', 'pedaco', 'pedacinho', 'pedacinhos'], false],
  ['posta', ['postas', 'posta'], false],
  ['filé', ['files', 'file'], false],
  ['bife', ['bifes', 'bife'], false],
  ['rodela', ['rodelas', 'rodela'], false],
  ['tira', ['tiras', 'tira'], false],
  ['lasca', ['lascas', 'lasca'], false],
  ['dúzia', ['duzias', 'duzia'], false],
  ['un', ['unidades', 'unidade', 'un.', 'un', 'und'], false],
]

// Pra quem manda a unidade em campo próprio (Cato, MCP, recipe-ai).
export const INGREDIENT_UNIT_HINT =
  'g, kg, ml, L, xícara (chá), xícara (café), col. sopa, col. chá, col. sobremesa, col. café, copo americano, concha, ' +
  'pitada, fio, punhado, dente, lata, caixa, pacote, tablete, envelope, maço, fatia, ramo, cabeça, pé, talo, un… ' +
  '— com "rasa", "cheia" ou "pequena/média/grande" quando a receita disser'

const UNIT_ALIASES: { alias: string; unit: string; noQty: boolean }[] = UNIT_DEFS
  .flatMap(([unit, aliases, noQty]) => aliases.map((alias) => ({ alias, unit, noQty })))
  .sort((a, b) => b.alias.length - a.alias.length)

const METRIC_UNITS = new Set(['kg', 'g', 'mg', 'L', 'ml', 'cm', 'un', 'dúzia'])

// Modificador depois da unidade: "1 colher (sopa) cheia", "1 lata pequena".
const UNIT_MODIFIERS: Record<string, string> = {
  rasa: 'rasa', rasas: 'rasa', raso: 'raso', rasos: 'raso',
  cheia: 'cheia', cheias: 'cheia', cheio: 'cheio', cheios: 'cheio',
  'bem cheia': 'cheia', 'bem cheias': 'cheia', 'bem cheio': 'cheio', 'bem cheios': 'cheio',
  nivelada: 'nivelada', niveladas: 'nivelada', nivelado: 'nivelado', nivelados: 'nivelado',
  pequena: 'pequena', pequenas: 'pequena', pequeno: 'pequeno', pequenos: 'pequeno',
  media: 'média', medias: 'média', medio: 'médio', medios: 'médio',
  grande: 'grande', grandes: 'grande',
}
const MODIFIER_RE = /^\s+(bem\s+chei[ao]s?|rasas?|rasos?|chei[ao]s?|niveladas?|nivelados?|pequen[ao]s?|medi[ao]s?|grandes?)(?=[\s,.;)]|$)/

const isBoundary = (ch: string | undefined) => ch === undefined || /[\s,.;:)]/.test(ch)

interface UnitMatch { unit: string; length: number; noQty: boolean }

// Unidade no começo do texto (com modificador, se houver).
function matchUnit(text: string): UnitMatch | null {
  const lower = stripAccents(text.toLowerCase())
  const hit = UNIT_ALIASES.find(({ alias }) => lower.startsWith(alias) && (alias.endsWith('.') || alias.endsWith(')') || isBoundary(lower[alias.length])))
  if (!hit) return null
  let unit = hit.unit
  let length = hit.alias.length
  if (!METRIC_UNITS.has(unit)) {
    const mod = lower.slice(length).match(MODIFIER_RE)
    const label = mod ? UNIT_MODIFIERS[mod[1].replace(/\s+/g, ' ')] : null
    if (mod && label && unit.length + 1 + label.length <= 20) {
      unit = `${unit} ${label}`
      length += mod[0].length
    }
  }
  return { unit, length, noQty: hit.noQty }
}

export function normalizeUnit(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const raw = value.replace(/\s+/g, ' ').trim()
  if (!raw) return null
  if (TO_TASTE_RE.test(raw)) return TO_TASTE_UNIT
  const hit = matchUnit(raw)
  return (hit && hit.length >= raw.length ? hit.unit : raw).slice(0, 20)
}

export interface RecipeIngredient {
  qty: number | null
  // Faixa "6 a 8 dentes": qty 6, qty_max 8. Sem faixa: null.
  qty_max: number | null
  unit: string | null
  name: string
  note: string | null
}

const QTY_RE = /^(\d+\s*[½¼¾⅓⅔⅛]|[½¼¾⅓⅔⅛]|\d+\s+(?:e\s+)?\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)\s*/
// "6 a 8", "2 ou 3", "1-2", "até 3": segunda ponta da faixa.
const RANGE_SEP_RE = /^(?:(?:a|ou|at[eé])\s+|[-–]\s*)(?=[\d½¼¾⅓⅔⅛])/i
const AND_HALF_RE = /^\s*e\s+(?:mei[ao]|½|1\/2)(?=[\s,.;]|$)\s*/i

function matchQty(text: string): { value: number; length: number } | null {
  const m = text.match(QTY_RE)
  if (!m) return null
  const value = parseQuantity(m[1])
  return value === null ? null : { value, length: m[0].length }
}

// Segunda ponta da faixa, logo depois da primeira (ou da unidade).
function matchRangeEnd(text: string, unit: string | null): { value: number; length: number } | null {
  const sep = text.match(RANGE_SEP_RE)
  if (!sep) return null
  const q = matchQty(text.slice(sep[0].length))
  if (!q) return null
  let length = sep[0].length + q.length
  // "150 ml a 200 ml": a unidade repetida também sai.
  if (unit) {
    const again = matchUnit(text.slice(length))
    if (again && again.unit === unit) length += again.length
  }
  return { value: q.value, length }
}

// "(em cubos)" no fim, aceitando parênteses dentro: "(inteiros (a gosto))".
function splitTrailingParen(s: string): { head: string; inner: string } | null {
  if (!s.endsWith(')')) return null
  let depth = 0
  for (let i = s.length - 1; i >= 0; i--) {
    if (s[i] === ')') depth++
    else if (s[i] === '(' && --depth === 0) {
      const head = s.slice(0, i).trim()
      return head ? { head, inner: s.slice(i + 1, -1).trim() } : null
    }
  }
  return null
}

const stripOf = (s: string) => s.replace(/^[.,]?\s*/, '').replace(/^(de|do|da|dos|das)\s+/i, '')

interface ParsedHead { qty: number | null; qty_max: number | null; unit: string | null; name: string }

// Quantidade, faixa e unidade no começo; o resto é o nome.
function parseHead(text: string): ParsedHead {
  let rest = wordsToDigits(text)
  const q = matchQty(rest)
  if (!q) {
    // Sem número: "Fio de azeite", "Pitada de sal", "col. sopa azeite".
    const u = matchUnit(rest)
    const after = u ? stripOf(rest.slice(u.length)).trim() : ''
    if (u && u.noQty && after) return { qty: null, qty_max: null, unit: u.unit, name: after }
    return { qty: null, qty_max: null, unit: null, name: rest }
  }
  let qty = q.value
  let qtyMax: number | null = null
  rest = rest.slice(q.length)
  const range = matchRangeEnd(rest, null)
  if (range) {
    qtyMax = range.value
    rest = rest.slice(range.length).trimStart()
  }
  let unit: string | null = null
  const u = matchUnit(rest)
  if (u) {
    unit = u.unit
    rest = rest.slice(u.length).trimStart()
    if (qtyMax === null) {
      const r2 = matchRangeEnd(rest, unit)
      if (r2) {
        qtyMax = r2.value
        rest = rest.slice(r2.length).trimStart()
      }
    }
  }
  // "1 xícara e meia de açúcar"
  const half = qtyMax === null ? rest.match(AND_HALF_RE) : null
  if (half) {
    qty = round3(qty + 0.5)
    rest = rest.slice(half[0].length)
  }
  if (qtyMax !== null && qtyMax <= qty) qtyMax = null
  return { qty, qty_max: qtyMax, unit, name: stripOf(rest).trim() }
}

// "600 g de peito de frango (em cubos)" → {qty 600, unit g, name "peito de frango", note "em cubos"}.
// "6 a 8 dentes de alho" → {qty 6, qty_max 8, unit dente, name "alho"}. "Sal a gosto" → {unit "a gosto", name "Sal"}.
export function parseIngredientLine(line: string): RecipeIngredient | null {
  const clean = line.replace(/\s+/g, ' ').trim().replace(/^[-•*–·]\s*/, '').replace(/^\d+[.)]\s+(?=\D)/, '').trim()
  if (!clean) return null

  let rest = clean
  let note: string | null = null
  const paren = splitTrailingParen(rest)
  if (paren) {
    rest = paren.head
    note = paren.inner || null
  }

  let toTaste = false
  const tail = rest.match(TO_TASTE_TAIL_RE)
  if (tail && tail.index && rest.slice(0, tail.index).trim()) {
    rest = rest.slice(0, tail.index).trim()
    toTaste = true
  }
  if (note) {
    if (TO_TASTE_RE.test(note)) {
      note = null
      toTaste = true
    } else {
      const noteTail = note.match(TO_TASTE_TAIL_RE)
      if (noteTail && noteTail.index) {
        note = note.slice(0, noteTail.index).trim() || null
        toTaste = true
      }
    }
  }

  let head = parseHead(rest)
  // "2 colheres (sopa)" sem nome: os parênteses eram da unidade.
  if (!head.name && paren) {
    head = parseHead(clean)
    note = null
  }
  const name = head.name.trim().slice(0, 160)
  if (!name) return null
  let unit = head.unit
  if (toTaste) {
    if (head.qty === null && !unit) unit = TO_TASTE_UNIT
    else note = note ? `${note}, a gosto` : 'a gosto'
  }
  return { qty: head.qty, qty_max: head.qty_max, unit, name, note: note ? note.slice(0, 200) : null }
}

// Quantidade vinda em campo próprio (Cato, MCP, IA): "6 a 8", "a gosto", "meia".
export function parseQuantityRange(value: unknown): { qty: number | null; qty_max: number | null; toTaste: boolean } {
  const none = { qty: null, qty_max: null, toTaste: false }
  if (typeof value === 'number') return { ...none, qty: parseQuantity(value) }
  if (typeof value !== 'string') return none
  const s = value.replace(/\s+/g, ' ').trim()
  if (!s) return none
  if (TO_TASTE_RE.test(s)) return { ...none, toTaste: true }
  const head = parseHead(`${s} x`)
  if (head.qty === null || head.unit || head.name !== 'x') return none
  return { qty: head.qty, qty_max: head.qty_max, toTaste: false }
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
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+([.,]\d+)?\s*$/.test(v) ? Number(v.replace(',', '.')) : Number.NaN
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
  const h = s.match(/(?<!\d)(\d+)\s*h(?:oras?|rs?)?(?:\s*(?:e\s*)?(\d+))?/)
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
      const item = normalizeIngredientObject(raw as Record<string, unknown>)
      if (item) out.push(item)
    }
    if (out.length >= 80) break
  }
  return out
}

// {qty, unit, name, note} do Cato/MCP/IA. O nome também passa pelo leitor de
// linha: o modelo às vezes manda "col. sopa azeite" ou a linha inteira em name.
function normalizeIngredientObject(o: Record<string, unknown>): RecipeIngredient | null {
  const name = cleanText(o.name, 160)
  if (!name) return null
  const q = parseQuantityRange(o.qty ?? o.quantity)
  const qtyMax = parseQuantity(o.qty_max)
  const unit = normalizeUnit(o.unit)
  const note = cleanText(o.note, 200)
  const parsed = parseIngredientLine(name)
  if (!parsed) return null
  const fromFields = q.qty !== null || q.toTaste || !!unit
  if (!fromFields) return { ...parsed, note: joinNotes(note, parsed.note) }

  const qty = q.qty ?? parsed.qty
  let max = q.qty !== null ? q.qty_max ?? qtyMax : parsed.qty_max
  if (qty === null || (max !== null && max <= qty)) max = null
  // "1" + "sal a gosto": a quantidade manda; "a gosto" vira observação.
  const tasteInName = parsed.unit === TO_TASTE_UNIT && qty !== null
  return {
    qty,
    qty_max: max,
    unit: unit ?? (tasteInName ? null : parsed.unit) ?? (q.toTaste && qty === null ? TO_TASTE_UNIT : null),
    name: parsed.name,
    note: joinNotes(joinNotes(note, parsed.note), tasteInName ? TO_TASTE_UNIT : null),
  }
}

const joinNotes = (a: string | null, b: string | null): string | null => {
  if (!a) return b
  if (!b || stripAccents(a.toLowerCase()).includes(stripAccents(b.toLowerCase()))) return a
  return `${a}, ${b}`.slice(0, 200)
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
- (quantidade ou faixa, ex.: 2 ou 6 a 8) (unidade, ex.: xícara (chá), col. sopa) de (ingrediente) (observação entre parênteses)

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
// Primeira palavra da unidade que vai pro plural ("xícara (chá)" → "xícaras (chá)").
const UNIT_HEADS_PLURAL = new Set([
  'xícara', 'colher', 'copo', 'concha', 'escumadeira', 'cálice', 'taça', 'dose', 'punhado', 'fio', 'gota', 'pitada',
  'dente', 'lata', 'caixa', 'pacote', 'tablete', 'envelope', 'sachê', 'pote', 'vidro', 'garrafa', 'bandeja', 'embalagem',
  'saco', 'cubo', 'barra', 'maço', 'fatia', 'ramo', 'galho', 'folha', 'talo', 'cabeça', 'pé', 'cacho', 'pedaço', 'posta',
  'filé', 'bife', 'rodela', 'tira', 'lasca', 'dúzia',
])
const MODIFIERS_PLURAL = new Set(['rasa', 'raso', 'cheia', 'cheio', 'nivelada', 'nivelado', 'pequena', 'pequeno', 'média', 'médio', 'grande', 'americano'])

const pluralWord = (w: string) => (w.endsWith('m') ? `${w.slice(0, -1)}ns` : w.endsWith('r') ? `${w}es` : w.endsWith('s') ? w : `${w}s`)

// "2 dente" → "2 dentes" (a unidade é gravada no singular; parseIngredientLine lê os dois).
export const unitLabel = (unit: string | null | undefined, qty: number | null | undefined): string => {
  if (!unit) return ''
  if (qty == null || qty < 2) return unit
  const words = unit.split(' ')
  if (UNIT_HEADS_PLURAL.has(words[0])) words[0] = pluralWord(words[0])
  const last = words.length - 1
  if (last > 0 && MODIFIERS_PLURAL.has(words[last])) words[last] = pluralWord(words[last])
  return words.join(' ')
}

const FRACTION_GLYPHS: [number, string][] = [[0.5, '½'], [0.25, '¼'], [0.75, '¾'], [1 / 3, '⅓'], [2 / 3, '⅔'], [0.125, '⅛']]

// 0,5 → "½", 1,5 → "1½", 0,333 → "⅓"; o resto com vírgula ("1,2").
export function formatNumber(value: number): string {
  const n = Number(value)
  const whole = Math.floor(n)
  const frac = n - whole
  const glyph = FRACTION_GLYPHS.find(([f]) => Math.abs(frac - f) < 0.01)
  if (glyph) return `${whole || ''}${glyph[1]}`
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}
const fmtNumber = formatNumber

type QtyParts = Pick<RecipeIngredient, 'qty' | 'unit'> & { qty_max?: number | null }

// Coluna de quantidade: "600 g", "6 a 8 dentes", "a gosto", "" (sem nada).
export function formatQuantity(i: QtyParts): string {
  if (i.unit === TO_TASTE_UNIT && i.qty == null) return TO_TASTE_UNIT
  const hasMax = i.qty != null && i.qty_max != null && Number(i.qty_max) > Number(i.qty)
  const qty = i.qty == null ? '' : hasMax ? `${fmtNumber(i.qty)} a ${fmtNumber(i.qty_max as number)}` : fmtNumber(i.qty)
  const unit = unitLabel(i.unit, hasMax ? Number(i.qty_max) : i.qty)
  return [qty, unit].filter(Boolean).join(' ')
}

// Linha que parseIngredientLine lê de volta: "6 a 8 dentes alho", "Sal a gosto".
export function formatIngredient(i: QtyParts & Pick<RecipeIngredient, 'name'>): string {
  if (i.unit === TO_TASTE_UNIT && i.qty == null) return [i.name, TO_TASTE_UNIT].filter(Boolean).join(' ')
  return [formatQuantity(i), i.name].filter(Boolean).join(' ')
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
      ...shown.map((i) => ({ label: i.name, value: formatQuantity(i) || '—' })),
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
  ingredients?: (Pick<RecipeIngredient, 'qty' | 'unit' | 'name' | 'note'> & { qty_max?: number | null })[]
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
