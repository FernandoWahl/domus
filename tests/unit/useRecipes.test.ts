// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/useRecipes.test.ts
import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { argsOf, has, queries, resetSupabase, respond } from './fakes/supabase.ts'
import { edgeCalls, setEdgeFunction } from './fakes/edgeFunction.ts'
import { EMPTY_FILTERS } from '../../src/utils/recipeFilters.ts'
import {
  addRecipeToShopping, catalogRecipeAi, deleteRecipe, generateRecipeIdeasAi, getRecipe, logCooked, parseRecipeTextAi,
  RECIPE_PHOTO_MAX_BYTES, recipePhotoUrls, removeRecipePhoto, saveRecipe, searchRecipes, uploadRecipePhoto, validateRecipePhoto,
} from '../../src/composables/useRecipes.ts'

const quiet = async (fn: () => Promise<unknown>) => {
  const { error } = console
  console.error = () => {}
  try { await fn() } finally { console.error = error }
}
const rpc = (name: string, result: { data?: unknown; error?: unknown }) => respond((q) => (q.table === `rpc:${name}` ? result : undefined))

Deno.test('receitas: busca, detalhe, salvar e registrar preparo', async () => {
  resetSupabase()
  rpc('search_recipes', { data: { total: 2, items: [{ id: 'r1' }, { id: 'r2' }] } })
  rpc('get_recipe', { data: { id: 'r1', title: 'Bolo' } })
  rpc('upsert_recipe_complete', { data: { id: 'r1', created: true, recipe: { id: 'r1' } } })
  rpc('log_recipe_cooked', { data: { cooked_count: 3, rating: 5, last_cooked_at: '2026-12-01' } })
  rpc('add_recipe_to_shopping', { data: { count: 4 } })

  assertEquals(await searchRecipes('ws', EMPTY_FILTERS), { total: 2, items: [{ id: 'r1' }, { id: 'r2' }] })
  assertEquals((await getRecipe('r1', 4)).title, 'Bolo')
  assertEquals(argsOf(queries.find((q) => q.table === 'rpc:get_recipe')!, 'rpc'), [{ p_recipe_id: 'r1', p_servings: 4 }])
  assertEquals((await saveRecipe('ws', { title: 'Bolo' })).created, true)
  assertEquals((await logCooked('r1', 5)).cooked_count, 3)
  assertEquals(await addRecipeToShopping('r1', 'l1', ['i1'], 2), { count: 4 })
  assertEquals((argsOf(queries.find((q) => q.table === 'rpc:add_recipe_to_shopping')!, 'rpc')[0] as Record<string, unknown>).p_source, 'manual')

  resetSupabase()
  assertEquals(await searchRecipes('ws', EMPTY_FILTERS), { total: 0, items: [] })
})

Deno.test('receitas: erros viram exceção com a mensagem (ou a padrão)', async () => {
  resetSupabase()
  rpc('search_recipes', { error: { message: 'sem permissão' } })
  rpc('get_recipe', { error: { message: '' } })
  await assertRejects(() => searchRecipes('ws', EMPTY_FILTERS), Error, 'sem permissão')
  await assertRejects(() => getRecipe('x'), Error, 'Receita não encontrada.')
})

Deno.test('receitas: apagar remove a foto (e só registra se a foto falhar)', async () => {
  resetSupabase()
  await deleteRecipe('ws', 'r1', 'ws/r1/foto.jpg')
  const del = queries.find((q) => q.table === 'recipes' && has(q, 'delete'))!
  assertEquals(del.ops.filter(([op]) => op === 'eq').map(([, a]) => a), [['id', 'r1'], ['workspace_id', 'ws']])
  assertEquals(argsOf(queries.find((q) => q.table === 'storage:recipe-photos')!, 'remove'), [['ws/r1/foto.jpg']])

  resetSupabase()
  await deleteRecipe('ws', 'r1', null)
  assertEquals(queries.some((q) => q.table.startsWith('storage:')), false)

  resetSupabase()
  respond((q) => (q.table === 'storage:recipe-photos' ? { error: { message: 'x' } } : undefined))
  await quiet(() => deleteRecipe('ws', 'r1', 'p.jpg'))

  resetSupabase()
  respond((q) => (q.table === 'recipes' ? { error: { message: 'bloqueado' } } : undefined))
  await assertRejects(() => deleteRecipe('ws', 'r1', null), Error, 'bloqueado')
})

Deno.test('receitas: valida formato e tamanho da foto', () => {
  assertEquals(validateRecipePhoto({ type: 'image/png', size: 10 } as File), null)
  assertEquals(validateRecipePhoto({ type: '', size: 10 } as File), null)
  assertEquals(validateRecipePhoto({ type: 'image/gif', size: 10 } as File), 'Formato inválido — use JPG, PNG, WEBP ou HEIC.')
  assertEquals(validateRecipePhoto({ type: 'image/jpeg', size: RECIPE_PHOTO_MAX_BYTES + 1 } as File), 'Imagem muito grande — máximo 15 MB.')
})

Deno.test('receitas: envia foto nova, grava o caminho e apaga a antiga', async () => {
  resetSupabase()
  const file = new Blob(['x'], { type: 'image/jpeg' }) as File
  const path = await uploadRecipePhoto('ws', 'r1', file, 'ws/r1/antiga.jpg')
  assertEquals(path.startsWith('ws/r1/') && path.endsWith('.jpg'), true)
  const storageOps = queries.filter((q) => q.table === 'storage:recipe-photos').map((q) => q.ops[0][0])
  assertEquals(storageOps, ['upload', 'remove'])
  assertEquals(argsOf(queries.find((q) => q.table === 'rpc:upsert_recipe_complete')!, 'rpc'), [{ p_workspace_id: 'ws', p_recipe: { id: 'r1', photo_path: path } }])

  // Falha ao gravar o caminho: apaga a foto recém-enviada e repassa o erro.
  resetSupabase()
  rpc('upsert_recipe_complete', { error: { message: 'falhou' } })
  await assertRejects(() => uploadRecipePhoto('ws', 'r1', file, null), Error, 'falhou')
  assertEquals(queries.filter((q) => q.table === 'storage:recipe-photos').map((q) => q.ops[0][0]), ['upload', 'remove'])

  // Falha no envio.
  resetSupabase()
  respond((q) => (q.table === 'storage:recipe-photos' && has(q, 'upload') ? { error: { message: 'cota' } } : undefined))
  await assertRejects(() => uploadRecipePhoto('ws', 'r1', file, null), Error, 'cota')

  // Antiga não removida só registra.
  resetSupabase()
  respond((q) => (q.table === 'storage:recipe-photos' && has(q, 'remove') ? { error: { message: 'x' } } : undefined))
  await quiet(() => uploadRecipePhoto('ws', 'r1', file, 'velha.jpg'))
})

Deno.test('receitas: remover foto limpa o caminho e o arquivo', async () => {
  resetSupabase()
  await removeRecipePhoto('ws', 'r1', 'ws/r1/x.jpg')
  assertEquals(argsOf(queries.find((q) => q.table === 'rpc:upsert_recipe_complete')!, 'rpc'), [{ p_workspace_id: 'ws', p_recipe: { id: 'r1', photo_path: null } }])
  resetSupabase()
  respond((q) => (q.table === 'storage:recipe-photos' ? { error: { message: 'x' } } : undefined))
  await quiet(() => removeRecipePhoto('ws', 'r1', 'ws/r1/x.jpg'))
})

Deno.test('receitas: URLs assinadas com cache', async () => {
  resetSupabase()
  respond((q) => (q.table === 'storage:recipe-photos'
    ? { data: (argsOf(q, 'createSignedUrls')[0] as string[]).map((p) => ({ path: p, signedUrl: `https://s/${p}` })) }
    : undefined))
  assertEquals(await recipePhotoUrls(['a.jpg', null, 'b.jpg', 'a.jpg']), { 'a.jpg': 'https://s/a.jpg', 'b.jpg': 'https://s/b.jpg' })
  const before = queries.length
  assertEquals(await recipePhotoUrls(['a.jpg']), { 'a.jpg': 'https://s/a.jpg' })
  assertEquals(queries.length, before) // veio do cache

  resetSupabase()
  respond((q) => (q.table === 'storage:recipe-photos' ? { error: { message: 'x' } } : undefined))
  await quiet(async () => assertEquals(await recipePhotoUrls(['z.jpg']), {}))
  assertEquals(await recipePhotoUrls([]), {})
})

Deno.test('receitas: chamadas de IA vão para a function recipe-ai', async () => {
  setEdgeFunction(() => Promise.resolve({ aiConfigured: true }))
  await parseRecipeTextAi('ws', 'texto')
  await catalogRecipeAi('ws', { title: 'Bolo' } as never)
  await generateRecipeIdeasAi('ws', 'algo rápido', { max_minutes: 20 })
  assertEquals(edgeCalls.map(([name, body]) => [name, (body as { action: string }).action]), [
    ['recipe-ai', 'parse_text'], ['recipe-ai', 'catalog'], ['recipe-ai', 'generate'],
  ])
})
