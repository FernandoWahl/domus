import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  buildAiPrompt, dedupeKey, mergeParsed, needsAi, parseAiResponse, parseBankNotification, parseBrl, safePostedAt,
  isSamePurchase, suggestTargets, transactionAmounts, type ParsedNotification,
} from './bank-notification-parser.ts'

const parse = (text: string, title = '') => parseBankNotification({ title, text })

Deno.test('parseBrl entende milhar, centavos e lixo', () => {
  assertEquals(parseBrl('1.234,56'), 1234.56)
  assertEquals(parseBrl('50'), 50)
  assertEquals(parseBrl('45,90'), 45.9)
  assertEquals(Number.isNaN(parseBrl('abc')), true)
})

Deno.test('compra no cartão (estilo Nubank): valor, estabelecimento, saída', () => {
  const p = parse('Compra de R$ 45,90 APROVADA em PADARIA SANTA CLARA', 'Compra aprovada')
  assertEquals(p?.amount, 45.9)
  assertEquals(p?.direction, 'out')
  assertEquals(p?.kind, 'card_purchase')
  assertEquals(p?.merchant, 'PADARIA SANTA CLARA')
})

Deno.test('compra com final do cartão (estilo Itaú)', () => {
  const p = parse('Compra aprovada no seu cartão final 1234 de R$ 1.120,00 em MERCADO XYZ', 'Itaú')
  assertEquals(p?.amount, 1120)
  assertEquals(p?.cardLast4, '1234')
  assertEquals(p?.merchant, 'MERCADO XYZ')
})

Deno.test('Pix recebido: entrada e quem enviou', () => {
  const p = parse('Você recebeu um Pix de R$ 200,00 de João Silva', 'Pix recebido')
  assertEquals(p?.direction, 'in')
  assertEquals(p?.kind, 'pix_in')
  assertEquals(p?.merchant, 'João Silva')
  assertEquals(p?.amount, 200)
})

Deno.test('Pix enviado: saída e destinatário', () => {
  const p = parse('Pix enviado: você transferiu R$ 50,00 para Maria Souza às 10:32')
  assertEquals(p?.direction, 'out')
  assertEquals(p?.kind, 'pix_out')
  assertEquals(p?.merchant, 'Maria Souza')
})

Deno.test('estorno é entrada mesmo falando em compra', () => {
  const p = parse('Compra estornada: R$ 30,00 devolvidos na sua conta')
  assertEquals(p?.direction, 'in')
})

Deno.test('saldo/limite sozinhos não são transação; saldo depois da compra é ignorado', () => {
  assertEquals(parse('Seu saldo é R$ 1.200,00'), null)
  assertEquals(parse('Limite disponível: R$ 3.500,00'), null)
  assertEquals(transactionAmounts('Compra de R$ 20,00 aprovada. Limite disponível R$ 3.480,00'), [20])
})

Deno.test('propaganda com valor, código e texto sem R$ viram null', () => {
  assertEquals(parse('Ganhe até R$ 50 de cashback nas compras'), null)
  assertEquals(parse('Oferta: empréstimo pré-aprovado de R$ 5.000,00'), null)
  assertEquals(parse('Seu código de verificação é 123456'), null)
  assertEquals(parse(''), null)
})

Deno.test('valor sem centavos e milhar com ponto', () => {
  assertEquals(parse('Pagamento de R$ 1.234 realizado')?.amount, 1234)
  assertEquals(parse('Pagamento de R$ 12 realizado')?.amount, 12)
})

Deno.test('needsAi: sem direção ou sem estabelecimento pede IA; completo não', () => {
  assertEquals(needsAi(parse('Movimentação de R$ 10,00')!), true)
  assertEquals(needsAi(parse('Compra de R$ 45,90 APROVADA em PADARIA SANTA CLARA')!), false)
})

Deno.test('parseAiResponse aceita JSON válido e rejeita valor inventado', () => {
  const text = 'Compra de R$ 45,90 em PADARIA'
  const ok = parseAiResponse('```json\n{"is_transaction":true,"amount":45.9,"direction":"out","kind":"card_purchase","merchant":"PADARIA","card_last4":null}\n```', text)
  assertEquals((ok as ParsedNotification).merchant, 'PADARIA')
  assertEquals(parseAiResponse('{"is_transaction":true,"amount":99,"direction":"out","kind":"other"}', text), null)
  assertEquals(parseAiResponse('{"is_transaction":false}', text), 'not_transaction')
  assertEquals(parseAiResponse('não é json', text), null)
  assertEquals(parseAiResponse(null, text), null)
})

Deno.test('parseAiResponse só aceita final de cartão que está no texto', () => {
  const text = 'Compra de R$ 10,00 em LOJA final 4321'
  const withReal = parseAiResponse('{"is_transaction":true,"amount":10,"direction":"out","kind":"card_purchase","card_last4":"4321"}', text) as ParsedNotification
  const invented = parseAiResponse('{"is_transaction":true,"amount":10,"direction":"out","kind":"card_purchase","card_last4":"9999"}', text) as ParsedNotification
  assertEquals(withReal.cardLast4, '4321')
  assertEquals(invented.cardLast4, null)
})

Deno.test('mergeParsed: regra tem prioridade, IA completa o que faltou', () => {
  const rules: ParsedNotification = { amount: 10, direction: null, kind: 'other', merchant: null, cardLast4: '1111' }
  const ai: ParsedNotification = { amount: 10, direction: 'out', kind: 'card_purchase', merchant: 'LOJA', cardLast4: '2222' }
  assertEquals(mergeParsed(rules, ai), { amount: 10, direction: 'out', kind: 'card_purchase', merchant: 'LOJA', cardLast4: '1111' })
})

Deno.test('buildAiPrompt traz o app e o texto', () => {
  const { user } = buildAiPrompt({ appLabel: 'Nubank', title: 'Compra', text: 'R$ 5,00 em X' })
  assertEquals(user.includes('Nubank') && user.includes('R$ 5,00 em X'), true)
})

const cards = [
  { id: 'c-nu', name: 'Roxinho', institution_name: 'Nubank', last_4_digits: ['1111'] },
  { id: 'c-itau', name: 'Itaú Black', institution_name: 'Itaú', last_4_digits: ['1234', '5678'] },
]
const accounts = [{ id: 'a-nu', name: 'Conta', institution_name: 'Nubank' }, { id: 'a-itau', name: 'CC', institution_name: 'Itaú' }]

Deno.test('suggestTargets: final do cartão manda; senão instituição; ambíguo não sugere', () => {
  const purchase = (cardLast4: string | null): ParsedNotification => ({ amount: 1, direction: 'out', kind: 'card_purchase', merchant: null, cardLast4 })
  assertEquals(suggestTargets(purchase('5678'), { package: 'x' }, cards, accounts), { accountId: null, creditCardId: 'c-itau' })
  assertEquals(suggestTargets(purchase(null), { appLabel: 'Nubank', package: 'com.nu.production' }, cards, accounts), { accountId: null, creditCardId: 'c-nu' })
  const pix: ParsedNotification = { amount: 1, direction: 'in', kind: 'pix_in', merchant: null, cardLast4: null }
  assertEquals(suggestTargets(pix, { appLabel: 'Itaú', package: 'com.itau' }, cards, accounts), { accountId: 'a-itau', creditCardId: null })
  assertEquals(suggestTargets(pix, { appLabel: 'WhatsApp', package: 'com.whatsapp' }, cards, accounts), { accountId: null, creditCardId: null })
  const dup = [...cards, { id: 'c-nu2', name: 'Outro', institution_name: 'Nubank', last_4_digits: [] }]
  assertEquals(suggestTargets(purchase(null), { appLabel: 'Nubank', package: 'x' }, dup, accounts), { accountId: null, creditCardId: null })
})

Deno.test('dedupeKey é estável e muda com a hora ou o texto', async () => {
  const a = await dedupeKey('p', 1000, 'Compra  R$ 1')
  assertEquals(a, await dedupeKey('p', 1000, 'compra r$ 1'))
  assertEquals(a === (await dedupeKey('p', 1001, 'Compra R$ 1')), false)
  assertEquals(a === (await dedupeKey('p', 1000, 'Compra R$ 2')), false)
})

Deno.test('safePostedAt: futuro e inválido viram agora', () => {
  assertEquals(safePostedAt(5000, 10_000), 5000)
  assertEquals(safePostedAt(10_000 + 6 * 60_000, 10_000), 10_000)
  assertEquals(safePostedAt('x', 10_000), 10_000)
  assertEquals(safePostedAt(0, 10_000), 10_000)
})

// Capturas reais do Mercado Pago (+ carteira) do aparelho.
Deno.test('Mercado Pago: "Você pagou R$ X a LOJA" é compra no cartão com estabelecimento', () => {
  const p = parse('O valor vai entrar na próxima fatura do seu Cartão Mercado Pago.', 'Você pagou R$ 27,10 a PADARIA SANTA CLARA')
  assertEquals(p, { amount: 27.1, direction: 'out', kind: 'card_purchase', merchant: 'PADARIA SANTA CLARA', cardLast4: null })
})

Deno.test('Mercado Pago: cashback e limite acabando são descartados', () => {
  assertEquals(parse('Continue usando seu Cartão de Crédito Mercado Pago para ganhar mais.', 'Você ganhou R$ 0,14 de cashback'), null)
  assertEquals(parse('Você pode usar o crédito emergencial do seu cartão de crédito quando precisar.', 'Seu limite está acabando'), null)
})

Deno.test('carteira: título é o estabelecimento e "R$ X com Cartão" é saída', () => {
  const p = parse('R$ 27,10 com Cartão Mercado Pago', 'PADARIA SANTA CLARA')
  assertEquals(p?.merchant, 'PADARIA SANTA CLARA')
  assertEquals(p?.direction, 'out')
  assertEquals(p?.kind, 'card_purchase')
  assertEquals(p?.amount, 27.1)
  assertEquals(needsAi(p!), false)
})

Deno.test('carteira: título com valor não vira estabelecimento', () => {
  assertEquals(parse('R$ 27,10 com Cartão Mercado Pago', 'Pagamento de R$ 27,10')?.merchant, null)
})

Deno.test('isSamePurchase: mesmo valor, lugar (sem caixa) e janela de 10 min', () => {
  const t = Date.parse('2026-10-03T20:00:00Z')
  const existing = { amount: '27.10', merchant: 'Padaria Santa Clara', posted_at: '2026-10-03T20:03:00Z' }
  assertEquals(isSamePurchase(existing, { amount: 27.1, merchant: 'PADARIA  SANTA CLARA' }, t), true)
  assertEquals(isSamePurchase(existing, { amount: 27.1, merchant: 'PADARIA SANTA CLARA' }, t + 14 * 60_000), false)
  assertEquals(isSamePurchase(existing, { amount: 27.2, merchant: 'PADARIA SANTA CLARA' }, t), false)
  assertEquals(isSamePurchase(existing, { amount: 27.1, merchant: 'OUTRA LOJA' }, t), false)
})

Deno.test('isSamePurchase: sem estabelecimento num dos lados não afirma duplicidade', () => {
  const t = Date.parse('2026-10-03T20:00:00Z')
  const noMerchant = { amount: 5, merchant: null, posted_at: '2026-10-03T20:00:00Z' }
  assertEquals(isSamePurchase(noMerchant, { amount: 5, merchant: null }, t), false)
  assertEquals(isSamePurchase(noMerchant, { amount: 5, merchant: 'CAFE' }, t), false)
})
