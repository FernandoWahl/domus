// Rodar: deno test supabase/functions/_shared/cato-budgets.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { lastFullMonths, parseCategoryPath, validateLimit, validatePeriod, validateThreshold } from './cato-budgets.ts'

Deno.test('parseCategoryPath: nome simples e "Pai > Filha"', () => {
  assertEquals(parseCategoryPath('Feira'), { parent: null, name: 'Feira' })
  assertEquals(parseCategoryPath('Saúde > Consultas'), { parent: 'Saúde', name: 'Consultas' })
  assertEquals(parseCategoryPath('Lazer › Outros'), { parent: 'Lazer', name: 'Outros' })
  assertEquals(parseCategoryPath('Casa/Limpeza'), { parent: 'Casa', name: 'Limpeza' })
  assertEquals(parseCategoryPath('  '), { parent: null, name: '' })
})

Deno.test('validateLimit: valor fixo, % da receita, nenhum, os dois', () => {
  assertEquals(validateLimit({ amount_limit: 800 }, true), { mode: 'amount' })
  assertEquals(validateLimit({ percentage_of_income: 10, income_budget_category: 'Salário' }, true), { mode: 'percentage' })
  assertEquals('error' in validateLimit({}, true), true)
  assertEquals(validateLimit({}, false), { mode: null })
  assertEquals('error' in validateLimit({ amount_limit: 100, percentage_of_income: 5 }, true), true)
  assertEquals('error' in validateLimit({ amount_limit: 0 }, true), true)
  assertEquals('error' in validateLimit({ percentage_of_income: 101, income_budget_category: 'Salário' }, true), true)
  assertEquals('error' in validateLimit({ percentage_of_income: 10 }, true), true)
})

Deno.test('validatePeriod e validateThreshold', () => {
  for (const p of ['weekly', 'biweekly', 'monthly', 'semiannual', 'yearly']) assertEquals(validatePeriod(p), true)
  assertEquals(validatePeriod('daily'), false)
  assertEquals(validateThreshold(80), true)
  assertEquals(validateThreshold(0), false)
  assertEquals(validateThreshold(101), false)
  assertEquals(validateThreshold(50.5), false)
})

Deno.test('lastFullMonths: 3 meses fechados, inclusive virada de ano', () => {
  assertEquals(lastFullMonths('2026-11-28'), { start: '2026-08-01', end: '2026-11-01' })
  assertEquals(lastFullMonths('2027-02-10'), { start: '2026-11-01', end: '2027-02-01' })
  assertEquals(lastFullMonths('2027-01-01'), { start: '2026-10-01', end: '2027-01-01' })
})
