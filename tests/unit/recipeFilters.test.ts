// Rodar: deno test tests/unit/recipeFilters.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { activeFilterCount, EMPTY_FILTERS, filtersFromQuery, filtersToQuery, filtersToRpc, scaleQty } from '../../src/utils/recipeFilters.ts'

Deno.test('filtros ida e volta pela URL', () => {
  const f = { ...EMPTY_FILTERS, q: ' frango ', protein: 'frango', mealType: 'prato_principal', maxMinutes: 30, minRating: 4, neverCooked: true, ingredients: ['abobrinha', 'creme de leite'], tags: ['Rápida'], sort: 'quickest' as const }
  const query = filtersToQuery(f)
  assertEquals(query, { q: 'frango', proteina: 'frango', tipo: 'prato_principal', ate: '30', nota: '4', nunca: '1', ing: 'abobrinha,creme de leite', tags: 'Rápida', sort: 'quickest' })
  assertEquals(filtersFromQuery(query), { ...f, q: 'frango' })
})

Deno.test('URL vazia ou lixo vira filtro vazio', () => {
  assertEquals(filtersFromQuery({}), EMPTY_FILTERS)
  const junk = filtersFromQuery({ ate: '-5', nota: '9', sort: 'preco', nunca: 'sim', ing: ' , ,', q: ['a', 'b'] })
  assertEquals(junk, { ...EMPTY_FILTERS, q: 'a' })
  assertEquals(filtersToQuery(EMPTY_FILTERS), {})
})

Deno.test('contagem de filtros ativos e args do RPC', () => {
  assertEquals(activeFilterCount(EMPTY_FILTERS), 0)
  assertEquals(activeFilterCount({ ...EMPTY_FILTERS, protein: 'ovos', neverCooked: true, ingredients: ['a', 'b'] }), 4)
  const rpc = filtersToRpc('ws', { ...EMPTY_FILTERS, q: '  ', tags: [] }, 10, 20)
  assertEquals(rpc, {
    p_workspace_id: 'ws', p_query: null, p_protein: null, p_main_ingredients: null, p_meal_type: null, p_max_minutes: null,
    p_min_rating: null, p_tags: null, p_never_cooked: null, p_sort: null, p_limit: 10, p_offset: 20,
  })
})

Deno.test('scaleQty igual ao RPC get_recipe', () => {
  assertEquals(scaleQty(600, 4, 2), 300)
  assertEquals(scaleQty(1.5, 4, 3), 1.13)
  assertEquals(scaleQty(null, 4, 2), null)
  assertEquals(scaleQty(2, null, 6), 2)
  assertEquals(scaleQty(2, 4, 4), 2)
})
