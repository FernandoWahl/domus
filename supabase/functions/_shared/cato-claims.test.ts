import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { detectUnbackedReply, isWriteTool } from './cato-claims.ts'

const none = { calledTools: [] as string[], hasPendingAction: false }

Deno.test('isWriteTool: propose_* e as poucas que gravam direto', () => {
  assertEquals(isWriteTool('propose_create_transaction'), true)
  assertEquals(isWriteTool('add_shopping_items'), true)
  assertEquals(isWriteTool('save_memory'), true)
  assertEquals(isWriteTool('query_transactions'), false)
  assertEquals(isWriteTool('render_choices'), false)
})

Deno.test('claim: "Transação registrada" sem ferramenta de escrita (caso real do Telegram)', () => {
  const text = 'Transação registrada.\n\n**Despesa:** R$ 171,76\n**Categoria:** Combustível'
  assertEquals(detectUnbackedReply(text, none), 'claim')
})

Deno.test('claim: verbo na 1ª pessoa do passado', () => {
  assertEquals(detectUnbackedReply('Pronto, lancei a despesa de R$ 50 no Nubank.', none), 'claim')
  assertEquals(detectUnbackedReply('Registrei o gasto de hoje.', none), 'claim')
  assertEquals(detectUnbackedReply('A despesa foi registrada com sucesso!', none), 'claim')
  assertEquals(detectUnbackedReply('Apaguei a transação duplicada.', none), 'claim')
})

Deno.test('claim: só leitura no turno ainda conta como sem respaldo', () => {
  const ctx = { calledTools: ['query_transactions'], hasPendingAction: false }
  assertEquals(detectUnbackedReply('Lancei a despesa no cartão.', ctx), 'claim')
})

Deno.test('claim respaldado: escrita direta legítima (lista de compras, memória)', () => {
  assertEquals(detectUnbackedReply('Adicionei leite e pão na lista.', { calledTools: ['add_shopping_items'], hasPendingAction: false }), null)
  assertEquals(detectUnbackedReply('Salvei isso na memória.', { calledTools: ['save_memory'], hasPendingAction: false }), null)
})

Deno.test('não é claim: consulta que fala de transações registradas pelo usuário', () => {
  assertEquals(detectUnbackedReply('Você registrou 3 despesas hoje, somando R$ 120,00.', none), null)
  assertEquals(detectUnbackedReply('A última transação registrada foi no posto, R$ 171,76.', none), null)
  assertEquals(detectUnbackedReply('Seu saldo no Nubank é R$ 1.200,00.', none), null)
})

Deno.test('ask: pede confirmação em texto sem propose_* (caso real do Telegram)', () => {
  const text = 'Registrei os dados do comprovante. A transação será lançada como despesa de R$ 171,76 na categoria Combustível.\n\nConfirmo o lançamento?'
  assertEquals(detectUnbackedReply(text, none), 'ask')
  assertEquals(detectUnbackedReply('Quer que eu registre essa despesa de R$ 30?', none), 'ask')
  assertEquals(detectUnbackedReply('Posso lançar no cartão Mercado Pago?', none), 'ask')
})

Deno.test('ask respaldado: houve propose_* (botões gerados)', () => {
  const text = 'Despesa de R$ 171,76 em Combustível no Mercado Pago. Confirma?'
  assertEquals(detectUnbackedReply(text, { calledTools: ['propose_create_transaction'], hasPendingAction: true }), null)
})

Deno.test('não é ask: pergunta de dado faltante ou de esclarecimento', () => {
  assertEquals(detectUnbackedReply('Foi no cartão ou na conta?', none), null)
  assertEquals(detectUnbackedReply('Qual foi o valor?', none), null)
  assertEquals(detectUnbackedReply('Quer ver os gastos de novembro também?', none), null)
})
