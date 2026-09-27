// Rodar: deno test supabase/functions/_shared/ai-categorize.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildCategorizePrompt, buildCategoryHints, categoryTypeLabel, normalizeMerchantKey, pickExamplesForBatch } from './ai-categorize.ts'

Deno.test('categoryTypeLabel: transferência pelo system_key, senão pelo tipo', () => {
  assertEquals(categoryTypeLabel({ type: 'expense', systemKey: 'transfer_out' }), 'transferência')
  assertEquals(categoryTypeLabel({ type: 'income', systemKey: null }), 'receita')
  assertEquals(categoryTypeLabel({ type: 'expense' }), 'despesa')
  assertEquals(categoryTypeLabel({ type: 'both' }), 'receita ou despesa')
  assertEquals(categoryTypeLabel({ type: 'estoque' }), null)
})

Deno.test('buildCategoryHints separa mesmo nome de tipos diferentes e junta repetidos do mesmo tipo', () => {
  const hints = buildCategoryHints([
    { name: 'Transferência', type: 'expense', system_key: 'transfer_out', ai_instructions: 'saída' },
    { name: 'Transferência', type: 'income', system_key: 'transfer_in', ai_instructions: 'entrada' },
    { name: 'Outros', type: 'expense', ai_instructions: null },
    { name: 'Outros', type: 'expense', ai_instructions: 'último recurso' },
  ])
  assertEquals(hints.length, 3)
  assertEquals(hints.find((h) => h.type === 'income')?.aiInstructions, 'entrada')
  assertEquals(hints.find((h) => h.name === 'Outros')?.aiInstructions, 'último recurso')
  assertEquals(hints.find((h) => h.systemKey === 'transfer_out')?.type, 'expense')
})

Deno.test('normalizeMerchantKey tira códigos, pontuação e prefixo de adquirente', () => {
  assertEquals(normalizeMerchantKey('NETFLIX.COM 0800123'), 'netflix com')
  assertEquals(normalizeMerchantKey('Netflix.com 0800987'), 'netflix com')
  assertEquals(normalizeMerchantKey('PG *SPOTIFY P1A2B3'), 'spotify')
  assertEquals(normalizeMerchantKey('IFD*RESTAURANTE BOM SABOR LTDA'), 'restaurante bom sabor')
  assertEquals(normalizeMerchantKey('Padaria São João'), 'padaria são joão')
  assertEquals(normalizeMerchantKey('12345'), '')
  assertEquals(normalizeMerchantKey(null), '')
})

const hints = buildCategoryHints([
  { name: 'Café da manhã', type: 'expense' },
  { name: 'Mercado', type: 'expense' },
  { name: 'Streaming', type: 'expense' },
  { name: 'Salário', type: 'income' },
])
const ex = (description: string, category: string, n = 1, type: 'income' | 'expense' = 'expense') =>
  ({ key: normalizeMerchantKey(description), description, category, type, n })

Deno.test('pickExamplesForBatch: mesmo estabelecimento vem primeiro, depois palavra em comum', () => {
  const examples = [
    ex('Supermercado Dia', 'Mercado', 10),
    ex('Padaria Doce Pão', 'Café da manhã', 5),
    ex('Netflix.com', 'Streaming', 3),
  ]
  const picked = pickExamplesForBatch(
    [{ description: 'PADARIA DOCE PAO 123', type: 'expense' }, { description: 'Netflix assinatura', type: 'expense' }],
    examples,
    hints,
    2,
  )
  assertEquals(picked.map((p) => p.category), ['Café da manhã', 'Streaming'])
})

Deno.test('pickExamplesForBatch: completa com categorias distintas mais frequentes', () => {
  const examples = [ex('Supermercado Dia', 'Mercado', 10), ex('Assai', 'Mercado', 8), ex('Netflix', 'Streaming', 3)]
  const picked = pickExamplesForBatch([{ description: 'Loja qualquer', type: 'expense' }], examples, hints)
  assertEquals(picked.map((p) => p.description), ['Supermercado Dia', 'Netflix'])
})

Deno.test('pickExamplesForBatch: ignora categoria fora da lista ou de tipo errado', () => {
  const examples = [ex('Padaria', 'Categoria apagada', 9), ex('Padaria Central', 'Salário', 9), ex('Empresa X', 'Salário', 2, 'income')]
  const picked = pickExamplesForBatch([{ description: 'Padaria Central', type: 'expense' }], examples, hints)
  assertEquals(picked.map((p) => p.description), ['Empresa X'])
})

Deno.test('pickExamplesForBatch: vazio quando não há exemplos ou lote', () => {
  assertEquals(pickExamplesForBatch([], [ex('Padaria', 'Mercado')], hints), [])
  assertEquals(pickExamplesForBatch([{ description: 'x', type: 'expense' }], [], hints), [])
})

Deno.test('buildCategorizePrompt: bloco de exemplos só quando há exemplos', () => {
  const batch = [{ rowNumber: 1, description: 'Padaria', amount: 12.5, type: 'expense' as const, notes: '' }]
  const without = buildCategorizePrompt(batch, hints)
  const withEx = buildCategorizePrompt(batch, hints, [ex('Padaria Doce Pão', 'Café da manhã')])
  assertEquals(without.includes('Exemplos de como este espaço'), false)
  assertEquals(withEx.includes('- [despesa] Padaria Doce Pão → Café da manhã'), true)
  assertEquals(withEx.indexOf('Exemplos') < withEx.indexOf('Transações:'), true)
  assertEquals(without.endsWith('1. [despesa] Padaria — R$ 12.50'), true)
})
