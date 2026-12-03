// Testes de regressão de isolamento de tenant pros commit handlers de
// cato-core.ts (auditoria de segurança 14/09/2026 — F-02, F-03, F-04, e 2
// achados extras encontrados na auditoria dos 14 handlers: create_transaction
// e estoque_consumption confiando em RPCs cuja própria checagem de
// is_workspace_member é pulada quando chamadas com SERVICE_ROLE_KEY).
//
// Rodar: deno test supabase/functions/_shared/cato-core.test.ts

import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildCommitHandlers, buildToolExecutors, canMergeIntoLote, parseUnitPrice, purchaseTimestamps } from './cato-core.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WORKSPACE_A = 'workspace-a'
const WORKSPACE_B = 'workspace-b'

function seedDb() {
  return {
    transactions: [{ id: 'tx-b', workspace_id: WORKSPACE_B, amount: 100, type: 'expense', invoice_id: null }],
    subscriptions: [{ id: 'sub-b', workspace_id: WORKSPACE_B, name: 'Netflix' }],
    categories: [{ id: 'cat-b', workspace_id: WORKSPACE_B, system_key: null, name: 'Mercado' }] as any[],
    tags: [{ id: 'tag-b', workspace_id: WORKSPACE_B, name: 'Casa' }],
    estoque_lotes: [{ id: 'lote-b', workspace_id: WORKSPACE_B, quantity: 5 }] as any[],
    estoque_movements: [] as any[],
    accounts: [{ id: 'acc-b', workspace_id: WORKSPACE_B }],
    credit_cards: [{ id: 'card-b', workspace_id: WORKSPACE_B }],
    estoque_items: [{ id: 'item-b', workspace_id: WORKSPACE_B }],
  }
}

// ---- F-02: update/delete por id sem filtro de workspace_id ----

Deno.test('F-02 update_transaction rejeita transação de outro workspace e não altera o registro', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.update_transaction({ transaction_id: 'tx-b', changes: { amount: 0.01 } }))
  assertEquals(db.transactions[0].amount, 100) // não foi alterada
})

Deno.test('F-02 delete_transaction rejeita transação de outro workspace e não apaga o registro', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.delete_transaction({ transaction_id: 'tx-b' }))
  assertEquals(db.transactions.length, 1) // continua existindo
})

Deno.test('F-02 update_transaction funciona normalmente dentro do próprio workspace', async () => {
  const db = seedDb()
  db.transactions.push({ id: 'tx-a', workspace_id: WORKSPACE_A, amount: 50, type: 'expense', invoice_id: null })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  const result = await handlers.update_transaction({ transaction_id: 'tx-a', changes: { amount: 75 } })
  assertEquals(result, 'Transação atualizada com sucesso.')
  assertEquals(db.transactions.find((t) => t.id === 'tx-a')?.amount, 75)
})

Deno.test('F-02 update_subscription/delete_subscription rejeitam assinatura de outro workspace', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await handlers.update_subscription({ subscription_id: 'sub-b', changes: { name: 'Hackeado' } })
  assertEquals(db.subscriptions[0].name, 'Netflix') // update com filtro errado não bate em nenhuma linha — nome intacto

  await handlers.delete_subscription({ subscription_id: 'sub-b' })
  assertEquals(db.subscriptions.length, 1) // delete com filtro errado não apaga nada
})

Deno.test('F-02 estoque_entry (lote existente) rejeita lote de outro workspace', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.estoque_entry({ item_id: 'item-b', lote_id: 'lote-b', quantity: 999, item_name: 'x' }))
  assertEquals(db.estoque_lotes[0].quantity, 5) // não foi incrementado
})

// ---- unit_price na entrada de estoque pelo Cato ----

Deno.test('parseUnitPrice aceita só preço positivo e arredonda em centavos', () => {
  assertEquals(parseUnitPrice(5.49), 5.49)
  assertEquals(parseUnitPrice('5.49'), 5.49)
  assertEquals(parseUnitPrice(5.499), 5.5)
  assertEquals(parseUnitPrice(0), null)
  assertEquals(parseUnitPrice(-1), null)
  assertEquals(parseUnitPrice('abc'), null)
  assertEquals(parseUnitPrice(''), null)
  assertEquals(parseUnitPrice(null), null)
  assertEquals(parseUnitPrice(undefined), null)
})

Deno.test('canMergeIntoLote só soma quando o preço não muda', () => {
  assertEquals(canMergeIntoLote(null, null), true)
  assertEquals(canMergeIntoLote(4.99, null), true) // sem preço informado: mantém o do lote
  assertEquals(canMergeIntoLote('5.49', 5.49), true) // numeric do PostgREST vem como string
  assertEquals(canMergeIntoLote(4.99, 5.49), false)
  assertEquals(canMergeIntoLote(null, 5.49), false) // lote sem preço não ganha preço de outra compra
})

Deno.test('estoque_entry soma no lote existente com mesmo preço sem alterar o preço', async () => {
  const db = seedDb()
  db.estoque_lotes.push({ id: 'lote-a', workspace_id: WORKSPACE_A, quantity: 2, item_id: 'item-a', unit_price: 5.49 })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  const res = await handlers.estoque_entry({ item_id: 'item-a', lote_id: 'lote-a', quantity: 3, unit_price: 5.49, item_name: 'Leite' })
  assertEquals(res, '3 adicionado ao lote existente de "Leite" a R$ 5.49/un.')
  assertEquals(db.estoque_lotes.filter((l) => l.item_id === 'item-a').length, 1)
  assertEquals(db.estoque_lotes.find((l) => l.id === 'lote-a')?.quantity, 5)
  assertEquals(db.estoque_lotes.find((l) => l.id === 'lote-a')?.unit_price, 5.49)
})

Deno.test('estoque_entry sem preço soma no lote existente e mantém o preço dele', async () => {
  const db = seedDb()
  db.estoque_lotes.push({ id: 'lote-a', workspace_id: WORKSPACE_A, quantity: 2, item_id: 'item-a', unit_price: 4.99 })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  const res = await handlers.estoque_entry({ item_id: 'item-a', lote_id: 'lote-a', quantity: 1, item_name: 'Leite' })
  assertEquals(res, '1 adicionado ao lote existente de "Leite".')
  assertEquals(db.estoque_lotes.find((l) => l.id === 'lote-a')?.quantity, 3)
  assertEquals(db.estoque_lotes.find((l) => l.id === 'lote-a')?.unit_price, 4.99)
})

Deno.test('estoque_entry com preço diferente do lote cria lote novo e preserva o preço antigo', async () => {
  const db = seedDb()
  db.estoque_lotes.push({ id: 'lote-a', workspace_id: WORKSPACE_A, quantity: 2, item_id: 'item-a', unit_price: 4.99 })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  const res = await handlers.estoque_entry({ item_id: 'item-a', lote_id: 'lote-a', quantity: 3, unit_price: 5.49, item_name: 'Leite' })
  assertEquals(res, 'Novo lote de 3 criado pra "Leite" a R$ 5.49/un.')
  const oldLote = db.estoque_lotes.find((l) => l.id === 'lote-a')
  assertEquals(oldLote?.quantity, 2)
  assertEquals(oldLote?.unit_price, 4.99)
  const newLote = db.estoque_lotes.find((l) => l.item_id === 'item-a' && l.id !== 'lote-a')
  assertEquals(newLote?.workspace_id, WORKSPACE_A)
  assertEquals(newLote?.quantity, 3)
  assertEquals(newLote?.unit_price, 5.49)
  assertEquals(db.estoque_movements.filter((m) => m.lote_id === newLote?.id).length, 1)
})

Deno.test('estoque_entry sem lote_id cria lote novo com unit_price', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  const res = await handlers.estoque_entry({ item_id: 'item-a', lote_id: null, quantity: 4, unit_price: 6.2, item_name: 'Leite' })
  assertEquals(res, 'Novo lote de 4 criado pra "Leite" a R$ 6.20/un.')
  const newLote = db.estoque_lotes.find((l) => l.item_id === 'item-a')
  assertEquals(newLote?.workspace_id, WORKSPACE_A)
  assertEquals(newLote?.unit_price, 6.2)
})

Deno.test('estoque_entry de item novo passa unit_price pra RPC, sem update separado no lote', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  const res = await handlers.estoque_entry({
    item_id: null,
    new_item: { name: 'Leite', ean: null, brand_id: null, category_id: null, unit: 'un', product_catalog_id: null, source: 'manual', off_nutrition: null },
    lote_id: null, quantity: 6, unit_price: 5.49, expiration_date: null, notes: null,
  })
  assertEquals(res, 'Item "Leite" criado com 6 Unidade a R$ 5.49/un.')
  assertEquals(fake.rpcCalls.length, 1)
  assertEquals(fake.rpcCalls[0].name, 'upsert_estoque_item_with_lote')
  assertEquals(fake.rpcCalls[0].args.p_workspace_id, WORKSPACE_A)
  assertEquals(fake.rpcCalls[0].args.p_unit_price, 5.49)
  assertEquals(fake.calls.filter((c) => c.table === 'estoque_lotes' && c.op === 'update').length, 0)
})

// ---- F-03: insert de payload cru (incluindo workspace_id do chamador) ----

Deno.test('F-03 create_category ignora workspace_id vindo do payload e usa o do chamador', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await handlers.create_category({ workspace_id: WORKSPACE_B, name: 'Forjada', type: 'expense' })
  const created = db.categories.find((c) => c.name === 'Forjada')
  assertEquals(created?.workspace_id, WORKSPACE_A)
})

Deno.test('F-03 create_tag ignora workspace_id vindo do payload', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await handlers.create_tag({ workspace_id: WORKSPACE_B, name: 'Forjada' })
  const created = db.tags.find((t) => t.name === 'Forjada')
  assertEquals(created?.workspace_id, WORKSPACE_A)
})

Deno.test('F-03 create_subscription ignora workspace_id vindo do payload', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await handlers.create_subscription({ workspace_id: WORKSPACE_B, name: 'Forjada' })
  const created = db.subscriptions.find((s) => s.name === 'Forjada')
  assertEquals(created?.workspace_id, WORKSPACE_A)
})

// ---- F-04: rename/delete de categoria/tag sem filtro de workspace_id ----

Deno.test('F-04 rename_category/delete_category rejeitam categoria de outro workspace', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.rename_category({ category_id: 'cat-b', new_name: 'Hackeada' }))
  assertEquals(db.categories[0].name, 'Mercado')

  await handlers.delete_category({ category_id: 'cat-b', name: 'Mercado' })
  assertEquals(db.categories.length, 1)

  await assertRejects(() => handlers.delete_category({ category_id: 'cat-b', name: 'Mercado', hide: true }))
})

Deno.test('rename/delete de categoria padrão pelo Cato vira personalização do workspace, sem tocar na global', async () => {
  const db: any = seedDb()
  db.categories.push({ id: 'cat-global', workspace_id: null, system_key: null, name: 'Alimentação' })
  db.categories.push({ id: 'cat-sys', workspace_id: null, system_key: 'transfer_out', name: 'Transferência' })
  db.category_overrides = []
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await handlers.rename_category({ category_id: 'cat-global', new_name: 'Comida' })
  assertEquals(db.categories.find((c: any) => c.id === 'cat-global').name, 'Alimentação')
  assertEquals(db.category_overrides[0].workspace_id, WORKSPACE_A)
  assertEquals(db.category_overrides[0].name, 'Comida')

  assertEquals(await handlers.delete_category({ category_id: 'cat-global', name: 'Comida', hide: true }), 'Categoria "Comida" ocultada neste espaço.')
  assertEquals(db.categories.some((c: any) => c.id === 'cat-global'), true) // não apagou a global
  assertEquals(typeof db.category_overrides[0].hidden_at, 'string')

  await assertRejects(() => handlers.rename_category({ category_id: 'cat-sys', new_name: 'Pix' }))
})

Deno.test('F-04 rename_tag/delete_tag rejeitam tag de outro workspace', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await handlers.rename_tag({ tag_id: 'tag-b', new_name: 'Hackeada' })
  assertEquals(db.tags[0].name, 'Casa')

  await handlers.delete_tag({ tag_id: 'tag-b', name: 'Casa' })
  assertEquals(db.tags.length, 1)
})

// ---- Extras encontrados na auditoria dos 14 handlers (P2 do plano) ----

Deno.test('create_transaction rejeita account_id de outro workspace', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.create_transaction({ type: 'expense', amount: 10, date: '2026-09-14', merchant_name: 'x', account_id: 'acc-b' }))
})

Deno.test('create_transaction rejeita credit_card_id de outro workspace', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.create_transaction({ type: 'expense', amount: 10, date: '2026-09-14', merchant_name: 'x', credit_card_id: 'card-b' }))
})

Deno.test('estoque_consumption rejeita item_id de outro workspace (RPC pula is_workspace_member com service_role)', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.estoque_consumption({ item_id: 'item-b', quantity: 1, notes: null }))
})

Deno.test('create_rule do Cato grava no workspace do chamador (ignora workspace do payload) e aplica a regra', async () => {
  const db: any = seedDb()
  db.categorization_rules = []
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  const msg = await handlers.create_rule({
    workspace_id: WORKSPACE_B, match_type: 'contains', terms: ['UBER'], tx_type: 'expense',
    min_amount: null, max_amount: null, category_id: 'cat-x', tag_ids: [],
  })
  assertEquals(db.categorization_rules.length, 1)
  assertEquals(db.categorization_rules[0].workspace_id, WORKSPACE_A)
  assertEquals(db.categorization_rules[0].origin, 'cato')
  assertEquals(fake.rpcCalls[0].name, 'apply_categorization_rules')
  assertEquals(fake.rpcCalls[0].args.p_workspace_id, WORKSPACE_A)
  assertEquals(msg, 'Regra criada.')
})

// ---- Hora da compra (Data de Lançamento) ----

Deno.test('purchaseTimestamps: hora local ganha fuso de Brasília e vira created_at', () => {
  assertEquals(purchaseTimestamps('2026-09-27T12:44:00'), { date: '2026-09-27T12:44:00-03:00', createdAt: '2026-09-27T12:44:00-03:00' })
  assertEquals(purchaseTimestamps('2026-09-27T01:05'), { date: '2026-09-27T01:05:00-03:00', createdAt: '2026-09-27T01:05:00-03:00' })
  assertEquals(purchaseTimestamps('2026-09-27 08:30:15'), { date: '2026-09-27T08:30:15-03:00', createdAt: '2026-09-27T08:30:15-03:00' })
})

Deno.test('purchaseTimestamps: fuso explícito mantido; só dia sem created_at', () => {
  assertEquals(purchaseTimestamps('2026-09-27T15:44:00Z'), { date: '2026-09-27T15:44:00Z', createdAt: '2026-09-27T15:44:00Z' })
  assertEquals(purchaseTimestamps('2026-09-27T12:44:00-03:00').createdAt, '2026-09-27T12:44:00-03:00')
  assertEquals(purchaseTimestamps('2026-09-27'), { date: '2026-09-27', createdAt: null })
  assertEquals(purchaseTimestamps(undefined), { date: '', createdAt: null })
})

Deno.test('create_transaction grava a hora da compra em created_at', async () => {
  const db = seedDb()
  db.accounts.push({ id: 'acc-a', workspace_id: WORKSPACE_A })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A, 'user-a', 'mcp')

  await handlers.create_transaction({ type: 'expense', amount: 10, date: '2026-09-27T11:18:00', merchant_name: 'Feira', account_id: 'acc-a' })
  // deno-lint-ignore no-explicit-any
  const rows = db.transactions as any[]
  const created = rows.find((t) => t.merchant_name === 'Feira')!
  assertEquals(created.created_at, '2026-09-27T11:18:00-03:00')
  assertEquals(created.date, '2026-09-27T11:18:00-03:00')
  assertEquals(created.source, 'mcp')

  await handlers.create_transaction({ type: 'expense', amount: 5, date: '2026-09-27', merchant_name: 'Sem hora', account_id: 'acc-a' })
  assertEquals('created_at' in rows.find((t) => t.merchant_name === 'Sem hora')!, false)
})

Deno.test('create_transaction grava due_date = dia da compra (com ou sem hora)', async () => {
  const db = seedDb()
  db.accounts.push({ id: 'acc-a', workspace_id: WORKSPACE_A })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A, 'user-a', 'mcp')

  await handlers.create_transaction({ type: 'expense', amount: 10, date: '2026-10-07T23:47:00', merchant_name: 'Com hora', account_id: 'acc-a' })
  await handlers.create_transaction({ type: 'expense', amount: 5, date: '2026-10-07', merchant_name: 'Só dia', account_id: 'acc-a' })
  // deno-lint-ignore no-explicit-any
  const rows = db.transactions as any[]
  assertEquals(rows.find((t) => t.merchant_name === 'Com hora')!.due_date, '2026-10-07')
  assertEquals(rows.find((t) => t.merchant_name === 'Só dia')!.due_date, '2026-10-07')
})

// ---- create_installment_purchase (mesma checagem de posse do create_transaction) ----

Deno.test('create_installment_purchase rejeita account_id de outro workspace', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.create_installment_purchase({
    type: 'expense', amount: 100, total_count: 3, start_number: 1, first_date: '2026-10-01',
    merchant_name: 'Loja', account_id: 'acc-b',
  }))
})

Deno.test('create_installment_purchase rejeita credit_card_id de outro workspace', async () => {
  const db = seedDb()
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.create_installment_purchase({
    type: 'expense', amount: 100, total_count: 3, start_number: 1, first_date: '2026-10-01',
    merchant_name: 'Loja', credit_card_id: 'card-b',
  }))
})

Deno.test('create_installment_purchase rejeita category_id de outro workspace', async () => {
  const db = seedDb()
  db.credit_cards.push({ id: 'card-a', workspace_id: WORKSPACE_A })
  ;(db as any).categories_resolved = [{ id: 'cat-b', workspace_id: WORKSPACE_B }]
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await assertRejects(() => handlers.create_installment_purchase({
    type: 'expense', amount: 100, total_count: 3, start_number: 1, first_date: '2026-10-01',
    merchant_name: 'Loja', credit_card_id: 'card-a', category_id: 'cat-b',
  }))
})

Deno.test('create_installment_purchase chama create_recurrence com o payload certo (kind installment)', async () => {
  const db = seedDb()
  db.credit_cards.push({ id: 'card-a', workspace_id: WORKSPACE_A })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A, 'user-a', 'mcp')

  const msg = await handlers.create_installment_purchase({
    type: 'expense', amount: 108.49, value_mode: 'parcel', total_count: 3, start_number: 1,
    first_date: '2026-09-30', merchant_name: 'PET LOVE*Or101373', notes: null,
    credit_card_id: 'card-a', category_id: null, tag_ids: [], done: true,
  })

  const call = fake.rpcCalls.find((c) => c.name === 'create_recurrence')
  assertEquals(call?.args.p, {
    workspace_id: WORKSPACE_A, kind: 'installment', origin: 'mcp', type: 'expense',
    account_id: undefined, credit_card_id: 'card-a', category_id: null,
    merchant_name: 'PET LOVE*Or101373', notes: null, tag_ids: [],
    amount: 108.49, value_mode: 'parcel', first_date: '2026-09-30', start_number: 1, total_count: 3, done: true,
    first_invoice_month: null, first_invoice_year: null,
  })
  assertEquals(msg.includes('3 parcelas'), true, msg)
})

Deno.test('create_installment_purchase repassa first_invoice_month/year quando a pessoa força a fatura da 1ª parcela', async () => {
  const db = seedDb()
  db.credit_cards.push({ id: 'card-a', workspace_id: WORKSPACE_A })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A, 'user-a', 'mcp')

  await handlers.create_installment_purchase({
    type: 'expense', amount: 108.49, value_mode: 'parcel', total_count: 3, start_number: 1,
    first_date: '2026-09-30', merchant_name: 'PET LOVE*Or101373', notes: null,
    credit_card_id: 'card-a', category_id: null, tag_ids: [], done: true,
    first_invoice_month: 12, first_invoice_year: 2026,
  })

  const call = fake.rpcCalls.find((c) => c.name === 'create_recurrence')
  assertEquals(call?.args.p.first_invoice_month, 12)
  assertEquals(call?.args.p.first_invoice_year, 2026)
})

// ---- Data de lançamento (created_at) = hora real da compra: parcelado,
// edição e leitura. Antes, parcela nascia com created_at = hora do cadastro
// e nenhuma tool lia nem editava o campo. ----

Deno.test('create_installment_purchase: hora em first_date vira created_at só da 1ª parcela; RPC recebe só o dia', async () => {
  const db = seedDb()
  db.credit_cards.push({ id: 'card-a', workspace_id: WORKSPACE_A })
  db.transactions.push(
    { id: 'tx-1', workspace_id: WORKSPACE_A, amount: 84.66, type: 'expense', invoice_id: null, created_at: 'agora', due_date: null } as any,
    { id: 'tx-2', workspace_id: WORKSPACE_A, amount: 84.65, type: 'expense', invoice_id: null, created_at: 'agora', due_date: null } as any,
  )
  const fake = makeFakeSupabase(db, { create_recurrence: () => ({ data: { recurrence_id: 'rec-1', transaction_ids: ['tx-1', 'tx-2'] }, error: null }) })
  const handlers = buildCommitHandlers(fake, WORKSPACE_A, 'user-a', 'mcp')

  await handlers.create_installment_purchase({
    type: 'expense', amount: 169.31, value_mode: 'total', total_count: 2, start_number: 1,
    first_date: '2026-10-09T18:13:00', merchant_name: 'Tiktok Shop', credit_card_id: 'card-a', tag_ids: [], done: true,
  })

  assertEquals(fake.rpcCalls.find((c) => c.name === 'create_recurrence')?.args.p.first_date, '2026-10-09')
  const rows = db.transactions as any[]
  assertEquals(rows.find((t) => t.id === 'tx-1').created_at, '2026-10-09T18:13:00-03:00')
  assertEquals(rows.find((t) => t.id === 'tx-1').due_date, '2026-10-09')
  assertEquals(rows.find((t) => t.id === 'tx-2').created_at, 'agora') // demais parcelas intactas
})

Deno.test('create_installment_purchase: só dia em first_date não mexe no created_at', async () => {
  const db = seedDb()
  db.credit_cards.push({ id: 'card-a', workspace_id: WORKSPACE_A })
  db.transactions.push({ id: 'tx-1', workspace_id: WORKSPACE_A, amount: 10, type: 'expense', invoice_id: null, created_at: 'agora' } as any)
  const fake = makeFakeSupabase(db, { create_recurrence: () => ({ data: { recurrence_id: 'rec-1', transaction_ids: ['tx-1'] }, error: null }) })
  const handlers = buildCommitHandlers(fake, WORKSPACE_A, 'user-a', 'mcp')

  await handlers.create_installment_purchase({
    type: 'expense', amount: 10, value_mode: 'parcel', total_count: 2, start_number: 1,
    first_date: '2026-10-09', merchant_name: 'Loja', credit_card_id: 'card-a', tag_ids: [], done: false,
  })

  assertEquals((db.transactions as any[]).find((t) => t.id === 'tx-1').created_at, 'agora')
})

Deno.test('propose_update_transaction: created_at (com hora) e due_date entram nas mudanças', async () => {
  const db = seedDb()
  db.transactions.push({ id: 'tx-a', workspace_id: WORKSPACE_A, merchant_name: 'Lojas Renner', amount: 59.94, date: '2026-10-09T00:00:00+00:00', type: 'expense', invoice_id: null } as any)
  const executors = buildToolExecutors(makeFakeSupabase(db), WORKSPACE_A, null)

  const result = await executors.propose_update_transaction({ transaction_id: 'tx-a', created_at: '2026-10-09T19:02:00', due_date: '2026-10-09' })
  assertEquals(result.payload.changes, { due_date: '2026-10-09', created_at: '2026-10-09T19:02:00-03:00' })
})

Deno.test('propose_update_transaction: created_at só com dia ou due_date mal formatado dão erro', async () => {
  const db = seedDb()
  db.transactions.push({ id: 'tx-a', workspace_id: WORKSPACE_A, merchant_name: 'X', amount: 1, date: '2026-10-09T00:00:00+00:00', type: 'expense', invoice_id: null } as any)
  const executors = buildToolExecutors(makeFakeSupabase(db), WORKSPACE_A, null)

  assertEquals(typeof (await executors.propose_update_transaction({ transaction_id: 'tx-a', created_at: '2026-10-09' })).error, 'string')
  assertEquals(typeof (await executors.propose_update_transaction({ transaction_id: 'tx-a', due_date: '09/10/2026' })).error, 'string')
})

Deno.test('propose_update_transaction: tag_names substitui as tags; nome inexistente dá erro', async () => {
  const db = seedDb() as any
  db.tags.push({ id: 'tag-a1', workspace_id: WORKSPACE_A, name: 'Pet' }, { id: 'tag-a2', workspace_id: WORKSPACE_A, name: 'eletrônicos' })
  db.transactions.push({ id: 'tx-a', workspace_id: WORKSPACE_A, merchant_name: 'SONDA', amount: 49.9, date: '2026-09-28T00:00:00+00:00', type: 'expense', invoice_id: null })
  const executors = buildToolExecutors(makeFakeSupabase(db), WORKSPACE_A, null)

  const ok = await executors.propose_update_transaction({ transaction_id: 'tx-a', tag_names: ['pet'] })
  assertEquals(ok.payload, { transaction_id: 'tx-a', changes: {}, tag_ids: ['tag-a1'] })
  const clear = await executors.propose_update_transaction({ transaction_id: 'tx-a', tag_names: [] })
  assertEquals(clear.payload.tag_ids, [])
  // tag de outro workspace não resolve
  assertEquals(typeof (await executors.propose_update_transaction({ transaction_id: 'tx-a', tag_names: ['Casa'] })).error, 'string')
})

Deno.test('update_transaction: tag_ids troca o conjunto em transaction_tags sem mexer na transação', async () => {
  const db = seedDb() as any
  db.transactions.push({ id: 'tx-a', workspace_id: WORKSPACE_A, amount: 49.9, type: 'expense', invoice_id: null })
  db.transaction_tags = [{ transaction_id: 'tx-a', tag_id: 'tag-a2' }, { transaction_id: 'tx-x', tag_id: 'tag-a2' }]
  const handlers = buildCommitHandlers(makeFakeSupabase(db), WORKSPACE_A)

  await handlers.update_transaction({ transaction_id: 'tx-a', changes: {}, tag_ids: ['tag-a1'] })
  assertEquals(db.transaction_tags.map((r: any) => `${r.transaction_id}:${r.tag_id}`).sort(), ['tx-a:tag-a1', 'tx-x:tag-a2'])

  await handlers.update_transaction({ transaction_id: 'tx-a', changes: {}, tag_ids: [] })
  assertEquals(db.transaction_tags.filter((r: any) => r.transaction_id === 'tx-a').length, 0)
  assertEquals(db.transactions.find((t: any) => t.id === 'tx-a').amount, 49.9)
})

Deno.test('propose_create_subscription: mensal grava day_of_month do vencimento; anual/semanal não', async () => {
  const db = seedDb()
  db.credit_cards.push({ id: 'card-a', workspace_id: WORKSPACE_A, name: 'Cartão Mercado Pago', archived: false } as any)
  const executors = buildToolExecutors(makeFakeSupabase(db), WORKSPACE_A, null)
  const base = { name: 'Claude', amount: 113.85, next_due_date: '2026-11-11', credit_card_name: 'Mercado Pago' }

  assertEquals((await executors.propose_create_subscription({ ...base, frequency: 'monthly' })).payload.day_of_month, 11)
  assertEquals((await executors.propose_create_subscription({ ...base, frequency: 'yearly' })).payload.day_of_month, null)
})

// ---- Fatura mostrada/confirmada antes de lançar (achado real: 2 parcelas
// caindo na mesma fatura por causa de âncora perto da borda do fechamento) ----

Deno.test('create_transaction com invoice_month/invoice_year chama get_or_create_invoice_for_card_period (não a por data)', async () => {
  const db = seedDb()
  db.credit_cards.push({ id: 'card-a', workspace_id: WORKSPACE_A })
  ;(db as any).invoices = [{ id: 'inv-nov', total_amount: 0 }]
  const fake = makeFakeSupabase(db, { get_or_create_invoice_for_card_period: () => ({ data: 'inv-nov', error: null }) })
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await handlers.create_transaction({
    type: 'expense', amount: 10, date: '2026-09-30', merchant_name: 'X',
    credit_card_id: 'card-a', invoice_month: 11, invoice_year: 2026,
  })

  assertEquals(fake.rpcCalls.some((c) => c.name === 'get_or_create_invoice_for_card_period' && c.args.p_month === 11 && c.args.p_year === 2026), true)
  assertEquals(fake.rpcCalls.some((c) => c.name === 'get_or_create_invoice_for_card'), false)
})

Deno.test('create_transaction sem invoice_month/invoice_year continua calculando pela data (comportamento de antes)', async () => {
  const db = seedDb()
  db.credit_cards.push({ id: 'card-a', workspace_id: WORKSPACE_A })
  const fake = makeFakeSupabase(db)
  const handlers = buildCommitHandlers(fake, WORKSPACE_A)

  await handlers.create_transaction({ type: 'expense', amount: 10, date: '2026-09-30', merchant_name: 'X', credit_card_id: 'card-a' })

  assertEquals(fake.rpcCalls.some((c) => c.name === 'get_or_create_invoice_for_card'), true)
  assertEquals(fake.rpcCalls.some((c) => c.name === 'get_or_create_invoice_for_card_period'), false)
})

// Simula compute_invoice_period_for_card devolvendo Nov/2026 pra qualquer data
// dentro do "mês calendário 9" e Dez/2026 pro mês 10 — o suficiente pra testar
// a prévia sem reimplementar o cálculo de fechamento aqui.
const periodRpc = (byMonth: Record<number, { m: number; y: number }>) => (args: any) => {
  const month = Number(String(args.p_date ?? args.p_anchor).slice(5, 7))
  const hit = byMonth[month]
  return { data: hit ? { out_month: hit.m, out_year: hit.y } : null, error: null }
}

Deno.test('propose_create_transaction: cartão mostra a fatura no resumo e no card', async () => {
  const db = seedDb()
  ;(db.credit_cards as any[]).push({ id: 'card-a', workspace_id: WORKSPACE_A, name: 'Cartão A', archived: false })
  ;(db as any).invoices = [{ id: 'inv-nov', credit_card_id: 'card-a', month: 11, year: 2026, due_date: '2026-11-05', status: 'open' }]
  const fake = makeFakeSupabase(db, { compute_invoice_period_for_card: periodRpc({ 9: { m: 11, y: 2026 } }) })
  const executors = buildToolExecutors(fake, WORKSPACE_A, null)

  const result = await executors.propose_create_transaction({
    type: 'expense', amount: 50, date: '2026-09-30', merchant_name: 'Loja', credit_card_name: 'Cartão A',
  })

  assertEquals(result.payload.invoice_month, 11)
  assertEquals(result.payload.invoice_year, 2026)
  // Data humanizada em pt-BR no texto (nunca ISO cru) — payload continua ISO.
  assertEquals(result.payload.date, '2026-09-30')
  assertEquals(result.summary.includes('30/09/2026'), true, result.summary)
  assertEquals(result.summary.includes('2026-09-30'), false, result.summary)
  // Fatura como link markdown clicável (Telegram converte pra <a href>, web
  // chat já renderiza markdown) + vencimento em pt-BR, não ISO.
  assertEquals(result.summary.includes('[nov/2026](https://my.usedomus.app/credit-cards/card-a/statement?month=11&year=2026)'), true, result.summary)
  assertEquals(result.summary.includes('vence 05/11/2026'), true, result.summary)
  assertEquals(result.card.items.some((i: any) => i.label === 'Data' && i.value === '30/09/2026'), true)
  assertEquals(result.card.items.some((i: any) => i.label === 'Fatura' && i.value.includes('nov/2026') && !i.value.includes('[')), true)
})

Deno.test('propose_create_installment_purchase: prévia anda fatura-a-fatura a partir da 1ª parcela (motor corrigido, nunca colide)', async () => {
  const db = seedDb()
  ;(db.credit_cards as any[]).push({ id: 'card-a', workspace_id: WORKSPACE_A, name: 'Cartão A', archived: false })
  // Simula a borda do fechamento dinâmico que gerou o bug real: a 1ª parcela
  // (09-30) calcula por data pra novembro/2026 — dali em diante a prévia
  // nunca mais chama a RPC de data, só anda +1 mês (motor não recalcula).
  const fake = makeFakeSupabase(db, {
    compute_invoice_period_for_card: periodRpc({ 9: { m: 11, y: 2026 } }),
  })
  const executors = buildToolExecutors(fake, WORKSPACE_A, null)

  const result = await executors.propose_create_installment_purchase({
    type: 'expense', amount: 108.49, total_count: 3, first_date: '2026-09-30', merchant_name: 'PET LOVE', credit_card_name: 'Cartão A',
  })

  assertEquals(result.card.items.some((i: any) => i.label === 'Faturas' && i.value.includes('nov/2026') && i.value.includes('dez/2026') && i.value.includes('jan/2027')), true, JSON.stringify(result.card.items))
  assertEquals(fake.rpcCalls.filter((c) => c.name === 'compute_invoice_period_for_card').length, 1)
  assertEquals(fake.rpcCalls.some((c) => c.name === 'recurrence_occurrence_date'), false)
})

Deno.test('propose_create_installment_purchase: start_number > 1 mostra a prévia a partir da parcela informada', async () => {
  const db = seedDb()
  ;(db.credit_cards as any[]).push({ id: 'card-a', workspace_id: WORKSPACE_A, name: 'Cartão A', archived: false })
  const fake = makeFakeSupabase(db, {
    compute_invoice_period_for_card: periodRpc({ 9: { m: 11, y: 2026 } }),
  })
  const executors = buildToolExecutors(fake, WORKSPACE_A, null)

  const result = await executors.propose_create_installment_purchase({
    type: 'expense', amount: 108.49, total_count: 12, start_number: 3, first_date: '2026-09-30', merchant_name: 'PET LOVE', credit_card_name: 'Cartão A',
  })

  const line = result.card.items.find((i: any) => i.label === 'Faturas')?.value
  assertEquals(line?.includes('3/12 → nov/2026'), true, line)
  assertEquals(line?.includes('4/12 → dez/2026'), true, line)
})

Deno.test('propose_create_installment_purchase: invoice_month/invoice_year força a fatura da 1ª parcela (não a data) e vai no payload', async () => {
  const db = seedDb()
  ;(db.credit_cards as any[]).push({ id: 'card-a', workspace_id: WORKSPACE_A, name: 'Cartão A', archived: false })
  // Sem nenhuma resposta pra compute_invoice_period_for_card — se o código
  // tentasse calcular pela data, o teste falharia (nenhuma fatura na prévia).
  const fake = makeFakeSupabase(db)
  const executors = buildToolExecutors(fake, WORKSPACE_A, null)

  const result = await executors.propose_create_installment_purchase({
    type: 'expense', amount: 108.49, total_count: 3, first_date: '2026-09-30', merchant_name: 'PET LOVE',
    credit_card_name: 'Cartão A', invoice_month: 12, invoice_year: 2026,
  })

  const line = result.card.items.find((i: any) => i.label === 'Faturas')?.value
  assertEquals(line, 'Parcelas: 1/3 → dez/2026 (escolhida) · 2/3 → jan/2027 · 3/3 → fev/2027', line)
  assertEquals(result.payload.first_invoice_month, 12)
  assertEquals(result.payload.first_invoice_year, 2026)
})
