// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/transactionFormShared.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { nextTick, ref } from 'vue'
import { argsOf, queries, resetSupabase, respond } from './fakes/supabase.ts'
import { setOverlayAbove } from './fakes/overlayHistory.ts'
import { withSetup } from './fakes/withSetup.ts'
import { useExplicitModalClose, useReceiptPicker, useRecurrenceEditScope } from '../../src/composables/useTransactionFormShared.ts'
import { useTransactionDetailLoader } from '../../src/composables/useTransactionDetailLoader.ts'

// O composable usa window (navegador); no Deno 2 não existe.
// deno-lint-ignore no-explicit-any
const g = globalThis as any
g.window ??= globalThis

const flush = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
}

const file = (name: string, type: string, size = 10) => ({ name, type, size }) as unknown as File

function picker(receiptUrl: string | null = null) {
  resetSupabase()
  const url = ref<string | null>(receiptUrl)
  const selectedFile = ref<File | null>(null)
  const errors: string[] = []
  const api = useReceiptPicker({ receiptUrl: () => url.value, selectedFile, onError: (m) => errors.push(m) })
  return { api, url, selectedFile, errors }
}

Deno.test('comprovante: aceita imagem/PDF e recusa formato e tamanho inválidos', () => {
  const { api, selectedFile, errors } = picker()
  const input = { files: [file('nota.png', 'image/png')], value: 'C:/nota.png' }
  api.onReceiptFileSelected({ target: input } as unknown as Event)
  assertEquals(selectedFile.value?.name, 'nota.png')

  const txt = { files: [file('nota.txt', 'text/plain')], value: 'C:/nota.txt' }
  api.onReceiptFileSelected({ target: txt } as unknown as Event)
  assertEquals(txt.value, '')
  assertEquals(selectedFile.value?.name, 'nota.png')

  const big = { files: [file('grande.pdf', 'application/pdf', 11 * 1024 * 1024)], value: 'x' }
  api.onReceiptFileSelected({ target: big } as unknown as Event)
  assertEquals(errors, [
    'Formato inválido. Envie uma imagem (JPG, PNG, WEBP) ou PDF.',
    'Arquivo muito grande. Tamanho máximo: 10MB.',
  ])
})

Deno.test('comprovante: input vazio limpa a seleção', () => {
  const { api, selectedFile } = picker()
  selectedFile.value = file('a.png', 'image/png')
  api.onReceiptFileSelected({ target: { files: [] } } as unknown as Event)
  assertEquals(selectedFile.value, null)
})

Deno.test('comprovante: soltar arquivo valida e encerra o arrastar', () => {
  const { api, selectedFile } = picker()
  api.isDraggingReceipt.value = true
  api.onReceiptDrop({ dataTransfer: { files: [file('ruim.exe', 'application/x-msdownload')] } } as unknown as DragEvent)
  assertEquals(api.isDraggingReceipt.value, false)
  assertEquals(selectedFile.value, null)

  api.onReceiptDrop({ dataTransfer: { files: [file('foto.webp', 'image/webp')] } } as unknown as DragEvent)
  assertEquals(selectedFile.value?.name, 'foto.webp')

  api.onReceiptDrop({ dataTransfer: null } as unknown as DragEvent)
  assertEquals(selectedFile.value?.name, 'foto.webp')
})

Deno.test('comprovante: limpar zera o arquivo e o input', () => {
  const { api, selectedFile } = picker()
  selectedFile.value = file('a.png', 'image/png')
  api.receiptFileInputRef.value = { value: 'C:/a.png' } as HTMLInputElement
  api.clearSelectedReceiptFile()
  assertEquals(selectedFile.value, null)
  assertEquals(api.receiptFileInputRef.value?.value, '')

  api.receiptFileInputRef.value = null
  api.clearSelectedReceiptFile()
})

Deno.test('comprovante salvo: gera URL assinada (5 min) e detecta PDF', async () => {
  const { api, url } = picker()
  respond((q) => (q.table === 'storage:receipts' ? { data: { signedUrl: `https://signed/${argsOf(q, 'createSignedUrl')[0]}` } } : undefined))
  assertEquals(api.receiptSignedUrl.value, null)

  url.value = 'ws/recibo.PDF'
  await flush()
  assertEquals(api.receiptSignedUrl.value, 'https://signed/ws/recibo.PDF')
  assertEquals(api.isReceiptPdf.value, true)
  assertEquals(argsOf(queries.at(-1)!, 'createSignedUrl'), ['ws/recibo.PDF', 300])

  url.value = 'ws/foto.png'
  await flush()
  assertEquals(api.isReceiptPdf.value, false)
})

Deno.test('comprovante salvo: erro ao assinar deixa sem prévia', async () => {
  const { api, url } = picker()
  respond((q) => (q.table === 'storage:receipts' ? { error: { message: 'negado' } } : undefined))
  url.value = 'ws/x.png'
  await flush()
  assertEquals(api.receiptSignedUrl.value, null)
})

Deno.test('fechar modal: Esc fecha, menos com modal por cima, já tratado ou fechado', () => {
  const isOpen = ref(true)
  let closed = 0
  const { result, unmount } = withSetup(() => useExplicitModalClose(isOpen, () => { closed++ }))
  result.ignoreDialogClose()
  assertEquals(closed, 0)

  const esc = (handledElsewhere = false) => {
    const ev = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' })
    if (handledElsewhere) ev.preventDefault()
    g.window.dispatchEvent(ev)
  }
  esc()
  assertEquals(closed, 1)

  g.window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }))
  esc(true)
  setOverlayAbove(true)
  esc()
  setOverlayAbove(false)
  isOpen.value = false
  esc()
  assertEquals(closed, 1)

  // Desmontado, o Esc não chega mais.
  isOpen.value = true
  unmount()
  esc()
  assertEquals(closed, 1)
})

Deno.test('escopo de edição de série: lê o tipo da recorrência e salva com o escopo escolhido', async () => {
  resetSupabase()
  respond((q) => (q.table === 'recurrences' ? { data: { kind: 'installment' } } : undefined))
  const recurrenceId = ref<string | null>(null)
  let submits = 0
  const s = useRecurrenceEditScope(() => recurrenceId.value, () => { submits++ })
  assertEquals(s.editingRecurrenceKind.value, null)

  recurrenceId.value = 'rec-1'
  await flush()
  assertEquals(s.editingRecurrenceKind.value, 'installment')
  assertEquals(argsOf(queries.at(-1)!, 'eq'), ['id', 'rec-1'])

  s.editScopeOpen.value = true
  s.onEditScopeChosen('forward')
  assertEquals(s.editScope.value, 'forward')
  assertEquals(s.editScopeOpen.value, false)
  assertEquals(submits, 1)

  resetSupabase()
  recurrenceId.value = 'rec-sumida'
  await flush()
  assertEquals(s.editingRecurrenceKind.value, null)
})

Deno.test('detalhe do lançamento: busca completa e abre; erro fecha e avisa', async () => {
  resetSupabase()
  const errors: string[] = []
  const d = useTransactionDetailLoader((m) => errors.push(m))
  respond((q) => (q.table === 'transactions' ? { data: { id: 't1', categories: { name: 'Mercado' } } } : undefined))
  const opening = d.openTransactionDetail('t1')
  assertEquals(d.showTransactionDetail.value, true)
  assertEquals(d.selectedTransactionDetail.value, null)
  await opening
  assertEquals(d.selectedTransactionDetail.value.id, 't1')
  assertEquals(argsOf(queries.at(-1)!, 'eq'), ['id', 't1'])

  resetSupabase()
  respond((q) => (q.table === 'transactions' ? { error: { message: 'sem acesso' } } : undefined))
  const originalError = console.error
  console.error = () => {}
  try {
    await d.openTransactionDetail('t2')
  } finally {
    console.error = originalError
  }
  assertEquals(d.showTransactionDetail.value, false)
  assertEquals(errors, ['Erro ao carregar detalhes da transação.'])
})
