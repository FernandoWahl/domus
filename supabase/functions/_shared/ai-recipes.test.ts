// Rodar: deno test supabase/functions/_shared/ai-recipes.test.ts

import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  applyCatalog,
  buildCatalogPrompt,
  buildIdeasPrompt,
  buildParsePrompt,
  catalogRecipe,
  generateRecipeIdeas,
  jsonFromContent,
  parseCatalog,
  parseIdeasResponse,
  parseRecipeResponse,
  parseRecipeText,
} from './ai-recipes.ts'
import { normalizeRecipeInput } from './recipes.ts'

const recipe = normalizeRecipeInput({
  title: 'Frango cremoso com abobrinha',
  ingredients: ['400 g de sobrecoxa', '2 abobrinhas', '1 caixa de creme de leite'],
  steps: ['Doure o frango', 'Junte a abobrinha'],
}).recipe

const noAi = { workspaceId: 'w', provider: 'openrouter' as const, routes: () => [], configured: () => false }

Deno.test('prompts levam vocabulário fechado e o conteúdo', () => {
  const p = buildCatalogPrompt(recipe)
  assert(p.includes('frutos_do_mar'))
  assert(p.includes('sobrecoxa; abobrinhas'))
  const parse = buildParsePrompt('Receita X\nIngredientes: ovo')
  assert(parse.includes('não invente ingredientes'))
  assert(parse.includes('Receita X'))
  const ideas = buildIdeasPrompt('algo com frango', { max_minutes: 30, servings: 2, diet: ['sem lactose'] })
  assert(ideas.includes('no máximo 30 minutos'))
  assert(ideas.includes('Para 2 porções'))
  assert(ideas.includes('sem lactose'))
  assert(!ideas.toLowerCase().includes('estoque'))
})

Deno.test('parseCatalog valida enums e limita listas', () => {
  const c = parseCatalog(JSON.stringify({
    protein: 'Frango', meal_type: 'inventado', difficulty: 'facil', cuisine: ' Brasileira ',
    main_ingredients: ['Frango', 'Abobrinha', '', 'a', 'b', 'c', 'd'], tags: ['Rápida', 3],
  }))
  assertEquals(c, { protein: 'frango', difficulty: 'facil', cuisine: 'Brasileira', main_ingredients: ['frango', 'abobrinha', 'a', 'b', 'c'], tags: ['Rápida'] })
  assertEquals(parseCatalog('lixo'), {})
  assertEquals(parseCatalog(null), {})
})

Deno.test('applyCatalog só preenche o que falta', () => {
  const filled = applyCatalog({ ...recipe, protein: 'carne', tags: ['Minha'] }, { protein: 'frango', meal_type: 'prato_principal', main_ingredients: ['frango'], tags: ['Rápida'] })
  assertEquals(filled.protein, 'carne')
  assertEquals(filled.meal_type, 'prato_principal')
  assertEquals(filled.main_ingredients, ['frango'])
  assertEquals(filled.tags, ['Minha'])
})

Deno.test('parseRecipeResponse e parseIdeasResponse normalizam e descartam incompletas', () => {
  const r = parseRecipeResponse(JSON.stringify({ title: 'Bolo', ingredients: [{ qty: '2', qty_max: null, unit: 'xícaras', name: 'farinha', note: null }], steps: ['Asse'] }))
  assertEquals(r?.errors, [])
  assertEquals(r?.recipe.ingredients[0], { qty: 2, qty_max: null, unit: 'xícara', name: 'farinha', note: null })
  assertEquals(parseRecipeResponse('não é json'), null)

  const ideas = parseIdeasResponse(JSON.stringify({ recipes: [
    { title: 'A', ingredients: ['1 ovo'], steps: ['Frite'] },
    { title: '', ingredients: ['x'], steps: [] },
    { title: 'B', ingredients: [], steps: ['Misture'] },
    { title: 'C', ingredients: ['1 ovo'], steps: ['x'] },
  ] }), 2)
  assertEquals(ideas.map((i) => i.title), ['A', 'B'])
  assertEquals(parseIdeasResponse('{}'), [])
})

Deno.test('sem IA configurada: catalogar devolve vazio, ler e gerar devolvem erro claro', async () => {
  assertEquals(await catalogRecipe(recipe, noAi), {})
  assertEquals(await catalogRecipe(recipe, null), {})
  assertEquals(await parseRecipeText('Bolo\nIngredientes\n2 ovos', noAi), { ok: false, error: 'IA não configurada neste espaço (Configurações › IA).' })
  assertEquals(await parseRecipeText('  ', noAi), { ok: false, error: 'Cole o texto da receita.' })
  assertEquals(await generateRecipeIdeas('frango', {}, noAi), { ok: false, error: 'IA não configurada neste espaço (Configurações › IA).' })
  assertEquals(await generateRecipeIdeas('', {}, noAi), { ok: false, error: 'Diga o que você quer cozinhar.' })
})

Deno.test('jsonFromContent tira bloco de código e texto em volta', () => {
  assertEquals(jsonFromContent('```json\n{"title":"Bolo"}\n```'), '{"title":"Bolo"}')
  assertEquals(jsonFromContent('Aqui está: {"a":{"b":1}} pronto'), '{"a":{"b":1}}')
  assertEquals(jsonFromContent('sem json'), null)
  assertEquals(jsonFromContent(null), null)
  const r = parseRecipeResponse('```json\n{"title":"Bolo","ingredients":["2 ovos"],"steps":["Asse"],"notes":"Forno 180 °C"}\n```')
  assertEquals([r?.recipe.title, r?.recipe.notes], ['Bolo', 'Forno 180 °C'])
})

Deno.test('prompt de leitura pede partes e anotações', () => {
  const p = buildParsePrompt('Lombo\nIngredientes da marinada\n- sal')
  assert(p.includes('nome da parte em note'))
  assert(p.includes('notes: o que não cabe nos outros campos'))
})
