// deno-lint-ignore-file no-explicit-any
// Rodar: deno test supabase/functions/_shared/cato-reimbursements.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  buildReimbursementCommitHandlers,
  buildReimbursementExecutors,
  closePreview,
  decodeBase64File,
  detectMime,
  isChatAttachmentPathOf,
  pickItems,
  REIMBURSEMENT_TOOL_DEFINITIONS,
  safeFileName,
  suggestDescription,
} from './cato-reimbursements.ts'
import { buildMcpTools } from './mcp-server.ts'
import { toolsForRole } from './cato-roles.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS = '11111111-1111-1111-1111-111111111111'
const OTHER = '99999999-9999-9999-9999-999999999999'
const PAY = '22222222-2222-2222-2222-222222222222'
const PAY_OTHER = '88888888-8888-8888-8888-888888888888'
const RV = '33333333-3333-3333-3333-333333333333'
const ACC = '44444444-4444-4444-4444-444444444444'
const NOW = () => new Date('2026-11-13T15:00:00Z')

const b64 = (bytes: number[] | string) => btoa(typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes))
const PDF_B64 = b64('%PDF-1.4 nota fiscal')
const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]

function seed() {
  return {
    payables: [
      { id: PAY, workspace_id: WS, creditor: 'Psicóloga', description: 'Terapia', closed_at: null },
      // Mesmo credor em outro espaço: nunca pode aparecer.
      { id: PAY_OTHER, workspace_id: OTHER, creditor: 'Psicóloga', description: null, closed_at: null },
    ],
    payable_items: [
      { id: 'i1', workspace_id: WS, payable_id: PAY, description: 'Sessão 1', amount: 300, due_date: '2026-10-03', payable_payments: [{ amount: 300 }], receivable_payable_items: null },
      { id: 'i2', workspace_id: WS, payable_id: PAY, description: 'Sessão 2', amount: 300, due_date: '2026-10-10', payable_payments: [{ amount: 300 }], receivable_payable_items: { receivable_id: 'old' } },
      { id: 'i3', workspace_id: WS, payable_id: PAY, description: 'Sessão 3', amount: 300, due_date: '2026-10-17', payable_payments: [{ amount: 300 }], receivable_payable_items: null },
      { id: 'i4', workspace_id: WS, payable_id: PAY, description: 'Sessão 4', amount: 300, due_date: '2026-11-07', payable_payments: [], receivable_payable_items: null },
    ],
    receivables: [
      { id: RV, workspace_id: WS, person: 'Unimed', description: 'Reembolso outubro', total_amount: 600, closed_at: null, close_reason: null, payable_id: PAY, receivable_payments: [{ amount: 200 }] },
      { id: 'rv-closed', workspace_id: WS, person: 'Unimed', description: 'Setembro', total_amount: 300, closed_at: '2026-10-01', close_reason: 'partial', written_off_amount: 90, payable_id: PAY, receivable_payments: [{ amount: 210 }] },
      { id: 'rv-other', workspace_id: OTHER, person: 'Unimed', description: 'Alheio', total_amount: 999, closed_at: null, close_reason: null, payable_id: null, receivable_payments: [] },
    ],
    accounts: [
      { id: ACC, workspace_id: WS, name: 'Nubank', archived: false },
      { id: 'acc-other', workspace_id: OTHER, name: 'Nubank', archived: false },
    ],
    finance_attachments: [] as any[],
  }
}

// ─── Arquivo ────────────────────────────────────────────────────────────────

Deno.test('tipo pelo conteúdo: PDF, JPEG, PNG, WEBP, HEIC; texto não', () => {
  const enc = (s: string) => new TextEncoder().encode(s)
  assertEquals(detectMime(enc('%PDF-1.7')), 'application/pdf')
  assertEquals(detectMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
  assertEquals(detectMime(new Uint8Array(PNG_BYTES)), 'image/png')
  assertEquals(detectMime(enc('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp')
  assertEquals(detectMime(enc('\0\0\0\x18ftypheic')), 'image/heic')
  assertEquals(detectMime(enc('olá mundo')), null)
})

Deno.test('base64: data URL, tamanho, inválido e tipo errado', () => {
  const ok = decodeBase64File(`data:application/pdf;base64,${PDF_B64}`)
  assert(!('error' in ok) && ok.mime === 'application/pdf')
  assertEquals(decodeBase64File(''), { error: 'Arquivo vazio.' })
  assertEquals(decodeBase64File('não é base64!'), { error: 'content_base64 inválido.' })
  assertEquals(decodeBase64File(b64('texto qualquer')), { error: 'Envie PDF ou imagem (JPG, PNG, WEBP, HEIC).' })
  assertEquals(decodeBase64File(PDF_B64, 5), { error: 'Arquivo maior que 0 MB.' })
})

Deno.test('nome do arquivo: só o último segmento, sem acento, extensão pelo tipo real', () => {
  assertEquals(safeFileName('../../NF Psicóloga.exe', 'application/pdf'), 'NF-Psicologa.pdf')
  assertEquals(safeFileName(undefined, 'image/png'), 'arquivo.png')
})

Deno.test('anexo do chat só vale dentro do espaço', () => {
  assert(isChatAttachmentPathOf(WS, `${WS}/abc-nf.pdf`))
  assert(!isChatAttachmentPathOf(WS, `${OTHER}/abc-nf.pdf`))
  assert(!isChatAttachmentPathOf(WS, `${WS}/../${OTHER}/x.pdf`))
  assert(!isChatAttachmentPathOf(WS, null))
})

// ─── Regras puras ───────────────────────────────────────────────────────────

Deno.test('itens do pedido: pagos sem pedido por padrão; indicados validados', () => {
  const items = [
    { id: 'a', description: null, amount: 300, due_date: '2026-10-03', paid: 300, requested: false },
    { id: 'b', description: null, amount: 300, due_date: '2026-10-10', paid: 300, requested: true },
    { id: 'c', description: null, amount: 300, due_date: '2026-11-07', paid: 0, requested: false },
  ]
  assertEquals(pickItems(items, undefined, false).items!.map((i) => i.id), ['a'])
  assertEquals(pickItems(items, undefined, true).items!.map((i) => i.id), ['a', 'c'])
  assertEquals(pickItems(items, ['c', 'c'], false).items!.map((i) => i.id), ['c'])
  assertEquals(pickItems(items, ['b'], false).error, 'Algum item já tem reembolso pedido.')
  assertEquals(pickItems(items, ['zzz'], false).error, 'Algum item não é desta dívida.')
  assertEquals(pickItems([items[1]], undefined, false).error, 'Todos os itens desta dívida já têm reembolso pedido.')
})

Deno.test('descrição sugerida e prévia do encerramento', () => {
  assertEquals(suggestDescription('Psicóloga', [{ due_date: '2026-10-03' }, { due_date: '2026-11-07' }]), 'Reembolso · Psicóloga · out–nov/2026')
  assertEquals(closePreview(300, 210, false), { reason: 'partial', writtenOff: 90 })
  assertEquals(closePreview(300, 0, false), { reason: 'written_off', writtenOff: 300 })
  assertEquals(closePreview(300, 100, true), { reason: 'cancelled', writtenOff: 0 })
})

// ─── Executores ─────────────────────────────────────────────────────────────

Deno.test('propose_request_reimbursement: só a dívida do espaço, itens pagos sem pedido', async () => {
  const fake = makeFakeSupabase(seed())
  const exec = buildReimbursementExecutors(fake, WS, 'cato', NOW)
  const r: any = await exec.propose_request_reimbursement({ creditor: 'psicó', payer: 'Unimed' })
  assertEquals(r.action, 'request_reimbursement')
  assertEquals(r.payload.payable_id, PAY)
  assertEquals(r.payload.item_ids, ['i1', 'i3'])
  assertEquals(r.payload.total, 600)
  assertEquals(r.payload.description, 'Reembolso · Psicóloga · out/2026')
  assert(fake.calls.filter((c) => c.table === 'payables').every((c) => c.filters.workspace_id === WS))
  assertEquals((await exec.propose_request_reimbursement({ creditor: 'Psicóloga' }) as any).error, 'Diga quem vai reembolsar (ex.: o plano de saúde).')
  assertEquals((await exec.propose_request_reimbursement({ payable_id: PAY_OTHER, payer: 'X' }) as any).error, 'Dívida não encontrada neste espaço.')
})

Deno.test('commit request_reimbursement confere o espaço antes do RPC', async () => {
  const fake = makeFakeSupabase(seed(), { create_reimbursement_request: () => ({ data: 'new-rv', error: null }) })
  const commits = buildReimbursementCommitHandlers(fake, WS, 'user-1')
  let err = ''
  try {
    await commits.request_reimbursement({ payable_id: PAY_OTHER, item_ids: ['x'], payer: 'Unimed', total: 10 })
  } catch (e) {
    err = (e as Error).message
  }
  assertEquals(err, 'Dívida não encontrada neste espaço.')
  assertEquals(fake.rpcCalls.length, 0)
  const msg = await commits.request_reimbursement({ payable_id: PAY, item_ids: ['i1'], payer: 'Unimed', total: 300, description: 'd' })
  assert(msg.includes('R$'), msg)
  assertEquals(fake.rpcCalls[0].name, 'create_reimbursement_request')
  assertEquals(fake.rpcCalls[0].args.p_item_ids, ['i1'])
})

Deno.test('propose_register_receivable_payment: conta do espaço, encerrar o resto só quando falta', async () => {
  const exec = buildReimbursementExecutors(makeFakeSupabase(seed()), WS, 'cato', NOW)
  const partial: any = await exec.propose_register_receivable_payment({ person: 'Unimed', amount: 210, account_name: 'nubank', close_rest: true })
  assertEquals(partial.payload, { receivable_id: RV, account_id: ACC, amount: 210, date: '2026-11-13', close_rest: true, notes: null })
  assert(partial.summary.includes('não pagos'), partial.summary)
  const full: any = await exec.propose_register_receivable_payment({ receivable_id: RV, amount: 400, account_name: 'Nubank', close_rest: true })
  assertEquals(full.payload.close_rest, false)
  assert(full.summary.includes('encerra como recebido'), full.summary)
  assertEquals((await exec.propose_register_receivable_payment({ receivable_id: 'rv-other', amount: 1, account_name: 'Nubank' }) as any).error, 'receivable_id inválido.')
  assertEquals((await exec.propose_register_receivable_payment({ person: 'Unimed', amount: 0, account_name: 'Nubank' }) as any).error, 'Valor recebido precisa ser maior que zero.')
})

Deno.test('propose_close / reopen: aberto e encerrado', async () => {
  const exec = buildReimbursementExecutors(makeFakeSupabase(seed()), WS, 'cato', NOW)
  const close: any = await exec.propose_close_receivable({ person: 'Unimed' })
  assertEquals(close.payload, { receivable_id: RV, cancel: false, notes: null })
  assert(/R\$\s400,00 não pagos/.test(close.summary), close.summary)
  const reopen: any = await exec.propose_reopen_receivable({ person: 'Unimed', description: 'setembro' })
  assertEquals(reopen.payload, { receivable_id: 'rv-closed' })
})

Deno.test('get_receivables: só do espaço, abertos por padrão, com origem e não pago', async () => {
  const rows = seed().receivables.map((r) => ({ ...r, finance_attachments: [{ count: 1 }], payables: r.payable_id ? { creditor: 'Psicóloga', description: null } : null, receivable_payable_items: [] }))
  const exec = buildReimbursementExecutors(makeFakeSupabase({ ...seed(), receivables: rows }), WS, 'cato', NOW)
  const open: any = await exec.get_receivables({})
  assertEquals(open.items.map((i: any) => i.id), [RV])
  assertEquals(open.open_total, 400)
  const all: any = await exec.get_receivables({ include_closed: true })
  assertEquals(all.items.length, 2)
  assertEquals(all.not_paid_total, 90)
  assertEquals(all.items.find((i: any) => i.id === 'rv-closed').status, 'recebido em parte (resto não pago)')
})

// ─── Anexo ──────────────────────────────────────────────────────────────────

Deno.test('MCP: anexar PDF em base64 na dívida grava no bucket e na tabela do espaço', async () => {
  const fake = makeFakeSupabase(seed())
  const exec = buildReimbursementExecutors(fake, WS, 'mcp', NOW)
  const r: any = await exec.propose_attach_finance_file({ creditor: 'Psicóloga', kind: 'invoice', item_description: 'Sessão 3', file_name: 'NF outubro.pdf', content_base64: PDF_B64 })
  assertEquals(r.action, 'attach_finance_file')
  assertEquals(r.payload.payable_item_id, 'i3')
  assertEquals(r.payload.file_name, 'NF-outubro.pdf')
  const msg = await buildReimbursementCommitHandlers(fake, WS, 'user-1').attach_finance_file(r.payload)
  assert(msg.includes('NF-outubro.pdf'), msg)
  const up = fake.storageCalls.find((c) => c.op === 'upload')!
  assertEquals(up.bucket, 'finance-documents')
  assert(String(up.path).startsWith(`${WS}/${PAY}/`), String(up.path))
  assertEquals(up.options.contentType, 'application/pdf')
  const row = fake.tables.finance_attachments[0]
  assertEquals([row.workspace_id, row.payable_id, row.payable_item_id, row.kind, row.created_by], [WS, PAY, 'i3', 'invoice', 'user-1'])
})

Deno.test('MCP: arquivo inválido é recusado antes de gravar', async () => {
  const exec = buildReimbursementExecutors(makeFakeSupabase(seed()), WS, 'mcp', NOW)
  assertEquals((await exec.propose_attach_finance_file({ creditor: 'Psicóloga', kind: 'invoice', content_base64: b64('oi') }) as any).error, 'Envie PDF ou imagem (JPG, PNG, WEBP, HEIC).')
  assertEquals((await exec.propose_attach_finance_file({ creditor: 'Psicóloga', kind: 'invoice' }) as any).error, 'Arquivo vazio.')
})

Deno.test('chat: arquivo vem do anexo da mensagem; sem anexo ou de outro espaço é recusado', async () => {
  const fake = makeFakeSupabase(seed())
  const exec = buildReimbursementExecutors(fake, WS, 'cato', NOW)
  const r: any = await exec.propose_attach_finance_file({ person: 'Unimed', kind: 'protocol', content_base64: PDF_B64 })
  assertEquals(r.payload.file, undefined) // no chat o base64 do modelo é ignorado
  assertEquals(r.payload.receivable_id, RV)
  const commits = buildReimbursementCommitHandlers(fake, WS, 'user-1')
  const fail = async (payload: any) => {
    try {
      await commits.attach_finance_file(payload)
      return ''
    } catch (e) {
      return (e as Error).message
    }
  }
  assertEquals(await fail(r.payload), 'Não recebi o arquivo. No chat, mande o arquivo junto com o pedido de anexar.')
  assertEquals(await fail({ ...r.payload, chat_attachment_path: `${OTHER}/x.pdf` }), 'Anexo do chat inválido.')

  await fake.storage.from('chat-attachments').upload(`${WS}/abc-protocolo.png`, new Uint8Array(PNG_BYTES))
  const msg = await commits.attach_finance_file({ ...r.payload, chat_attachment_path: `${WS}/abc-protocolo.png` })
  assert(msg.includes('Protocolo'), msg)
  const row = fake.tables.finance_attachments[0]
  assertEquals([row.receivable_id, row.mime_type, row.workspace_id], [RV, 'image/png', WS])
})

Deno.test('commit do anexo recusa destino de outro espaço', async () => {
  const commits = buildReimbursementCommitHandlers(makeFakeSupabase(seed()), WS, null)
  let err = ''
  try {
    await commits.attach_finance_file({ payable_id: PAY_OTHER, kind: 'invoice', file: { content_base64: PDF_B64 } })
  } catch (e) {
    err = (e as Error).message
  }
  assertEquals(err, 'Destino do anexo não encontrado neste espaço.')
})

// ─── MCP e papéis ───────────────────────────────────────────────────────────

Deno.test('MCP: nomes sem propose_, leituras liberadas pro Visualizador, escritas não', () => {
  const { tools } = buildMcpTools(REIMBURSEMENT_TOOL_DEFINITIONS as any)
  const names = tools.map((t) => t.name)
  for (const n of ['get_receivables', 'list_finance_attachments', 'request_reimbursement', 'register_receivable_payment', 'close_receivable', 'reopen_receivable', 'attach_finance_file']) {
    assert(names.includes(n), n)
  }
  assertEquals(tools.find((t) => t.name === 'attach_finance_file')!.annotations.readOnlyHint, false)
  const viewer = toolsForRole(REIMBURSEMENT_TOOL_DEFINITIONS as any, 'viewer').map((d: any) => d.function.name)
  assertEquals(viewer.sort(), ['get_receivables', 'list_finance_attachments'])
})
