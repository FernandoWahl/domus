// Rodar: deno test supabase/functions/_shared/ai-categorize.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildCategoryHints, categoryTypeLabel } from './ai-categorize.ts'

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
