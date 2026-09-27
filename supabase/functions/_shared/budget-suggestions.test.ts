// Rodar: deno test supabase/functions/_shared/budget-suggestions.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildReasonPrompt, parseReasons } from './budget-suggestions.ts'

Deno.test('buildReasonPrompt leva id, categoria, valor e motivo', () => {
  const prompt = buildReasonPrompt([
    { category_id: 'c1', category_name: 'Mercado', suggested_limit: 1200, reason_hint: 'Mediana de R$ 1.130,00 por mês.' },
  ])
  assertEquals(prompt.includes('c1 => categoria "Mercado", sugestão R$ 1200: Mediana de R$ 1.130,00 por mês.'), true)
  assertEquals(prompt.includes('NUNCA mude nenhum número'), true)
})

Deno.test('parseReasons aceita só ids conhecidos e texto não vazio', () => {
  const content = JSON.stringify({ reasons: [
    { id: 'c1', text: '  Gasto estável, cabe folga.  ' },
    { id: 'c2', text: '' },
    { id: 'inventado', text: 'x' },
  ] })
  const result = parseReasons(content, new Set(['c1', 'c2']))
  assertEquals([...result.entries()], [['c1', 'Gasto estável, cabe folga.']])
})

Deno.test('parseReasons tolera conteúdo vazio ou JSON inválido', () => {
  assertEquals(parseReasons(null, new Set(['c1'])).size, 0)
  assertEquals(parseReasons('não é json', new Set(['c1'])).size, 0)
})
