// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/transactionListPage.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { nextTick, ref } from 'vue'
import { argsOf, has, queries, resetSupabase, respond } from './fakes/supabase.ts'
import { resetToasts, toasts } from './fakes/toast.ts'
import { edgeCalls, setEdgeFunction } from './fakes/edgeFunction.ts'
import { currentWorkspace } from './fakes/workspaceStore.ts'
import { setRoute } from './fakes/vueRouter.ts'
import {
  usePendingAiActions,
  useRouteDrivenModals,
  useTagQueryFilter,
  useTransactionRowActions,
} from '../../src/composables/useTransactionListPage.ts'

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- linhas de transação sem tipo
type Any = any

function setup() {
  resetSupabase()
  resetToasts()
  const log: string[] = []
  const actions = useTransactionRowActions({ closeToList: () => log.push('close'), refresh: () => log.push('refresh') })
  return { actions, log }
}

Deno.test('excluir: transação de série abre a escolha de escopo, sem modal de exclusão', () => {
  const { actions, log } = setup()
  actions.handleDelete({ id: 't1', recurrence_id: 'r1' })
  assertEquals(actions.recurrenceDelete.value.id, 't1')
  assertEquals(actions.deleteModal.value.show, false)
  assertEquals(log, ['close'])
})

Deno.test('excluir: avulsa abre o modal; fechar esconde', () => {
  const { actions } = setup()
  actions.handleDelete({ id: 't1' })
  assertEquals(actions.deleteModal.value, { show: true, loading: false, transaction: { id: 't1' } })
  actions.closeDeleteModal()
  assertEquals(actions.deleteModal.value.show, false)
})

Deno.test('excluir: sem transação selecionada não faz nada', async () => {
  const { actions } = setup()
  await actions.confirmDeleteTransaction()
  assertEquals(queries.length, 0)
})

Deno.test('excluir despesa de cartão: apaga e devolve o valor à fatura', async () => {
  const { actions, log } = setup()
  respond((q) => (q.table === 'invoices' && has(q, 'select') ? { data: { total_amount: 300 } } : undefined))
  actions.handleDelete({ id: 't1', type: 'expense', amount: 100, invoice_id: 'inv1' })
  await actions.confirmDeleteTransaction()

  const del = queries.find((q) => q.table === 'transactions' && has(q, 'delete'))!
  assertEquals(argsOf(del, 'eq'), ['id', 't1'])
  const upd = queries.find((q) => q.table === 'invoices' && has(q, 'update'))!
  assertEquals(argsOf(upd, 'update'), [{ total_amount: 200 }])
  assertEquals(toasts, [['success', 'Transação excluída com sucesso!']])
  assertEquals(actions.deleteModal.value.show, false)
  assertEquals(actions.deleteModal.value.loading, false)
  assertEquals(log.includes('refresh'), true)
})

Deno.test('excluir estorno de cartão: soma o valor na fatura', async () => {
  const { actions } = setup()
  respond((q) => (q.table === 'invoices' && has(q, 'select') ? { data: { total_amount: 300 } } : undefined))
  actions.handleDelete({ id: 't1', type: 'income', amount: 50, invoice_id: 'inv1' })
  await actions.confirmDeleteTransaction()
  const upd = queries.find((q) => q.table === 'invoices' && has(q, 'update'))!
  assertEquals(argsOf(upd, 'update'), [{ total_amount: 350 }])
})

Deno.test('excluir: fatura não encontrada não é atualizada', async () => {
  const { actions } = setup()
  actions.handleDelete({ id: 't1', type: 'expense', amount: 10, invoice_id: 'inv1' })
  await actions.confirmDeleteTransaction()
  assertEquals(queries.some((q) => q.table === 'invoices' && has(q, 'update')), false)
})

Deno.test('excluir: vínculo com outro registro (23503) mostra a mensagem própria', async () => {
  const { actions } = setup()
  respond((q) => (has(q, 'delete') ? { error: { code: '23503', message: 'fk' } } : undefined))
  actions.handleDelete({ id: 't1' })
  await actions.confirmDeleteTransaction()
  assertEquals(toasts[0][0], 'error')
  assertEquals(toasts[0][1].startsWith('Não é possível excluir'), true)
  assertEquals(actions.deleteModal.value.show, true)
  assertEquals(actions.deleteModal.value.loading, false)
})

Deno.test('excluir: outro erro mostra a mensagem do erro (ou a padrão)', async () => {
  const { actions } = setup()
  respond((q) => (has(q, 'delete') ? { error: { message: 'sem rede' } } : undefined))
  actions.handleDelete({ id: 't1' })
  await actions.confirmDeleteTransaction()
  assertEquals(toasts, [['error', 'sem rede']])

  resetToasts()
  resetSupabase()
  respond((q) => (has(q, 'delete') ? { error: {} } : undefined))
  await actions.confirmDeleteTransaction()
  assertEquals(toasts, [['error', 'Erro ao excluir transação.']])
})

Deno.test('duplicar: transferência não é suportada', () => {
  const { actions } = setup()
  actions.openDuplicateModal({ id: 't1', type: 'transfer' })
  assertEquals(toasts, [['warning', 'Duplicar transferências não é suportado.']])
  assertEquals(actions.duplicateModal.value.show, false)
})

Deno.test('duplicar: sem transação selecionada não faz nada', async () => {
  const { actions } = setup()
  await actions.confirmDuplicateTransaction()
  assertEquals(queries.length, 0)
})

Deno.test('duplicar despesa de conta: cópia pendente, sem fatura', async () => {
  const { actions, log } = setup()
  const tx = { id: 't1', type: 'expense', amount: 42, date: '2026-12-01', workspace_id: 'ws-1', account_id: 'a1', credit_card_id: null, category_id: 'c1', merchant_name: 'Mercado', notes: 'n', fees: undefined }
  actions.openDuplicateModal(tx)
  assertEquals(actions.duplicateModal.value.show, true)
  await actions.confirmDuplicateTransaction()

  const ins = queries.find((q) => has(q, 'insert'))!
  assertEquals(argsOf(ins, 'insert'), [{
    workspace_id: 'ws-1', account_id: 'a1', credit_card_id: null, category_id: 'c1', amount: 42, type: 'expense',
    date: '2026-12-01', merchant_name: 'Mercado', notes: 'n', fees: 0, invoice_id: null, done: false,
  }])
  assertEquals(queries.some((q) => q.table.startsWith('rpc:')), false)
  assertEquals(toasts, [['success', 'Transação duplicada com sucesso!']])
  assertEquals(actions.duplicateModal.value.show, false)
  assertEquals(log.includes('refresh'), true)
  actions.closeDuplicateModal()
  assertEquals(actions.duplicateModal.value.show, false)
})

Deno.test('duplicar despesa de cartão: busca (ou cria) a fatura da data', async () => {
  const { actions } = setup()
  respond((q) => (q.table === 'rpc:get_or_create_invoice_for_card' ? { data: 'inv-9' } : undefined))
  actions.openDuplicateModal({ id: 't1', type: 'expense', credit_card_id: 'card-1', date: '2026-12-05', fees: 2 })
  await actions.confirmDuplicateTransaction()
  const rpc = queries.find((q) => q.table === 'rpc:get_or_create_invoice_for_card')!
  assertEquals(argsOf(rpc, 'rpc'), [{ p_card_id: 'card-1', p_date: '2026-12-05' }])
  const ins = queries.find((q) => has(q, 'insert'))!
  assertEquals((argsOf(ins, 'insert')[0] as Any).invoice_id, 'inv-9')
  assertEquals((argsOf(ins, 'insert')[0] as Any).fees, 2)
})

Deno.test('duplicar: erro da fatura ou do insert mostra a mensagem', async () => {
  const { actions } = setup()
  respond((q) => (q.table.startsWith('rpc:') ? { error: new Error('sem fatura') } : undefined))
  actions.openDuplicateModal({ id: 't1', type: 'expense', credit_card_id: 'card-1' })
  await actions.confirmDuplicateTransaction()
  assertEquals(toasts, [['error', 'sem fatura']])
  assertEquals(actions.duplicateModal.value.loading, false)

  resetToasts()
  resetSupabase()
  respond((q) => (has(q, 'insert') ? { error: {} } : undefined))
  actions.openDuplicateModal({ id: 't2', type: 'income' })
  await actions.confirmDuplicateTransaction()
  assertEquals(toasts, [['error', 'Erro ao duplicar transação.']])
})

Deno.test('alterar valor: abre a calculadora e fechar limpa', () => {
  const { actions, log } = setup()
  actions.handleChangeValue({ id: 't1' })
  assertEquals(actions.showValueCalculator.value, true)
  assertEquals(actions.valueCalculatorTransaction.value.id, 't1')
  assertEquals(log, ['close'])
  actions.closeValueCalculator()
  assertEquals(actions.showValueCalculator.value, false)
  assertEquals(actions.valueCalculatorTransaction.value, null)
})

Deno.test('alterar valor: sem transação não grava', async () => {
  const { actions } = setup()
  await actions.confirmValueChange(10)
  assertEquals(queries.length, 0)
})

Deno.test('alterar valor: despesa grava o valor; transferência mantém o sinal', async () => {
  const { actions } = setup()
  actions.handleChangeValue({ id: 't1', type: 'expense', amount: 10 })
  await actions.confirmValueChange(25)
  assertEquals(argsOf(queries.at(-1)!, 'update'), [{ amount: 25 }])
  assertEquals(actions.showValueCalculator.value, false)

  actions.handleChangeValue({ id: 't2', type: 'transfer', amount: -10 })
  await actions.confirmValueChange(30)
  assertEquals(argsOf(queries.at(-1)!, 'update'), [{ amount: -30 }])

  actions.handleChangeValue({ id: 't3', type: 'transfer', amount: 0 })
  await actions.confirmValueChange(-7)
  assertEquals(argsOf(queries.at(-1)!, 'update'), [{ amount: 7 }])
})

Deno.test('alterar valor: erro mostra a mensagem (ou a padrão)', async () => {
  const { actions } = setup()
  respond((q) => (has(q, 'update') ? { error: { message: 'negado' } } : undefined))
  actions.handleChangeValue({ id: 't1', type: 'expense' })
  await actions.confirmValueChange(5)
  assertEquals(toasts, [['error', 'negado']])
  assertEquals(actions.showValueCalculator.value, true)

  resetToasts()
  resetSupabase()
  respond((q) => (has(q, 'update') ? { error: {} } : undefined))
  await actions.confirmValueChange(5)
  assertEquals(toasts, [['error', 'Erro ao atualizar valor.']])
})

Deno.test('IA em lote: categorizar pendentes chama a função e recarrega', async () => {
  resetToasts()
  currentWorkspace.value = { id: 'ws-1' }
  let refreshed = 0
  setEdgeFunction(() => Promise.resolve({ processed: 5, categorized: 3, byRules: 1, remaining: 2 }))
  const ai = usePendingAiActions(() => { refreshed++ })
  const pending = ai.handleCategorizePending()
  assertEquals(ai.categorizingPending.value, true)
  await pending
  assertEquals(edgeCalls, [['categorize-pending-transactions', { workspaceId: 'ws-1' }]])
  assertEquals(toasts, [['success', '1 por regras. 3 de 5 transações categorizadas por IA. 2 ainda pendentes.']])
  assertEquals(ai.categorizingPending.value, false)
  assertEquals(refreshed, 1)

  resetToasts()
  setEdgeFunction(() => Promise.resolve({ processed: 2, categorized: 2, remaining: 0 }))
  await ai.handleCategorizePending()
  assertEquals(toasts, [['success', '2 de 2 transações categorizadas por IA.']])
})

Deno.test('IA em lote: sugerir tags e erros', async () => {
  resetToasts()
  currentWorkspace.value = { id: 'ws-1' }
  const ai = usePendingAiActions(() => {})
  setEdgeFunction(() => Promise.resolve({ processed: 4, tagged: 1, remaining: 3 }))
  await ai.handleSuggestTagsPending()
  assertEquals(toasts, [['success', '1 de 4 transações receberam tags por IA. 3 ainda pendentes.']])

  resetToasts()
  setEdgeFunction(() => Promise.resolve({ processed: 1, tagged: 1, remaining: 0 }))
  await ai.handleSuggestTagsPending()
  assertEquals(toasts, [['success', '1 de 1 transações receberam tags por IA.']])

  resetToasts()
  setEdgeFunction(() => Promise.reject(new Error('IA fora')))
  await ai.handleSuggestTagsPending()
  await ai.handleCategorizePending()
  assertEquals(toasts, [['error', 'IA fora'], ['error', 'IA fora']])
  assertEquals(ai.suggestingTagsPending.value, false)

  resetToasts()
  setEdgeFunction(() => Promise.reject({}))
  await ai.handleSuggestTagsPending()
  await ai.handleCategorizePending()
  assertEquals(toasts, [['error', 'Erro ao sugerir tags.'], ['error', 'Erro ao categorizar pendentes.']])
})

Deno.test('IA em lote: sem espaço selecionado não chama nada', async () => {
  currentWorkspace.value = null
  setEdgeFunction(() => Promise.resolve({}))
  const ai = usePendingAiActions(() => {})
  await ai.handleCategorizePending()
  await ai.handleSuggestTagsPending()
  assertEquals(edgeCalls.length, 0)
  currentWorkspace.value = { id: 'ws-1' }
})

Deno.test('?tag= na URL seleciona as tags, avisa as que não existem e abre os filtros', async () => {
  resetToasts()
  setRoute({ path: '/transactions/expense', query: {} })
  const tags = ref([{ id: 't-casa', name: 'Casa' }, { id: 't-viagem', name: 'Viagem' }])
  const selectedTags = ref<string[]>([])
  let applied = 0
  useTagQueryFilter({ tags, selectedTags, onApplied: () => { applied++ } })

  setRoute({ path: '/transactions/expense', query: { tag: ['viagem', 'Casa', 'Sumida'] } })
  await nextTick()
  assertEquals([...selectedTags.value].sort(), ['t-casa', 't-viagem'])
  assertEquals(applied, 1)
  assertEquals(toasts, [['warning', 'As seguintes tags não foram encontradas: Sumida']])

  // Mesma URL de novo (ex.: troca de mês): não reaplica.
  tags.value = [...tags.value]
  await nextTick()
  assertEquals(applied, 1)

  // Tirou o ?tag= e voltou com a mesma seleção: processa, mas não muda nada.
  setRoute({ path: '/transactions/expense', query: {} })
  await nextTick()
  setRoute({ path: '/transactions/expense', query: { tag: 'Casa' } })
  await nextTick()
  assertEquals(selectedTags.value, ['t-casa'])
  assertEquals(applied, 2)
  setRoute({ path: '/transactions/expense', query: { tag: 'casa' } })
  await nextTick()
  assertEquals(applied, 2)
})

Deno.test('?tag= espera as tags carregarem e ignora valores que não são texto', async () => {
  setRoute({ path: '/x', query: { tag: 'Casa' } })
  const tags = ref<{ id: string; name: string }[]>([])
  const selectedTags = ref<string[]>([])
  useTagQueryFilter({ tags, selectedTags, onApplied: () => {} })
  assertEquals(selectedTags.value, [])
  tags.value = [{ id: 't-casa', name: 'Casa' }]
  await nextTick()
  assertEquals(selectedTags.value, ['t-casa'])

  resetToasts()
  setRoute({ path: '/x', query: { tag: [null as unknown as string] } })
  await nextTick()
  assertEquals(toasts, [])
})

function routeModals(enabled = true) {
  const state = {
    transactions: ref<Any[]>([{ id: 'a' }, { id: 'b' }]),
    selectedTransaction: ref<Any>(null),
    isDetailsModalOpen: ref(false),
    editingTransaction: ref<Any>(null),
    showTransactionModal: ref(false),
  }
  let id: string | undefined
  const api = useRouteDrivenModals({ transactionId: () => id, enabled: () => enabled, ...state })
  return { state, api, setId: (v: string | undefined) => { id = v } }
}

Deno.test('rota /:id abre o detalhe e /:id/edit abre a edição', async () => {
  setRoute({ path: '/transactions/expense', params: {} })
  const { state, setId } = routeModals()
  setId('a')
  setRoute({ path: '/transactions/expense/a', params: { id: 'a' } })
  await nextTick()
  assertEquals(state.isDetailsModalOpen.value, true)
  assertEquals(state.selectedTransaction.value.id, 'a')

  setRoute({ path: '/transactions/expense/a/edit', params: { id: 'a' } })
  await nextTick()
  assertEquals(state.isDetailsModalOpen.value, false)
  assertEquals(state.showTransactionModal.value, true)
  assertEquals(state.editingTransaction.value.id, 'a')

  // Voltou para a lista: fecha a edição que a rota abriu.
  setId(undefined)
  setRoute({ path: '/transactions/expense', params: {} })
  await nextTick()
  assertEquals(state.showTransactionModal.value, false)
  assertEquals(state.editingTransaction.value, null)
})

Deno.test('rota: modal aberto por botão não fecha quando a lista recarrega', async () => {
  setRoute({ path: '/transactions/expense', params: {} })
  const { state, api, setId } = routeModals()
  state.showTransactionModal.value = true
  state.transactions.value = [...state.transactions.value]
  await nextTick()
  assertEquals(state.showTransactionModal.value, true)

  // Edição aberta pela rota, depois salva pela tela (forget): a lista recarrega e o modal fica.
  setId('b')
  setRoute({ path: '/transactions/expense/b/edit', params: { id: 'b' } })
  await nextTick()
  api.forgetRouteModal()
  setId(undefined)
  setRoute({ path: '/transactions/expense', params: {} })
  await nextTick()
  assertEquals(state.showTransactionModal.value, true)
})

Deno.test('rota: id fora da lista espera; desligado (embutido) não mexe em nada', async () => {
  setRoute({ path: '/x', params: {} })
  const { state, setId } = routeModals()
  setId('zzz')
  setRoute({ path: '/x/zzz', params: { id: 'zzz' } })
  await nextTick()
  assertEquals(state.isDetailsModalOpen.value, false)
  state.transactions.value = [{ id: 'zzz' }]
  await nextTick()
  assertEquals(state.isDetailsModalOpen.value, true)

  const off = routeModals(false)
  off.setId('a')
  setRoute({ path: '/x/a', params: { id: 'a' } })
  await nextTick()
  assertEquals(off.state.isDetailsModalOpen.value, false)
})
