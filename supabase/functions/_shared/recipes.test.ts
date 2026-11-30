// Rodar: deno test supabase/functions/_shared/recipes.test.ts

import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  buildRecipeCard,
  buildRecipeTemplatePrompt,
  formatIngredient,
  formatNumber,
  formatQuantity,
  needsCatalog,
  normalizeMealType,
  normalizeProtein,
  normalizeRecipeInput,
  normalizeUnit,
  parseIngredientLine,
  parseMinutes,
  parseQuantity,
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
  assertEquals(parseIngredientLine('600 g de peito de frango (em cubos)'), { qty: 600, qty_max: null, unit: 'g', name: 'peito de frango', note: 'em cubos' })
  assertEquals(parseIngredientLine('- 2 xícaras de arroz'), { qty: 2, qty_max: null, unit: 'xícara', name: 'arroz', note: null })
  assertEquals(parseIngredientLine('1 colher (sopa) de azeite'), { qty: 1, qty_max: null, unit: 'col. sopa', name: 'azeite', note: null })
  assertEquals(parseIngredientLine('4 colheres de sopa de shoyu'), { qty: 4, qty_max: null, unit: 'col. sopa', name: 'shoyu', note: null })
  assertEquals(parseIngredientLine('500g camarão'), { qty: 500, qty_max: null, unit: 'g', name: 'camarão', note: null })
  assertEquals(parseIngredientLine('1 cebola'), { qty: 1, qty_max: null, unit: null, name: 'cebola', note: null })
  assertEquals(parseIngredientLine('2 gemas'), { qty: 2, qty_max: null, unit: null, name: 'gemas', note: null })
  assertEquals(parseIngredientLine('1 limão'), { qty: 1, qty_max: null, unit: null, name: 'limão', note: null })
  assertEquals(parseIngredientLine('½ xícara de amendoim'), { qty: 0.5, qty_max: null, unit: 'xícara', name: 'amendoim', note: null })
  assertEquals(parseIngredientLine('Sal a gosto'), { qty: null, qty_max: null, unit: 'a gosto', name: 'Sal', note: null })
  assertEquals(parseIngredientLine('   '), null)
})

const ing = (qty: number | null, unit: string | null, name: string, note: string | null = null, qty_max: number | null = null) =>
  ({ qty, qty_max, unit, name, note })

Deno.test('parseIngredientLine: medidas caseiras com variação (chá, sobremesa, café, americano)', () => {
  assertEquals(parseIngredientLine('⅓ xícara (chá) de açúcar'), ing(0.333, 'xícara (chá)', 'açúcar'))
  assertEquals(parseIngredientLine('1 xícara de chá de água'), ing(1, 'xícara (chá)', 'água'))
  assertEquals(parseIngredientLine('2 xícaras (chá) de farinha (peneirada)'), ing(2, 'xícara (chá)', 'farinha', 'peneirada'))
  assertEquals(parseIngredientLine('2 colheres de sobremesa de mel'), ing(2, 'col. sobremesa', 'mel'))
  assertEquals(parseIngredientLine('1 col. sobremesa de sal'), ing(1, 'col. sobremesa', 'sal'))
  assertEquals(parseIngredientLine('1 colher (café) de canela'), ing(1, 'col. café', 'canela'))
  assertEquals(parseIngredientLine('1 copo americano de leite'), ing(1, 'copo americano', 'leite'))
  assertEquals(parseIngredientLine('1 copo (requeijão) de óleo'), ing(1, 'copo de requeijão', 'óleo'))
  assertEquals(parseIngredientLine('1 colher (sopa) cheia de manteiga'), ing(1, 'col. sopa cheia', 'manteiga'))
  assertEquals(parseIngredientLine('2 xícaras (chá) rasas de farinha'), ing(2, 'xícara (chá) rasa', 'farinha'))
  assertEquals(parseIngredientLine('Duas latas pequenas de milho'), ing(2, 'lata pequena', 'milho'))
})

Deno.test('parseIngredientLine: unidades novas', () => {
  assertEquals(parseIngredientLine('1 cabeça de alho'), ing(1, 'cabeça', 'alho'))
  assertEquals(parseIngredientLine('2 pés de alface'), ing(2, 'pé', 'alface'))
  assertEquals(parseIngredientLine('1 tablete de caldo de galinha'), ing(1, 'tablete', 'caldo de galinha'))
  assertEquals(parseIngredientLine('1 envelope de gelatina'), ing(1, 'envelope', 'gelatina'))
  assertEquals(parseIngredientLine('2 cm de gengibre'), ing(2, 'cm', 'gengibre'))
  assertEquals(parseIngredientLine('4 filés de tilápia'), ing(4, 'filé', 'tilápia'))
  assertEquals(parseIngredientLine('1 punhado de salsinha'), ing(1, 'punhado', 'salsinha'))
  assertEquals(parseIngredientLine('1 concha de caldo'), ing(1, 'concha', 'caldo'))
  assertEquals(parseIngredientLine('2 l de água'), ing(2, 'L', 'água'))
  // Palavra que só começa igual a uma unidade não vira unidade.
  assertEquals(parseIngredientLine('2 limões'), ing(2, null, 'limões'))
  assertEquals(parseIngredientLine('1 pera'), ing(1, null, 'pera'))
  assertEquals(parseIngredientLine('1 abacate'), ing(1, null, 'abacate'))
})

Deno.test('parseIngredientLine: faixa, por extenso, a gosto e sem número', () => {
  assertEquals(parseIngredientLine('6 a 8 dentes de alho'), ing(6, 'dente', 'alho', null, 8))
  assertEquals(parseIngredientLine('1-2 colheres de sopa de azeite'), ing(1, 'col. sopa', 'azeite', null, 2))
  assertEquals(parseIngredientLine('150 ml a 200 ml de leite'), ing(150, 'ml', 'leite', null, 200))
  assertEquals(parseIngredientLine('2 ou 3 tomates'), ing(2, null, 'tomates', null, 3))
  assertEquals(parseIngredientLine('uma xícara e meia de farinha'), ing(1.5, 'xícara', 'farinha'))
  assertEquals(parseIngredientLine('meia dúzia de ovos'), ing(0.5, 'dúzia', 'ovos'))
  assertEquals(parseIngredientLine('Um pouco de sal'), ing(null, null, 'Um pouco de sal'))
  assertEquals(parseIngredientLine('Sal q.b.'), ing(null, 'a gosto', 'Sal'))
  assertEquals(parseIngredientLine('pimenta-do-reino (moída a gosto)'), ing(null, 'a gosto', 'pimenta-do-reino', 'moída'))
  assertEquals(parseIngredientLine('Dentes de alho (inteiros com casca (a gosto))'), ing(null, 'a gosto', 'Dentes de alho', 'inteiros com casca'))
  assertEquals(parseIngredientLine('1 pitada de sal (a gosto)'), ing(1, 'pitada', 'sal', 'a gosto'))
  assertEquals(parseIngredientLine('Fio de azeite'), ing(null, 'fio', 'azeite'))
  assertEquals(parseIngredientLine('col. sopa Azeite ou manteiga'), ing(null, 'col. sopa', 'Azeite ou manteiga'))
  // Sem número, unidade de contagem fica no nome.
  assertEquals(parseIngredientLine('Folhas de louro'), ing(null, null, 'Folhas de louro'))
})

Deno.test('formatIngredient volta pro texto que parseIngredientLine lê igual', () => {
  const lines = ['6 a 8 dentes de alho', '⅓ xícara (chá) de açúcar', '2 colheres (sopa) cheias de manteiga', 'Sal a gosto',
    '2 copos americanos de leite', '1 xícara e meia de farinha', 'Fio de azeite', '3 embalagens de creme de leite']
  for (const l of lines) {
    const a = parseIngredientLine(l)!
    assertEquals(parseIngredientLine(formatIngredient(a)), a, l)
  }
  assertEquals(formatIngredient(ing(6, 'dente', 'alho', null, 8)), '6 a 8 dentes alho')
  assertEquals(formatIngredient(ing(null, 'a gosto', 'Sal')), 'Sal a gosto')
  assertEquals(formatQuantity(ing(1.5, 'xícara (chá)', 'x')), '1½ xícara (chá)')
  assertEquals(formatQuantity(ing(2, 'col. sopa cheia', 'x')), '2 col. sopa cheias')
  assertEquals(formatQuantity(ing(null, null, 'x')), '')
  assertEquals(formatNumber(0.667), '⅔')
  assertEquals(formatNumber(1.2), '1,2')
})

Deno.test('normalizeRecipeInput: campos do Cato/MCP/IA com faixa, a gosto e unidade no nome', () => {
  const { recipe } = normalizeRecipeInput({
    title: 'x',
    ingredients: [
      { qty: '6 a 8', unit: 'dentes', name: 'alho' },
      { qty: null, unit: null, name: 'col. sopa Azeite' },
      { qty: 'a gosto', unit: null, name: 'sal' },
      { qty: '1', unit: 'xícara (chá)', name: 'açúcar' },
      { qty: '2', name: 'xícaras de farinha' },
      { qty: 'meia', unit: 'xícara de chá', name: 'leite' },
      { qty: '1', unit: 'colher de sopa cheia', name: 'manteiga' },
      { qty: '2', qty_max: '3', unit: 'un', name: 'tomates' },
      { qty: '1', unit: null, name: 'sal a gosto' },
      { qty: '2', unit: 'punhadinho bem servido', name: 'salsa' },
    ],
  })
  assertEquals(recipe.ingredients, [
    ing(6, 'dente', 'alho', null, 8),
    ing(null, 'col. sopa', 'Azeite'),
    ing(null, 'a gosto', 'sal'),
    ing(1, 'xícara (chá)', 'açúcar'),
    ing(2, 'xícara', 'farinha'),
    ing(0.5, 'xícara (chá)', 'leite'),
    ing(1, 'col. sopa cheia', 'manteiga'),
    ing(2, 'un', 'tomates', null, 3),
    ing(1, null, 'sal', 'a gosto'),
    ing(2, 'punhadinho bem servi', 'salsa'),
  ])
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
  assertEquals(recipe.ingredients[1], { qty: 1.5, qty_max: null, unit: 'xícara', name: 'amendoim', note: null })
  assertEquals(recipe.ingredients[2], { qty: 2, qty_max: null, unit: 'dente', name: 'alho', note: null })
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

Deno.test('apresentação: ingrediente, meta, card e texto', () => {
  assertEquals(formatIngredient({ qty: 1.5, qty_max: null, unit: 'xícara', name: 'arroz' }), '1½ xícara arroz')
  assertEquals(formatIngredient({ qty: null, qty_max: null, unit: null, name: 'sal' }), 'sal')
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
  assertEquals(formatIngredient({ qty: 2, qty_max: null, unit: 'dente', name: 'alho' }), '2 dentes alho')
  assertEquals(formatIngredient({ qty: 1.5, qty_max: null, unit: 'xícara', name: 'arroz' }), '1½ xícara arroz')
  assertEquals(formatIngredient({ qty: 4, qty_max: null, unit: 'col. sopa', name: 'shoyu' }), '4 col. sopa shoyu')
  assertEquals(parseIngredientLine('2 dentes alho'), { qty: 2, qty_max: null, unit: 'dente', name: 'alho', note: null })
})

Deno.test('prompt do modelo leva o pedido e o formato', () => {
  const p = buildRecipeTemplatePrompt('lombo de porco na panela de ferro')
  assert(p.startsWith('Escreva a receita de: lombo de porco na panela de ferro'))
  assert(p.includes('Rendimento: (número de porções)'))
  assert(p.includes('Modo de preparo:'))
  assert(buildRecipeTemplatePrompt('  ').startsWith('Escreva a receita de: [descreva a receita que você quer]'))
})
