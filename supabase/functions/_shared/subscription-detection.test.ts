// Rodar: deno test supabase/functions/_shared/subscription-detection.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildNamingPrompt, parseNaming, type SubscriptionCandidate } from './subscription-detection.ts'

const candidate = (sample_name: string, amount: number, frequency: SubscriptionCandidate['frequency'] = 'monthly'): SubscriptionCandidate => ({
  merchant_key: sample_name.toLowerCase(), sample_name, amount, frequency, day_of_month: 5, next_due_date: '2026-10-05',
  account_id: 'a1', credit_card_id: null, category_id: null, occurrences: 4, first_date: '2026-06-05', last_date: '2026-09-05',
  transaction_ids: ['t1'], confidence: 'medium',
})

Deno.test('buildNamingPrompt numera cobranças e lista só categorias de despesa', () => {
  const prompt = buildNamingPrompt(
    [candidate('NETFLIX.COM 0800', 39.9), candidate('SEGURO AUTO', 1200, 'yearly')],
    [{ name: 'Streaming', type: 'expense' }, { name: 'Salário', type: 'income' }, { name: 'Outros', type: 'both' }],
  )
  assertEquals(prompt.includes('1. NETFLIX.COM 0800 — R$ 39.90 mensal'), true)
  assertEquals(prompt.includes('2. SEGURO AUTO — R$ 1200.00 anual'), true)
  assertEquals(prompt.includes('- Streaming [despesa]'), true)
  assertEquals(prompt.includes('Salário'), false)
  assertEquals(prompt.includes('- Outros [receita ou despesa]'), true)
})

Deno.test('parseNaming converte índice 1-based e ignora fora do intervalo', () => {
  const content = JSON.stringify({ items: [
    { index: 1, name: ' Netflix ', category: 'Streaming' },
    { index: 3, name: 'Fantasma', category: '' },
    { index: 0, name: 'Zero', category: '' },
  ] })
  const result = parseNaming(content, 2)
  assertEquals([...result.entries()], [[0, { name: 'Netflix', category: 'Streaming' }]])
})

Deno.test('parseNaming tolera conteúdo vazio ou inválido', () => {
  assertEquals(parseNaming(undefined, 2).size, 0)
  assertEquals(parseNaming('{', 2).size, 0)
})
