// Rodar: deno test tests/unit/transactionSuggestions.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  escapeLike, MAX_SUGGESTIONS, normalizeKey, rankSuggestions, type HistoryRow,
} from '../../src/lib/transactionSuggestions.ts'

const row = (merchant_name: string | null, over: Partial<HistoryRow> = {}): HistoryRow => ({
  merchant_name, category_id: null, amount: 10, date: '2026-10-01', ...over,
})

Deno.test('normalizeKey ignora acento, caixa e espaços repetidos', () => {
  assertEquals(normalizeKey('  Padária   SANTA  Clara '), 'padaria santa clara')
  assertEquals(normalizeKey(null), '')
})

Deno.test('escapeLike deixa %, _ e \\ como texto literal', () => {
  assertEquals(escapeLike('50%_off\\'), '50\\%\\_off\\\\')
})

Deno.test('rankSuggestions: texto curto não sugere nada', () => {
  assertEquals(rankSuggestions([row('Mercado')], 'm'), [])
  assertEquals(rankSuggestions([row('Mercado')], ' '), [])
})

Deno.test('rankSuggestions agrupa nomes iguais ignorando acento e caixa e conta o uso', () => {
  const result = rankSuggestions([row('Padaria Santa Clara'), row('PADARIA SANTA CLARA'), row('Padária Santa Clara')], 'padaria')
  assertEquals(result.length, 1)
  assertEquals(result[0].name, 'Padaria Santa Clara') // nome do uso mais recente
  assertEquals(result[0].count, 3)
})

Deno.test('rankSuggestions: quem começa com o texto vem antes de quem só contém', () => {
  const result = rankSuggestions([
    row('Pão da Padaria'), row('Pão da Padaria'), row('Pão da Padaria'),
    row('Padaria Santa Clara'),
  ], 'pad')
  assertEquals(result.map((s) => s.name), ['Padaria Santa Clara', 'Pão da Padaria'])
})

Deno.test('rankSuggestions: depois do início, mais usados primeiro; empate fica o mais recente', () => {
  const result = rankSuggestions([
    row('Uber Trip'), // mais recente, 1 uso
    row('Uber Eats'), row('Uber Eats'),
    row('Uber Flash'), // mais antigo, 1 uso
  ], 'uber')
  assertEquals(result.map((s) => s.name), ['Uber Eats', 'Uber Trip', 'Uber Flash'])
})

Deno.test('rankSuggestions: some a sugestão idêntica ao que já foi digitado', () => {
  assertEquals(rankSuggestions([row('Mercado'), row('Mercado Livre')], 'mercado').map((s) => s.name), ['Mercado Livre'])
  assertEquals(rankSuggestions([row('Mercado')], 'MERCADO'), [])
})

Deno.test('rankSuggestions: categoria vem da transação mais recente que tinha categoria', () => {
  const result = rankSuggestions([
    row('Sacolão', { category_id: null }), // mais recente, sem categoria
    row('Sacolão', { category_id: 'cat-feira' }),
    row('Sacolão', { category_id: 'cat-antiga' }),
  ], 'sacol')
  assertEquals(result[0].categoryId, 'cat-feira')
})

Deno.test('rankSuggestions: valor de referência é o da mais recente, sempre positivo', () => {
  const result = rankSuggestions([row('Farmácia', { amount: '-42.5' }), row('Farmácia', { amount: 10 })], 'farm')
  assertEquals(result[0].lastAmount, 42.5)
})

Deno.test('rankSuggestions ignora nome vazio/nulo e limita a quantidade', () => {
  const rows = [row(null), row('   '), ...Array.from({ length: 20 }, (_, i) => row(`Loja ${i}`))]
  const result = rankSuggestions(rows, 'loja')
  assertEquals(result.length, MAX_SUGGESTIONS)
  assertEquals(result.every((s) => s.name.startsWith('Loja')), true)
})
