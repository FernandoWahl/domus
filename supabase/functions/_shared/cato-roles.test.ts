// Rodar: deno test supabase/functions/_shared/cato-roles.test.ts

import { assert, assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildToolDefinitions } from './cato-core.ts'
import { commitHandlersForRole, executorsForRole, toolsForRole, VIEWER_ACTIONS, VIEWER_DENIED, VIEWER_TOOLS } from './cato-roles.ts'

const all = buildToolDefinitions()
const names = (defs: { function: { name: string } }[]) => defs.map((d) => d.function.name)

Deno.test('lista do visualizador só tem ferramentas que existem', () => {
  const existing = new Set(names(all))
  for (const n of VIEWER_TOOLS) assert(existing.has(n), `VIEWER_TOOLS tem "${n}", que não existe`)
})

Deno.test('membro, admin e dono veem todas as ferramentas', () => {
  for (const role of ['owner', 'admin', 'member']) assertEquals(toolsForRole(all, role).length, all.length)
})

Deno.test('visualizador não vê ferramenta financeira', () => {
  const viewer = new Set(names(toolsForRole(all, 'viewer')))
  for (const n of ['propose_create_transaction', 'propose_update_transaction', 'propose_delete_transaction', 'propose_create_rule',
    'propose_create_category', 'propose_rename_tag', 'propose_delete_tag', 'propose_create_subscription']) {
    assert(!viewer.has(n), `visualizador vê ${n}`)
  }
  for (const n of ['query_transactions', 'add_shopping_items', 'propose_estoque_entry', 'propose_create_event', 'save_memory']) {
    assert(viewer.has(n), `visualizador não vê ${n}`)
  }
})

Deno.test('papel desconhecido é tratado como visualizador', () => {
  assertEquals(toolsForRole(all, null).length, toolsForRole(all, 'viewer').length)
})

Deno.test('executor financeiro devolve aviso pro visualizador', async () => {
  const called: string[] = []
  const executors = {
    propose_create_transaction: async () => { called.push('tx'); return { ok: true } },
    query_transactions: async () => { called.push('q'); return { ok: true } },
  }
  const guarded = executorsForRole(executors, 'viewer')
  assertEquals(await guarded.propose_create_transaction({}), { error: VIEWER_DENIED })
  assertEquals(await guarded.query_transactions({}), { ok: true })
  assertEquals(called, ['q'])
  assertEquals(executorsForRole(executors, 'member'), executors)
})

Deno.test('commit do visualizador: financeiro recusado, evento sem custo ok, apagar evento não apaga despesa', async () => {
  const seen: Record<string, unknown> = {}
  const handler = (name: string) => async (payload: unknown) => { seen[name] = payload; return name }
  const handlers = {
    create_transaction: handler('create_transaction'),
    create_event: handler('create_event'),
    update_event: handler('update_event'),
    delete_event: handler('delete_event'),
    create_shopping_list: handler('create_shopping_list'),
  }
  const g = commitHandlersForRole(handlers, 'viewer')
  await assertRejects(() => g.create_transaction({}), Error, 'Visualizador')
  assertEquals(await g.create_event({ event: {}, cost: null }), 'create_event')
  await assertRejects(() => g.create_event({ event: {}, cost: { amount: 10 } }), Error, 'Visualizador')
  await assertRejects(() => g.update_event({ event_id: 'e', cost: { amount: 10 } }), Error, 'Visualizador')
  await g.delete_event({ event_id: 'e', delete_cost: true })
  assertEquals(seen.delete_event, { event_id: 'e', delete_cost: false })
  assertEquals(await g.create_shopping_list({}), 'create_shopping_list')
  assert(VIEWER_ACTIONS.has('create_shopping_list'))
  assertEquals(commitHandlersForRole(handlers, 'admin'), handlers)
})
