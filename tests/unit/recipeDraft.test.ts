// Rodar: deno test tests/unit/recipeDraft.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { countLines, draftFromRecipe, draftToRaw, emptyDraft, mergeCatalog } from '../../src/utils/recipeDraft.ts'
import { normalizeRecipeInput } from '../../src/utils/recipes.ts'

Deno.test('receita → formulário → receita preserva ingredientes e passos', () => {
  const original = normalizeRecipeInput({
    title: 'Frango xadrez', servings: 4, total_minutes: 35, protein: 'frango', meal_type: 'prato_principal',
    main_ingredients: ['frango', 'pimentão'], tags: ['Chinesa'], rating: 5,
    ingredients: [{ qty: 600, qty_max: null, unit: 'g', name: 'peito de frango', note: 'em cubos' }, { qty: 1.5, qty_max: null, unit: 'xícara', name: 'amendoim' }, 'sal a gosto'],
    steps: ['Doure o frango', 'Junte o molho'],
  }).recipe
  const draft = draftFromRecipe(original)
  assertEquals(draft.ingredientsText, '600 g peito de frango (em cubos)\n1½ xícara amendoim\nsal a gosto')
  assertEquals(draft.stepsText, 'Doure o frango\nJunte o molho')
  assertEquals(draft.main_ingredients, 'frango, pimentão')
  const back = normalizeRecipeInput(draftToRaw(draft))
  assertEquals(back.errors, [])
  assertEquals(back.recipe, original)
})

Deno.test('formulário vazio e linhas em branco', () => {
  const d = { ...emptyDraft(), title: 'X', ingredientsText: '\n 2 ovos \n\n', stepsText: '  ' }
  const raw = draftToRaw(d)
  assertEquals(raw.ingredients, ['2 ovos'])
  assertEquals(raw.steps, [])
  assertEquals(raw.servings, null)
  assertEquals(countLines(d.ingredientsText), 1)
})

Deno.test('mergeCatalog só preenche campo vazio', () => {
  const d = { ...emptyDraft(), protein: 'carne', tags: 'Minha' }
  const merged = mergeCatalog(d, { protein: 'frango', meal_type: 'prato_principal', difficulty: null, cuisine: 'Brasileira', main_ingredients: ['frango'], tags: ['Rápida'] })
  assertEquals([merged.protein, merged.meal_type, merged.cuisine, merged.main_ingredients, merged.tags], ['carne', 'prato_principal', 'Brasileira', 'frango', 'Minha'])
})
