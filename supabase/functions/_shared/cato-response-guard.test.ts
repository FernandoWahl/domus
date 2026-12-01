import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { CATO_TIMEOUT_TEXT, generateCatoResponseAI } from './cato-core.ts'
import { UNBACKED_CLAIM_FALLBACK } from './cato-claims.ts'

// IA simulada: cada chamada a chat/completions devolve a próxima mensagem da fila.
const ai = {
  workspaceId: 'w', provider: 'openrouter' as const, configured: () => true,
  routes: () => [{ provider: 'openrouter' as const, url: 'https://openrouter.test/api/v1/chat/completions', apiKey: 'k', models: ['m'] }],
}

const text = (content: string) => ({ role: 'assistant', content })
const toolCall = (name: string, args: Record<string, unknown>) => ({
  role: 'assistant', content: null,
  tool_calls: [{ id: `c_${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
})

async function withFakeAi(replies: any[], run: (requests: any[]) => Promise<void>) {
  const requests: any[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    requests.push(JSON.parse(String(init?.body)))
    const message = replies.shift() ?? text('(sem resposta na fila)')
    return new Response(JSON.stringify({ id: 'g', model: 'm', choices: [{ index: 0, message }] }), { status: 200 })
  }) as typeof fetch
  try {
    await run(requests)
  } finally {
    globalThis.fetch = realFetch
  }
}

const proposeExecutor = {
  propose_create_transaction: async () => ({ requires_confirmation: true, action: 'create_transaction', summary: 'Despesa R$ 171,76', payload: { amount: 171.76 } }),
}

Deno.test('caso real: "Transação registrada" sem ferramenta → aviso → modelo chama propose (botões)', async () => {
  await withFakeAi([
    text('Transação registrada.\n\n**Despesa:** R$ 171,76'),
    toolCall('propose_create_transaction', { amount: 171.76 }),
    text('Despesa de R$ 171,76 em Combustível. Confirma?'),
  ], async (requests) => {
    const r = await generateCatoResponseAI('sys', 'Pod lançar.', [], proposeExecutor, ai)
    assertEquals(r.pendingAction?.action, 'create_transaction')
    assertEquals(r.text, 'Despesa de R$ 171,76 em Combustível. Confirma?')
    assertStringIncludes(JSON.stringify(requests[1].messages), 'Aviso do sistema')
  })
})

Deno.test('modelo insiste que gravou sem gravar → resposta segura, nunca a falsa', async () => {
  await withFakeAi([
    text('Transação registrada.'),
    text('Pronto, lancei a despesa de R$ 171,76.'),
  ], async () => {
    const r = await generateCatoResponseAI('sys', 'Pod lançar.', [], proposeExecutor, ai)
    assertEquals(r.text, UNBACKED_CLAIM_FALLBACK)
    assertEquals(r.pendingAction, null)
  })
})

Deno.test('caso real: "Confirmo o lançamento?" em texto → aviso → propose gera os botões', async () => {
  await withFakeAi([
    text('A transação será lançada como despesa de R$ 171,76. Confirmo o lançamento?'),
    toolCall('propose_create_transaction', { amount: 171.76 }),
    text('Despesa de R$ 171,76. Confirma?'),
  ], async () => {
    const r = await generateCatoResponseAI('sys', [{ type: 'text', text: 'comprovante' }], [], proposeExecutor, ai)
    assertEquals(r.pendingAction?.action, 'create_transaction')
  })
})

Deno.test('resposta normal de consulta passa direto, sem rodada extra', async () => {
  await withFakeAi([text('Seu saldo no Nubank é R$ 1.200,00.')], async (requests) => {
    const r = await generateCatoResponseAI('sys', 'saldo?', [], {}, ai)
    assertEquals(r.text, 'Seu saldo no Nubank é R$ 1.200,00.')
    assertEquals(requests.length, 1)
  })
})

Deno.test('prazo esgotado: não chama a IA e avisa que nada foi gravado', async () => {
  await withFakeAi([text('não deveria ser chamada')], async (requests) => {
    const r = await generateCatoResponseAI('sys', 'oi', [], {}, ai, { deadline: Date.now() + 1_000 })
    assertEquals(r.text, CATO_TIMEOUT_TEXT)
    assertEquals(requests.length, 0)
  })
})
