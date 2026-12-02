// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/displayUtils.test.ts
import { assertEquals, assertMatch } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { argsOf, queries, resetSupabase, respond } from './fakes/supabase.ts'
import {
  addTerms, coveragePercent, filterChips, healthBadges, MATCH_TYPE_LABELS, normalizeRuleText, ruleTextMatches,
  type RuleHealth, shortDate, suggestTermFromDescription, termKey, txTypeBadge,
} from '../../src/utils/categorizationRules.ts'
import {
  accentColor, amountTone, collapseTransferLegs, displayValue, formatSigned, signedValue, summarizeMonth, transferInfo,
} from '../../src/utils/transactionDisplay.ts'
import {
  baseChartOptions, chartColors, donutOptions, foldSlices, formatCurrency, formatCurrencyShort, heatRamp, HEAT_RAMP,
  lineOptions, restSliceLabel, shortMonthLabel,
} from '../../src/utils/chartTheme.ts'
import { currentTheme, useThemePreference } from '../../src/composables/useThemePreference.ts'

const quiet = async (fn: () => Promise<void>) => {
  const { error, warn } = console
  console.error = () => {}
  console.warn = () => {}
  try { await fn() } finally { console.error = error; console.warn = warn }
}

const health = (over: Partial<RuleHealth>): RuleHealth => ({
  rule_id: 'r', matches_90d: 5, applied: 10, corrected: 0, conflicts: 0, category_hidden: false,
  last_match_at: null, next_expected_date: null, next_expected_amount: null, ...over,
})

Deno.test('regras: selos de saúde na ordem certa', () => {
  assertEquals(healthBadges(undefined, true), [])
  assertEquals(healthBadges(health({}), true), [])
  assertEquals(healthBadges(health({ category_hidden: true }), true).map((b) => b.kind), ['paused-hidden'])
  assertEquals(healthBadges(health({ corrected: 2, applied: 5 }), true).map((b) => b.kind), ['review'])
  assertEquals(healthBadges(health({ corrected: 1, applied: 2, conflicts: 3 }), true).map((b) => b.kind), ['conflict'])
  assertEquals(healthBadges(health({ matches_90d: 0 }), true).map((b) => b.kind), ['idle'])
  assertEquals(healthBadges(health({ matches_90d: 0 }), false), [])
  assertEquals(healthBadges(health({ corrected: 3, applied: 0, conflicts: 1 }), true).map((b) => b.kind), ['conflict'])
})

Deno.test('regras: cobertura, termo sugerido e casamento de texto', () => {
  assertEquals(coveragePercent(null), 0)
  assertEquals(coveragePercent({ days: 90, total: 0, covered: 0, applied_by_rules: 0, categorized_by_ai: 0, uncategorized: 0 }), 0)
  assertEquals(coveragePercent({ days: 90, total: 3, covered: 2, applied_by_rules: 0, categorized_by_ai: 0, uncategorized: 0 }), 67)
  assertEquals(suggestTermFromDescription('UBER *TRIP HELP.UBER.COM'), 'UBER TRIP')
  assertEquals(suggestTermFromDescription('Loja de Eletrônicos'), 'LOJA ELETRONICOS')
  assertEquals(suggestTermFromDescription(null), '')
  assertEquals(termKey('Loja de Eletrônicos'), 'loja eletronicos')
  assertEquals(normalizeRuleText('  Padaria   São  João '), 'padaria sao joao')
  assertEquals(ruleTextMatches('contains', ['padaria'], 'PADARIA SÃO JOÃO'), true)
  assertEquals(ruleTextMatches('starts_with', ['sao'], 'Padaria São João'), false)
  assertEquals(ruleTextMatches('starts_with', ['padaria'], 'Padaria São João'), true)
  assertEquals(ruleTextMatches('equals', ['uber'], 'Uber'), true)
  assertEquals(ruleTextMatches('equals', ['uber'], 'Uber Eats'), false)
  assertEquals(ruleTextMatches('contains', ['  '], 'qualquer'), false)
  assertEquals(MATCH_TYPE_LABELS.contains, 'contém')
})

Deno.test('regras: termos digitados sem repetir, com limites', () => {
  assertEquals(addTerms(['Uber'], 'uber, 99 taxi; a\n  Padaria  '), ['Uber', '99 taxi', 'Padaria'])
  assertEquals(addTerms([], 'x'.repeat(60))[0].length, 40)
  const many = addTerms([], Array.from({ length: 30 }, (_, i) => `termo${i}`).join(','))
  assertEquals(many.length, 20)
})

Deno.test('regras: selo do tipo, chips de filtro e data curta', () => {
  assertEquals(txTypeBadge('expense').label, 'Despesa')
  assertEquals(txTypeBadge('income').label, 'Receita')
  assertEquals(txTypeBadge(null).label, 'Receita ou despesa')
  assertMatch(filterChips({ tx_type: null, min_amount: 40, max_amount: 70 })[0], /^R\$\s40,00 a R\$\s70,00$/)
  assertMatch(filterChips({ tx_type: null, min_amount: 40, max_amount: null })[0], /^a partir de R\$\s40,00$/)
  assertMatch(filterChips({ tx_type: null, min_amount: null, max_amount: 70 })[0], /^até R\$\s70,00$/)
  assertEquals(filterChips({ tx_type: null, min_amount: null, max_amount: null, account_name: 'Nubank' }), ['Nubank'])
  assertEquals(filterChips({ tx_type: null, min_amount: null, max_amount: null, card_name: 'Visa' }), ['Visa'])
  assertEquals(filterChips({ tx_type: null, min_amount: null, max_amount: null }), ['Qualquer conta'])
  assertEquals(shortDate('2026-10-05'), '05/10')
  assertEquals(shortDate('2026-10-05T12:00:00Z'), '05/10')
  assertEquals(shortDate(null), '—')
  assertEquals(shortDate('lixo'), '—')
})

Deno.test('transações: valor com taxa, sinal e tom', () => {
  assertEquals(displayValue({ type: 'expense', amount: -100, fees: 2 }), 102)
  assertEquals(displayValue({ type: 'income', amount: 100, fees: 2 }), 98)
  assertEquals(displayValue({ type: 'transfer', amount: -50 }), 50)
  assertEquals(signedValue({ type: 'expense', amount: 10 }), -10)
  assertEquals(signedValue({ type: 'income', amount: 10 }), 10)
  assertEquals(signedValue({ type: 'transfer', amount: -50, fees: 1 }), -51)
  assertEquals(amountTone({ done: false, type: 'expense' }), 'muted')
  assertEquals(amountTone({ done: true, type: 'expense' }), 'out')
  assertEquals(amountTone({ done: true, type: 'income' }), 'in')
  assertEquals(amountTone({ done: true, type: 'transfer' }), 'transfer')
  assertMatch(formatSigned(-10), /^− R\$\s10,00$/)
  assertMatch(formatSigned(10), /^\+ R\$\s10,00$/)
  assertMatch(formatSigned(0), /^R\$\s0,00$/)
  assertMatch(formatSigned(-10, true), /^R\$\s10,00$/)
})

Deno.test('transações: transferência como origem → destino e uma linha por transferência', () => {
  const origin = { id: 'o', type: 'transfer', amount: -50, accounts: { name: 'Corrente' }, transfer_out: [{ destination_transaction_id: 'd', leg: { accounts: { name: 'Poupança' } } }] }
  const dest = { id: 'd', type: 'transfer', amount: 50, accounts: { name: 'Poupança' }, transfer_in: [{ origin_transaction_id: 'o', leg: { accounts: { name: 'Corrente' } } }] }
  const orphanDest = { ...dest, id: 'd2', transfer_in: [{ origin_transaction_id: 'fora', leg: {} }] }
  assertEquals(transferInfo({ type: 'expense' }), null)
  assertEquals(transferInfo(origin), { role: 'origin', from: 'Corrente', to: 'Poupança', partnerId: 'd' })
  assertEquals(transferInfo(dest), { role: 'destination', from: 'Corrente', to: 'Poupança', partnerId: 'o' })
  assertEquals(transferInfo({ type: 'transfer', amount: -5 }), { role: 'origin', from: 'Conta', to: '?', partnerId: null })
  assertEquals(transferInfo({ type: 'transfer', amount: 5, accounts: { name: 'X' } })?.role, 'destination')
  assertEquals(transferInfo(orphanDest)?.from, '?')
  assertEquals(collapseTransferLegs([origin, dest, orphanDest, { id: 'e', type: 'expense' }]).map((r) => r.id), ['o', 'd2', 'e'])
  assertEquals(accentColor({ categories: { color: '#123456' } }), '#123456')
  assertEquals(accentColor({ type: 'income' }), '#22c55e')
  assertEquals(accentColor({ type: 'transfer' }), '#60a5fa')
  assertEquals(accentColor({ type: 'expense' }), '#f43f5e')
})

Deno.test('transações: resumo do mês com 3 maiores + Demais e próximo pendente', () => {
  const cat = (id: string, name: string) => ({ id, name, color: `#${id}${id}${id}` })
  const rows = [
    { type: 'expense', amount: 100, done: true, categories: cat('a', 'A') },
    { type: 'expense', amount: 50, done: false, due_date: '2026-12-20', merchant_name: 'Luz', categories: cat('b', 'B') },
    { type: 'expense', amount: 30, done: false, date: '2026-12-10', merchant_name: 'Antiga', categories: cat('c', 'C') },
    { type: 'expense', amount: 20, done: false, due_date: '2026-12-15', merchant_name: '', categories: cat('d', 'D') },
    { type: 'expense', amount: 10, done: true },
  ]
  const s = summarizeMonth(rows, 'expense', '2026-12-12')
  assertEquals([s.total, s.done, s.pending, s.pendingCount], [210, 110, 100, 3])
  assertEquals(s.nextPending, { name: 'Sem descrição', date: '2026-12-15' })
  assertEquals(s.slices.map((x) => [x.label, x.value, x.pct]), [['A', 100, 48], ['B', 50, 24], ['C', 30, 14], ['Demais (2)', 30, 14]])

  const t = summarizeMonth([
    { type: 'transfer', amount: -40, done: true, accounts: { name: 'C' }, transfer_out: [{ leg: { accounts: { name: 'Poupança' } } }] },
  ], 'transfer', '2026-12-01')
  assertEquals(t.slices[0].label, 'Poupança')
  assertEquals(t.slices[0].color, '#60a5fa')
  assertEquals(summarizeMonth([], 'income', '2026-12-01').slices, [])
})

Deno.test('gráficos: moeda, rótulos e fatias', () => {
  assertMatch(formatCurrency(1234.5), /^R\$\s1\.234,50$/)
  assertMatch(formatCurrency(0), /^R\$\s0,00$/)
  assertEquals(formatCurrencyShort(2_500_000), 'R$ 2,5 mi')
  assertEquals(formatCurrencyShort(-1_200), '−R$ 1,2 mil')
  assertEquals(formatCurrencyShort(950), 'R$ 950')
  assertEquals(shortMonthLabel(new Date(2026, 8, 1)), 'Set')
  assertEquals(restSliceLabel(3), 'Demais (3)')
  const folded = foldSlices([{ name: 'a', value: 1 }, { name: 'b', value: 5 }, { name: 'c', value: 3 }], 2)
  assertEquals(folded.map((f) => f.name), ['b', 'c', 'Demais (1)'])
  assertEquals(folded[2].isRest, true)
  assertEquals(foldSlices([{ name: 'a', value: 1 }]).length, 1)
})

Deno.test('gráficos: opções seguem o tema (escuro e claro)', async () => {
  const { toggleTheme } = useThemePreference()
  if (currentTheme.value !== 'dark') await toggleTheme()
  assertEquals(heatRamp(), HEAT_RAMP)
  assertEquals(chartColors().mode, 'dark')
  assertEquals(baseChartOptions().theme.mode, 'dark')
  assertEquals(lineOptions().stroke.curve, 'straight')
  assertEquals(donutOptions().legend.position, 'bottom')
  assertMatch(baseChartOptions().tooltip.y.formatter(10), /^R\$\s10,00$/)
  assertMatch(donutOptions().tooltip.y.formatter(1), /^R\$\s1,00$/)

  await quiet(() => toggleTheme())
  assertEquals(currentTheme.value, 'light')
  assertEquals(chartColors().mode, 'light')
  assertEquals(heatRamp()[0], '#fde8d7')
  await quiet(() => toggleTheme())
  assertEquals(currentTheme.value, 'dark')
})

Deno.test('preferência de tema: carrega do perfil e desfaz se não gravar', async () => {
  const { loadTheme, toggleTheme } = useThemePreference()
  resetSupabase()
  respond((q) => (q.table === 'profiles' ? { data: { theme: 'light' } } : undefined))
  await quiet(() => loadTheme('u1'))
  assertEquals(currentTheme.value, 'light')

  resetSupabase()
  respond((q) => (q.table === 'profiles' ? { error: { message: 'falhou' } } : undefined))
  await quiet(() => loadTheme('u1'))
  assertEquals(currentTheme.value, 'light')

  resetSupabase()
  await quiet(() => toggleTheme('u1'))
  assertEquals(currentTheme.value, 'dark')
  assertEquals(argsOf(queries.at(-1)!, 'update'), [{ theme: 'dark' }])

  resetSupabase()
  respond((q) => (q.table === 'profiles' ? { error: { message: 'sem rede' } } : undefined))
  await quiet(() => toggleTheme('u1'))
  assertEquals(currentTheme.value, 'dark')
})
