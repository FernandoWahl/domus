// Rodar: deno test supabase/functions/_shared/cato-shopping.test.ts

import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildShoppingCommitHandlers, buildShoppingExecutors, formatQuantity, normalizeItems, pickList } from './cato-shopping.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS = 'workspace-a'

const lists = [
  { id: 'l-mercado', name: 'Mercado da semana', updated_at: '2026-09-29', store: { name: 'Atacadão' } },
  { id: 'l-farmacia', name: 'Farmácia', updated_at: '2026-09-28', store: null },
]

function seed() {
  return {
    shopping_lists: [
      { id: 'l-mercado', workspace_id: WS, name: 'Mercado da semana', status: 'active', is_template: false, updated_at: '2026-09-29' },
      { id: 'l-farmacia', workspace_id: WS, name: 'Farmácia', status: 'active', is_template: false, updated_at: '2026-09-28' },
    ],
    shopping_list_items: [
      { id: 'i1', list_id: 'l-mercado', workspace_id: WS, name: 'Café Pilão 500g', checked: false },
      { id: 'i2', list_id: 'l-mercado', workspace_id: WS, name: 'Açúcar', checked: false },
      { id: 'i3', list_id: 'l-mercado', workspace_id: WS, name: 'Iogurte natural', checked: false },
      { id: 'i4', list_id: 'l-mercado', workspace_id: WS, name: 'Iogurte grego', checked: false },
    ] as Record<string, unknown>[],
  }
}

// Fake com RPC respondendo como o banco (shopping_add_item devolve o item).
function fakeWithRpc(db: ReturnType<typeof seed>) {
  // deno-lint-ignore no-explicit-any
  const fake: any = makeFakeSupabase(db)
  fake.rpc = async (name: string, args?: Record<string, unknown>) => {
    fake.rpcCalls.push({ name, args })
    if (name === 'shopping_add_item') return { data: { name: args?.p_name, merged: false, summed: false, quantity: args?.p_quantity, unit: args?.p_unit }, error: null }
    if (name === 'shopping_create_list') return { data: 'l-nova', error: null }
    return { data: null, error: null }
  }
  return fake
}

Deno.test('normalizeItems limpa nome, quantidade e unidade', () => {
  assertEquals(normalizeItems([{ name: '  Arroz  5kg ', quantity: 2, unit: ' kg ' }, { name: '' }, 'Leite', { name: 'Ovo', quantity: -1 }]), [
    { name: 'Arroz 5kg', quantity: 2, unit: 'kg', note: null },
    { name: 'Leite', quantity: null, unit: null, note: null },
    { name: 'Ovo', quantity: null, unit: null, note: null },
  ])
  assertEquals(normalizeItems('x'), [])
})

Deno.test('formatQuantity', () => {
  assertEquals(formatQuantity(1.5, 'kg'), '1,5 kg')
  assertEquals(formatQuantity(2, null), '2 un')
  assertEquals(formatQuantity(null, null), '')
})

Deno.test('pickList: nome, parte do nome, loja, padrão e erros', () => {
  assertEquals(pickList(lists).list?.id, 'l-mercado')
  assertEquals(pickList(lists, 'farmacia').list, undefined) // sem acento não casa
  assertEquals(pickList(lists, 'Farmácia').list?.id, 'l-farmacia')
  assertEquals(pickList(lists, 'mercado').list?.id, 'l-mercado')
  assertEquals(pickList(lists, 'atacadão').list?.id, 'l-mercado')
  assert(pickList(lists, 'padaria').error?.includes('Nenhuma lista ativa'))
  assertEquals(pickList([], null), {})
})

Deno.test('add_shopping_items grava na lista pedida com origem e usuário', async () => {
  const fake = fakeWithRpc(seed())
  const exec = buildShoppingExecutors(fake, WS, { userId: 'user-1', source: 'telegram' })
  const result = await exec.add_shopping_items({ list_name: 'Farmácia', items: [{ name: 'Protetor solar' }, { name: 'Dipirona', quantity: 2, unit: 'cx' }] })
  assertEquals(result.list, 'Farmácia')
  assertEquals(fake.rpcCalls.length, 2)
  assertEquals(fake.rpcCalls[1].args, { p_list_id: 'l-farmacia', p_name: 'Dipirona', p_quantity: 2, p_unit: 'cx', p_note: null, p_source: 'telegram', p_created_by: 'user-1' })
})

Deno.test('add_shopping_items cria "Compras" quando não há lista ativa', async () => {
  const fake = fakeWithRpc({ shopping_lists: [], shopping_list_items: [] })
  const result = await buildShoppingExecutors(fake, WS, { userId: 'user-1' }).add_shopping_items({ items: ['Pão'] })
  assertEquals(fake.rpcCalls.map((c: { name: string }) => c.name), ['shopping_create_list', 'shopping_add_item'])
  assertEquals(result.list, 'Compras')
})

Deno.test('check_shopping_items marca pelo nome, avisa ambíguo e não achado', async () => {
  const db = seed()
  const exec = buildShoppingExecutors(fakeWithRpc(db), WS, { userId: 'user-1' })
  // deno-lint-ignore no-explicit-any
  const result: any = await exec.check_shopping_items({ items: ['café', 'açúcar', 'iogurte', 'banana'] })
  assertEquals(result.checked, ['Café Pilão 500g', 'Açúcar'])
  assertEquals(result.not_found, ['banana'])
  assertEquals(result.ambiguous.length, 1)
  const byId = Object.fromEntries(db.shopping_list_items.map((i) => [i.id, i]))
  assertEquals(byId.i1.checked, true)
  assertEquals(byId.i1.checked_by, 'user-1')
  assertEquals(byId.i3.checked, false)
})

Deno.test('propose_create_shopping_list pede confirmação e o commit cria lista + itens', async () => {
  const fake = fakeWithRpc(seed())
  const proposal = await buildShoppingExecutors(fake, WS).propose_create_shopping_list({ name: ' Churrasco ', items: [{ name: 'Picanha', quantity: 2, unit: 'kg' }, { name: 'Carvão' }] })
  assert('requires_confirmation' in proposal && proposal.requires_confirmation)
  assertEquals(proposal.card.items, [{ label: 'Picanha', value: '2 kg' }, { label: 'Carvão', value: '—' }])
  assertEquals(fake.rpcCalls.length, 0)

  const message = await buildShoppingCommitHandlers(fake, WS, 'user-1', 'cato').create_shopping_list(proposal.payload)
  assert(message.includes('Churrasco') && message.includes('2 itens') && message.endsWith('/shopping/l-nova'))
  assertEquals(fake.rpcCalls.map((c: { name: string }) => c.name), ['shopping_create_list', 'shopping_add_item', 'shopping_add_item'])
})
