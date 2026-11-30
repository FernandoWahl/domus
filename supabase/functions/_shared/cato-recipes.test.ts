// Rodar: deno test supabase/functions/_shared/cato-recipes.test.ts

import { assert, assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildRecipeCommitHandlers, buildRecipeExecutors, RECIPE_TOOL_DEFINITIONS, resolveRecipe } from './cato-recipes.ts'
import { buildMcpTools, callTool, withoutUiBlock } from './mcp-server.ts'
import { commitHandlersForRole, toolsForRole } from './cato-roles.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS = 'workspace-a'
const OTHER = 'workspace-b'

function seed() {
  return {
    recipes: [
      { id: 'r-xadrez', workspace_id: WS, title: 'Frango xadrez', photo_path: null },
      { id: 'r-cremoso', workspace_id: WS, title: 'Frango cremoso com abobrinha', photo_path: null },
      { id: 'r-bobo', workspace_id: WS, title: 'Bobó de camarão', photo_path: `${WS}/r-bobo/foto.jpg` },
      { id: 'r-alheia', workspace_id: OTHER, title: 'Receita de outro espaço', photo_path: null },
    ],
    recipe_ingredients: [
      { id: 'i1', recipe_id: 'r-xadrez', workspace_id: WS, name: 'peito de frango', qty: 600, unit: 'g', position: 1 },
      { id: 'i2', recipe_id: 'r-xadrez', workspace_id: WS, name: 'pimentão vermelho', qty: 1, unit: null, position: 2 },
      { id: 'i3', recipe_id: 'r-xadrez', workspace_id: WS, name: 'pimentão verde', qty: 1, unit: null, position: 3 },
      { id: 'i4', recipe_id: 'r-xadrez', workspace_id: WS, name: 'gengibre', qty: null, unit: null, position: 4 },
    ],
    shopping_lists: [
      { id: 'l-mercado', workspace_id: WS, name: 'Mercado', status: 'active', is_template: false, updated_at: '2026-11-08' },
    ],
  }
}

const rpc = {
  search_recipes: () => ({ data: { total: 1, items: [{ id: 'r-xadrez', title: 'Frango xadrez', rating: 5, protein: 'frango', total_minutes: 35, servings: 4, cooked_count: 4, tags: ['Chinesa'], main_ingredients: ['frango'] }] }, error: null }),
  get_recipe: (args: { p_recipe_id: string }) => ({ data: { id: args.p_recipe_id, title: 'Frango xadrez', ingredients: [], steps: [] }, error: null }),
  upsert_recipe_complete: () => ({ data: { id: 'r-nova', created: true }, error: null }),
  log_recipe_cooked: () => ({ data: { cooked_count: 5, rating: 4 }, error: null }),
  add_recipe_to_shopping: () => ({ data: { count: 1 }, error: null }),
  shopping_create_list: () => ({ data: 'l-nova', error: null }),
}

Deno.test('resolveRecipe: id só do espaço, nome exato vence parte, ambíguo e inexistente', async () => {
  const db = makeFakeSupabase(seed())
  assertEquals((await resolveRecipe(db, WS, { recipe_id: 'r-alheia' })).error, 'Receita não encontrada neste espaço.')
  assertEquals((await resolveRecipe(db, WS, { recipe_id: 'r-xadrez' })).recipe?.title, 'Frango xadrez')
  assertEquals((await resolveRecipe(db, WS, { recipe_name: 'frango xadrez' })).recipe?.id, 'r-xadrez')
  assertEquals((await resolveRecipe(db, WS, { recipe_name: 'bobó' })).recipe?.id, 'r-bobo')
  assert((await resolveRecipe(db, WS, { recipe_name: 'frango' })).error?.includes('Mais de uma receita'))
  assert((await resolveRecipe(db, WS, { recipe_name: 'lasanha' })).error?.includes('Nenhuma receita'))
  assert((await resolveRecipe(db, WS, { recipe_name: 'outro espaço' })).error?.includes('Nenhuma receita'))
  assert((await resolveRecipe(db, WS, {})).error?.includes('Diga qual receita'))
})

Deno.test('search_recipes: normaliza filtros, sempre no espaço, devolve link', async () => {
  const db = makeFakeSupabase(seed(), rpc)
  const ex = buildRecipeExecutors(db, WS, null)
  const res = await ex.search_recipes({ query: ' frango ', protein: 'Frango', meal_type: 'jantar', min_rating: 9, limit: 99 })
  const call = db.rpcCalls.find((c) => c.name === 'search_recipes')!
  assertEquals(call.args.p_workspace_id, WS)
  assertEquals(call.args.p_query, 'frango')
  assertEquals(call.args.p_protein, 'frango')
  assertEquals(call.args.p_meal_type, 'prato_principal')
  assertEquals(call.args.p_min_rating, 5)
  assertEquals(call.args.p_limit, 25)
  assertEquals(res.recipes[0].meta, '5 de 5 · Frango · 35 min · 4 porções')
  assertEquals(res.recipes[0].cooked, 'feita 4x')
  assert(res.recipes[0].url.endsWith('/kitchen/recipes/r-xadrez'))
  assert((await ex.search_recipes({ protein: 'tofu' })).error?.startsWith('Proteína inválida'))
})

Deno.test('get_recipe de outro espaço não chama o RPC', async () => {
  const db = makeFakeSupabase(seed(), rpc)
  const ex = buildRecipeExecutors(db, WS, null)
  assertEquals((await ex.get_recipe({ recipe_id: 'r-alheia' })).error, 'Receita não encontrada neste espaço.')
  assertEquals(db.rpcCalls.filter((c) => c.name === 'get_recipe').length, 0)
  const ok = await ex.get_recipe({ recipe_name: 'xadrez', servings: 2 })
  assertEquals(db.rpcCalls.find((c) => c.name === 'get_recipe')!.args, { p_recipe_id: 'r-xadrez', p_servings: 2 })
  assert(ok.text.startsWith('**Frango xadrez**'))
})

Deno.test('propose_save_recipe: normaliza, avisa duplicata, monta card; sem IA não cataloga', async () => {
  const db = makeFakeSupabase(seed(), rpc)
  const ex = buildRecipeExecutors(db, WS, null)
  const res = await ex.propose_save_recipe({
    title: 'Frango xadrez', protein: 'Frango', rating: 5,
    ingredients: [{ qty: '600', qty_max: null, unit: 'g', name: 'peito de frango' }, '1 pimentão'],
    steps: ['1. Doure', '2. Sirva'],
  })
  assertEquals(res.requires_confirmation, true)
  assertEquals(res.action, 'save_recipe')
  assert(res.summary.includes('Já existe uma receita "Frango xadrez"'))
  assertEquals(res.payload.recipe.protein, 'frango')
  assertEquals(res.payload.recipe.steps.map((s: { instruction: string }) => s.instruction), ['Doure', 'Sirva'])
  assertEquals(res.card.title, 'Frango xadrez')
  assertEquals((await ex.propose_save_recipe({ title: 'Vazia' })).error, 'Mande os ingredientes ou o modo de preparo.')
})

Deno.test('propose_update_recipe: só o que veio, valida, renomeia', async () => {
  const ex = buildRecipeExecutors(makeFakeSupabase(seed(), rpc), WS, null)
  const res = await ex.propose_update_recipe({ recipe_name: 'xadrez', rating: 4, tags: ['Chinesa', 'Rápida'], new_title: 'Frango xadrez da vó' })
  assertEquals(res.payload, { recipe_id: 'r-xadrez', title: 'Frango xadrez', changes: { title: 'Frango xadrez da vó', rating: 4, tags: ['Chinesa', 'Rápida'] } })
  assert(res.summary.includes('nota → 4'))
  assertEquals((await ex.propose_update_recipe({ recipe_name: 'xadrez', protein: 'tofu' })).error?.startsWith('Proteína inválida'), true)
  assertEquals((await ex.propose_update_recipe({ recipe_name: 'xadrez', rating: 9 })).error, 'Nota precisa ser de 1 a 5.')
  assertEquals((await ex.propose_update_recipe({ recipe_name: 'xadrez' })).error, 'Diga o que mudar na receita.')
  assertEquals((await ex.propose_update_recipe({ recipe_name: 'xadrez', ingredients: [] })).error, 'A lista de ingredientes nova está vazia.')
})

Deno.test('propose_log_cooked: nota e data validadas', async () => {
  const ex = buildRecipeExecutors(makeFakeSupabase(seed(), rpc), WS, null)
  const res = await ex.propose_log_cooked({ recipe_name: 'bobó', rating: 5, date: '2026-11-01' })
  assertEquals(res.payload, { recipe_id: 'r-bobo', title: 'Bobó de camarão', rating: 5, cooked_at: '2026-11-01T12:00:00-03:00' })
  assert(res.summary.includes('em 01/11/2026, nota 5'))
  assertEquals((await ex.propose_log_cooked({ recipe_name: 'bobó', rating: 0 })).error, 'Nota precisa ser de 1 a 5.')
  assertEquals((await ex.propose_log_cooked({ recipe_name: 'bobó', date: '2999-01-01' })).error, 'Data inválida (use YYYY-MM-DD, até hoje).')
  assertEquals((await ex.propose_log_cooked({ recipe_name: 'bobó' })).payload.cooked_at, null)
})

Deno.test('propose_add_recipe_to_shopping: escolhe pelo nome, acusa faltante/ambíguo, lista nova', async () => {
  const ex = buildRecipeExecutors(makeFakeSupabase(seed(), rpc), WS, null)
  const res = await ex.propose_add_recipe_to_shopping({ recipe_name: 'xadrez', ingredients: ['pimentão vermelho', 'gengibre'] })
  assertEquals(res.payload.ingredient_ids, ['i2', 'i4'])
  assertEquals(res.payload.list_id, 'l-mercado')
  assert(res.summary.startsWith('Mandar 2 ingredientes de "Frango xadrez" pra lista "Mercado"'))
  assert((await ex.propose_add_recipe_to_shopping({ recipe_name: 'xadrez', ingredients: ['pimentão'] })).error?.includes('mais de um ingrediente'))
  assert((await ex.propose_add_recipe_to_shopping({ recipe_name: 'xadrez', ingredients: ['tofu'] })).error?.startsWith('Não achei na receita: tofu'))
  const all = await ex.propose_add_recipe_to_shopping({ recipe_name: 'xadrez' })
  assertEquals(all.payload.ingredient_ids, null)

  const noList = buildRecipeExecutors(makeFakeSupabase({ ...seed(), shopping_lists: [] }, rpc), WS, null)
  const fresh = await noList.propose_add_recipe_to_shopping({ recipe_name: 'xadrez' })
  assertEquals(fresh.payload.list_id, null)
  assert(fresh.summary.includes('"Compras" (nova)'))
})

Deno.test('commit: salva com origem e autor, recusa receita de outro espaço, cria lista quando falta', async () => {
  const db = makeFakeSupabase(seed(), rpc)
  const commit = buildRecipeCommitHandlers(db, WS, 'user-1', 'mcp')
  const msg = await commit.save_recipe({ recipe: { title: 'Bolo', ingredients: ['2 ovos'], steps: ['Asse'] } })
  const up = db.rpcCalls.find((c) => c.name === 'upsert_recipe_complete')!
  assertEquals(up.args.p_workspace_id, WS)
  assertEquals(up.args.p_created_by, 'user-1')
  assertEquals(up.args.p_recipe.source, 'mcp')
  assert(msg.includes('/kitchen/recipes/r-nova'))

  await assertRejects(() => commit.log_recipe_cooked({ recipe_id: 'r-alheia', title: 'x', rating: null, cooked_at: null }), Error, 'Receita não encontrada neste espaço.')
  await assertRejects(() => commit.delete_recipe({ recipe_id: 'r-alheia', title: 'x' }), Error, 'Receita não encontrada neste espaço.')
  await assertRejects(() => commit.add_recipe_to_shopping({ recipe_id: 'r-xadrez', title: 'x', list_id: 'l-de-outro', list_name: 'X', ingredient_ids: null, servings: null }), Error, 'Lista de compras não encontrada.')

  const added = await commit.add_recipe_to_shopping({ recipe_id: 'r-xadrez', title: 'Frango xadrez', list_id: null, list_name: 'Compras', ingredient_ids: ['i2'], servings: null })
  const add = db.rpcCalls.find((c) => c.name === 'add_recipe_to_shopping')!
  assertEquals(add.args, { p_recipe_id: 'r-xadrez', p_list_id: 'l-nova', p_ingredient_ids: ['i2'], p_servings: null, p_source: 'mcp', p_created_by: 'user-1' })
  assert(added.startsWith('1 ingrediente de "Frango xadrez" na lista "Compras"'))

  assertEquals(await commit.delete_recipe({ recipe_id: 'r-bobo', title: 'Bobó de camarão' }), 'Receita "Bobó de camarão" apagada.')
})

Deno.test('MCP: nomes derivados e escrita/destrutiva marcadas', () => {
  const { tools } = buildMcpTools(RECIPE_TOOL_DEFINITIONS)
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]))
  for (const name of ['search_recipes', 'get_recipe', 'save_recipe', 'update_recipe', 'log_cooked', 'add_recipe_to_shopping', 'delete_recipe']) {
    assert(byName[name], `falta ${name}`)
  }
  assertEquals(byName.search_recipes.annotations.readOnlyHint, true)
  assertEquals(byName.save_recipe.annotations.readOnlyHint, false)
  assertEquals(byName.delete_recipe.annotations.destructiveHint, true)
  assert(byName.save_recipe.description.endsWith('Grava na hora (sem etapa de confirmação no Domus).'))
})

Deno.test('Visualizador usa todas as ferramentas e ações de receita', async () => {
  assertEquals(toolsForRole(RECIPE_TOOL_DEFINITIONS, 'viewer').length, RECIPE_TOOL_DEFINITIONS.length)
  const guarded = commitHandlersForRole(buildRecipeCommitHandlers(makeFakeSupabase(seed(), rpc), WS, 'u', 'cato'), 'viewer')
  assertEquals(await guarded.delete_recipe({ recipe_id: 'r-xadrez', title: 'Frango xadrez' }), 'Receita "Frango xadrez" apagada.')
})

Deno.test('ui_block de receitas pro chat; MCP tira ui_block do texto', async () => {
  const db = makeFakeSupabase(seed(), rpc)
  const ex = buildRecipeExecutors(db, WS, null)
  const res = await ex.search_recipes({ query: 'frango' })
  assertEquals(res.ui_block.type, 'recipes')
  assertEquals(res.ui_block.recipes[0], { id: 'r-xadrez', title: 'Frango xadrez', meta: '5 de 5 · Frango · 35 min · 4 porções', cooked: 'feita 4x', tags: ['Chinesa'], path: '/kitchen/recipes/r-xadrez' })
  const got = await ex.get_recipe({ recipe_id: 'r-xadrez' })
  assertEquals(got.ui_block.recipes.length, 1)

  const { routes } = buildMcpTools(RECIPE_TOOL_DEFINITIONS)
  const out = await callTool('search_recipes', {}, routes, { executors: ex, commitHandlers: {}, overview: () => Promise.resolve('') })
  const parsed = JSON.parse(out.content[0].text)
  assertEquals('ui_block' in parsed, false)
  assertEquals(parsed.recipes[0].id, 'r-xadrez')
  assertEquals(withoutUiBlock([1]), [1])
  assertEquals(withoutUiBlock(null), null)
})
