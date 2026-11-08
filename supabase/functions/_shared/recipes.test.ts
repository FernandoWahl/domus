// Rodar: deno test supabase/functions/_shared/recipes.test.ts

import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  buildRecipeCard,
  formatIngredient,
  needsCatalog,
  normalizeMealType,
  normalizeProtein,
  normalizeRecipeInput,
  normalizeUnit,
  parseIngredientLine,
  parseMinutes,
  parseQuantity,
  parseRecipeTextPlain,
  recipeMeta,
  recipeToText,
} from './recipes.ts'

Deno.test('parseQuantity: inteiro, vírgula, fração, unicode e misto', () => {
  assertEquals(parseQuantity('600'), 600)
  assertEquals(parseQuantity('1,5'), 1.5)
  assertEquals(parseQuantity('1/2'), 0.5)
  assertEquals(parseQuantity('½'), 0.5)
  assertEquals(parseQuantity('1 1/2'), 1.5)
  assertEquals(parseQuantity('1½'), 1.5)
  assertEquals(parseQuantity(2), 2)
  assertEquals(parseQuantity('0'), null)
  assertEquals(parseQuantity('a gosto'), null)
  assertEquals(parseQuantity(-1), null)
  assertEquals(parseQuantity(null), null)
})

Deno.test('parseIngredientLine separa qtd, unidade, nome e observação', () => {
  assertEquals(parseIngredientLine('600 g de peito de frango (em cubos)'), { qty: 600, unit: 'g', name: 'peito de frango', note: 'em cubos' })
  assertEquals(parseIngredientLine('- 2 xícaras de arroz'), { qty: 2, unit: 'xícara', name: 'arroz', note: null })
  assertEquals(parseIngredientLine('1 colher (sopa) de azeite'), { qty: 1, unit: 'col. sopa', name: 'azeite', note: null })
  assertEquals(parseIngredientLine('4 colheres de sopa de shoyu'), { qty: 4, unit: 'col. sopa', name: 'shoyu', note: null })
  assertEquals(parseIngredientLine('500g camarão'), { qty: 500, unit: 'g', name: 'camarão', note: null })
  assertEquals(parseIngredientLine('1 cebola'), { qty: 1, unit: null, name: 'cebola', note: null })
  assertEquals(parseIngredientLine('2 gemas'), { qty: 2, unit: null, name: 'gemas', note: null })
  assertEquals(parseIngredientLine('1 limão'), { qty: 1, unit: null, name: 'limão', note: null })
  assertEquals(parseIngredientLine('½ xícara de amendoim'), { qty: 0.5, unit: 'xícara', name: 'amendoim', note: null })
  assertEquals(parseIngredientLine('Sal a gosto'), { qty: null, unit: null, name: 'Sal a gosto', note: null })
  assertEquals(parseIngredientLine('   '), null)
})

Deno.test('normalizeUnit, proteína e tipo aceitam sinônimos e rótulos', () => {
  assertEquals(normalizeUnit('Gramas'), 'g')
  assertEquals(normalizeUnit('xícaras'), 'xícara')
  assertEquals(normalizeUnit('punhado'), 'punhado')
  assertEquals(normalizeProtein('Frutos do Mar'), 'frutos_do_mar')
  assertEquals(normalizeProtein('camarão'), 'frutos_do_mar')
  assertEquals(normalizeProtein('carne bovina'), 'carne')
  assertEquals(normalizeProtein('tofu'), null)
  assertEquals(normalizeMealType('Café da manhã'), 'cafe_da_manha')
  assertEquals(normalizeMealType('jantar'), 'prato_principal')
  assertEquals(normalizeMealType('prato_principal'), 'prato_principal')
})

Deno.test('parseMinutes', () => {
  assertEquals(parseMinutes(35), 35)
  assertEquals(parseMinutes('35 min'), 35)
  assertEquals(parseMinutes('1h10'), 70)
  assertEquals(parseMinutes('1 hora e 30 minutos'), 90)
  assertEquals(parseMinutes('2 horas'), 120)
  assertEquals(parseMinutes('rápido'), null)
  assertEquals(parseMinutes(0), null)
})

Deno.test('normalizeRecipeInput limpa, valida e avisa sem bloquear', () => {
  const { recipe, errors, warnings } = normalizeRecipeInput({
    title: '  Frango   xadrez ',
    protein: 'Frango',
    meal_type: 'almoço',
    difficulty: 'médio',
    rating: 7,
    servings: '4',
    total_minutes: '35 min',
    main_ingredients: ['Frango', 'frango', 'Pimentão'],
    tags: 'Chinesa, Rápida, chinesa',
    ingredients: ['600 g de frango', { qty: '1,5', unit: 'xícaras', name: 'amendoim' }, { name: '2 dentes de alho' }, { name: '' }],
    steps: ['1. Tempere', 'Passo 2: Doure', { text: 'Sirva', minutes: '5' }, ''],
    source_url: 'javascript:alert(1)',
  })
  assertEquals(errors, [])
  assertEquals(recipe.title, 'Frango xadrez')
  assertEquals(recipe.protein, 'frango')
  assertEquals(recipe.meal_type, 'prato_principal')
  assertEquals(recipe.difficulty, 'media')
  assertEquals(recipe.rating, null)
  assert(warnings.some((w) => w.includes('Nota')))
  assertEquals(recipe.servings, 4)
  assertEquals(recipe.total_minutes, 35)
  assertEquals(recipe.main_ingredients, ['frango', 'pimentão'])
  assertEquals(recipe.tags, ['Chinesa', 'Rápida'])
  assertEquals(recipe.ingredients.length, 3)
  assertEquals(recipe.ingredients[1], { qty: 1.5, unit: 'xícara', name: 'amendoim', note: null })
  assertEquals(recipe.ingredients[2], { qty: 2, unit: 'dente', name: 'alho', note: null })
  assertEquals(recipe.steps.map((s) => s.instruction), ['Tempere', 'Doure', 'Sirva'])
  assertEquals(recipe.steps[2].minutes, 5)
  assertEquals(recipe.source_url, null)
})

Deno.test('normalizeRecipeInput exige título e ingredientes ou preparo', () => {
  assertEquals(normalizeRecipeInput({}).errors.length, 2)
  assertEquals(normalizeRecipeInput({ title: 'Só nome' }).errors, ['Mande os ingredientes ou o modo de preparo.'])
  assertEquals(normalizeRecipeInput(null).errors.length, 2)
  assertEquals(normalizeRecipeInput({ title: 'X', steps: ['Misture'] }).errors, [])
})

Deno.test('needsCatalog', () => {
  const base = normalizeRecipeInput({ title: 'X', steps: ['a'] }).recipe
  assert(needsCatalog(base))
  assert(!needsCatalog({ ...base, protein: 'ovos', meal_type: 'lanche', main_ingredients: ['ovo'] }))
})

Deno.test('parseRecipeTextPlain lê texto colado por seções', () => {
  const text = `**Bobó de camarão**
Um clássico baiano.
Rendimento: 4 porções
Tempo de preparo: 50 minutos

Ingredientes:
- 500 g de camarão limpo
- 500 g de mandioca cozida
- 200 ml de leite de coco

Modo de preparo:
1. Bata a mandioca com o leite de coco.
2. Refogue o camarão.
3. Junte tudo.`
  const { recipe, errors } = parseRecipeTextPlain(text)
  assertEquals(errors, [])
  assertEquals(recipe.title, 'Bobó de camarão')
  assertEquals(recipe.description, 'Um clássico baiano.')
  assertEquals(recipe.servings, 4)
  assertEquals(recipe.total_minutes, 50)
  assertEquals(recipe.ingredients.map((i) => [i.qty, i.unit, i.name]), [[500, 'g', 'camarão limpo'], [500, 'g', 'mandioca cozida'], [200, 'ml', 'leite de coco']])
  assertEquals(recipe.steps.map((s) => s.instruction), ['Bata a mandioca com o leite de coco.', 'Refogue o camarão.', 'Junte tudo.'])
})

Deno.test('parseRecipeTextPlain: texto sem receita dá erro', () => {
  assertEquals(parseRecipeTextPlain('oi, tudo bem?').errors, ['Mande os ingredientes ou o modo de preparo.'])
  assertEquals(parseRecipeTextPlain('').errors.length, 2)
})

Deno.test('apresentação: ingrediente, meta, card e texto', () => {
  assertEquals(formatIngredient({ qty: 1.5, unit: 'xícara', name: 'arroz' }), '1,5 xícara arroz')
  assertEquals(formatIngredient({ qty: null, unit: null, name: 'sal' }), 'sal')
  assertEquals(recipeMeta({ rating: 5, protein: 'frango', meal_type: 'prato_principal', total_minutes: 35, servings: 4 }),
    '5 de 5 · Frango · Prato principal · 35 min · 4 porções')
  const { recipe } = normalizeRecipeInput({ title: 'Panqueca', protein: 'ovos', ingredients: ['2 ovos', 'sal'], steps: ['Bata', 'Frite'] })
  const card = buildRecipeCard(recipe)
  assertEquals(card.title, 'Panqueca')
  assertEquals(card.items.map((i) => [i.label, i.value]), [['ovos', '2'], ['sal', '—']])
  assertEquals(card.footer, '2 passos')
  const text = recipeToText({ id: 'r1', ...recipe })
  assert(text.startsWith('**Panqueca**'))
  assert(text.includes('- 2 ovos'))
  assert(text.includes('2. Frite'))
  assert(text.includes('/kitchen/recipes/r1'))
})

Deno.test('unidade no plural a partir de 2 e leitura de volta', () => {
  assertEquals(formatIngredient({ qty: 2, unit: 'dente', name: 'alho' }), '2 dentes alho')
  assertEquals(formatIngredient({ qty: 1.5, unit: 'xícara', name: 'arroz' }), '1,5 xícara arroz')
  assertEquals(formatIngredient({ qty: 4, unit: 'col. sopa', name: 'shoyu' }), '4 col. sopa shoyu')
  assertEquals(parseIngredientLine('2 dentes alho'), { qty: 2, unit: 'dente', name: 'alho', note: null })
})
