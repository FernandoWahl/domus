// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/smallUtils.test.ts
import { assertEquals, assertMatch } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { resetSupabase, respond } from './fakes/supabase.ts'
import { cardDigitsList, cardDigitsSuffix, formatCardDigits } from '../../src/utils/cardDigits.ts'
import { PRESET_COLORS, randomPresetColor } from '../../src/utils/colors.ts'
import { formatBRL } from '../../src/utils/currency.ts'
import { dayRange, effectiveDayKey, monthRange, toDayKey } from '../../src/utils/dateRange.ts'
import { UNIT_OPTIONS, unitLabel } from '../../src/utils/units.ts'
import { canAiFill, describeAiFill, mergeTagIds } from '../../src/utils/transactionAiFill.ts'
import { describeColorsResult, describeFillResult } from '../../src/utils/catalogEnrichMessages.ts'
import { currentInvoicePeriod, invoicePeriodLabel, MONTH_NAMES } from '../../src/utils/cardInvoicePeriod.ts'
import { fetchSignupsOpen, oauthErrorFromUrl } from '../../src/utils/signupGate.ts'

const quiet = async (fn: () => Promise<void>) => {
  const { error, warn } = console
  console.error = () => {}
  console.warn = () => {}
  try { await fn() } finally { console.error = error; console.warn = warn }
}

Deno.test('cardDigits: lista, texto e sufixo', () => {
  assertEquals(cardDigitsList(['1234', ' 5678 ', '']), ['1234', '5678'])
  assertEquals(cardDigitsList('9999'), ['9999'])
  assertEquals(cardDigitsList(null), [])
  assertEquals(formatCardDigits(['1234', '5678']), '1234 / 5678')
  assertEquals(cardDigitsSuffix('1234'), ' •••• 1234')
  assertEquals(cardDigitsSuffix(undefined), '')
})

Deno.test('colors: cor aleatória vem da paleta', () => {
  for (let i = 0; i < 20; i++) assertEquals(PRESET_COLORS.includes(randomPresetColor()), true)
})

Deno.test('currency: formata em reais e trata vazio como zero', () => {
  assertMatch(formatBRL(1234.5), /^R\$\s1\.234,50$/)
  assertMatch(formatBRL('10'), /^R\$\s10,00$/)
  assertMatch(formatBRL(null), /^R\$\s0,00$/)
  assertMatch(formatBRL('abc'), /^R\$\s0,00$/)
})

Deno.test('dateRange: chaves e intervalos de dia e mês', () => {
  assertEquals(toDayKey(new Date(2026, 0, 5)), '2026-01-05')
  assertEquals(effectiveDayKey('2026-09-24T00:00:00+00:00'), '2026-09-24')
  assertEquals(dayRange('2026-02-03'), { start: '2026-02-03T00:00:00.000Z', end: '2026-02-03T23:59:59.999Z' })
  assertEquals(monthRange(2026, 1), { start: '2026-02-01T00:00:00.000Z', end: '2026-02-28T23:59:59.999Z' })
  assertEquals(monthRange(2028, 1).end, '2028-02-29T23:59:59.999Z')
  assertEquals(monthRange(2026, 11).end, '2026-12-31T23:59:59.999Z')
})

Deno.test('units: rótulo pelo código, ou o próprio código', () => {
  assertEquals(unitLabel('un'), 'Unidade')
  assertEquals(unitLabel('kg'), 'kg')
  assertEquals(unitLabel(null), '')
  assertEquals(UNIT_OPTIONS.length > 0, true)
})

Deno.test('transactionAiFill: mínimo de texto, junta tags e resume', () => {
  assertEquals(canAiFill('ab'), false)
  assertEquals(canAiFill('  abc  '), true)
  assertEquals(canAiFill(null), false)
  assertEquals(mergeTagIds(['a'], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]), ['a', 'b'])
  assertEquals(describeAiFill({ categoryId: 'c', categoryName: 'Mercado', tags: [{ id: 't', name: 'Casa' }, { id: 'u', name: 'Mês' }] }), 'Categoria: Mercado · Tags: Casa, Mês')
  assertEquals(describeAiFill({ categoryId: null, categoryName: null, tags: [{ id: 't', name: 'Casa' }] }), 'Tags: Casa')
  assertEquals(describeAiFill({ categoryId: null, categoryName: null, tags: [] }), null)
})

Deno.test('catalogEnrichMessages: textos de preencher descrições e cores', () => {
  const noun = { singular: 'marca', plural: 'marcas' }
  assertEquals(describeFillResult({ processed: 3, updated: 0, failed: 0, remaining: 0 }, noun), null)
  assertEquals(describeFillResult({ processed: 1, updated: 1, failed: 0, remaining: 0 }, noun), '1 descrição preenchida de 1 marca sem descrição.')
  assertEquals(
    describeFillResult({ processed: 5, updated: 2, failed: 1, remaining: 4 }, noun),
    '2 descrições preenchidas de 5 marcas sem descrição. 1 não pôde ser salva. Ainda faltam 4 — rode de novo pra continuar.',
  )
  assertEquals(describeFillResult({ processed: 5, updated: 0, failed: 2, remaining: 0 }, noun)?.includes('2 não puderam ser salvas'), true)
  assertEquals(describeColorsResult({ processed: 1, updated: 0, failed: 0, remaining: 0 }, noun), 'Nenhuma cor mudou — a marca já estava na cor sugerida.')
  assertEquals(describeColorsResult({ processed: 4, updated: 0, failed: 0, remaining: 0 }, noun), 'Nenhuma cor mudou — as 4 marcas já estavam na cor sugerida.')
  assertEquals(describeColorsResult({ processed: 4, updated: 1, failed: 0, remaining: 0 }, noun), '1 marca mudou de cor (de 4).')
  assertEquals(describeColorsResult({ processed: 4, updated: 3, failed: 0, remaining: 0 }, noun), '3 marcas mudaram de cor (de 4).')
})

Deno.test('cardInvoicePeriod: fatura atual pela função do banco', async () => {
  resetSupabase()
  respond((q) => (q.table === 'rpc:compute_invoice_period_for_card' ? { data: [{ out_month: '3', out_year: '2027' }] } : undefined))
  assertEquals(await currentInvoicePeriod('card-1'), { month: 3, year: 2027 })

  resetSupabase()
  respond((q) => (q.table.startsWith('rpc:') ? { data: { out_month: 12, out_year: 2026 } } : undefined))
  assertEquals(await currentInvoicePeriod('card-1'), { month: 12, year: 2026 })

  resetSupabase()
  respond((q) => (q.table.startsWith('rpc:') ? { data: [] } : undefined))
  assertEquals(await currentInvoicePeriod('card-1'), null)

  resetSupabase()
  respond((q) => (q.table.startsWith('rpc:') ? { error: { message: 'falhou' } } : undefined))
  await quiet(async () => assertEquals(await currentInvoicePeriod('card-1'), null))

  assertEquals(invoicePeriodLabel({ month: 1, year: 2027 }), 'Janeiro 2027')
  assertEquals(invoicePeriodLabel(null), null)
  assertEquals(MONTH_NAMES.length, 12)
})

Deno.test('signupGate: lê se o cadastro está aberto (e segue aberto se falhar)', async () => {
  resetSupabase()
  respond((q) => (q.table === 'rpc:signups_open' ? { data: false } : undefined))
  assertEquals(await fetchSignupsOpen(), false)
  resetSupabase()
  respond((q) => (q.table === 'rpc:signups_open' ? { data: true } : undefined))
  assertEquals(await fetchSignupsOpen(), true)
  resetSupabase()
  respond((q) => (q.table === 'rpc:signups_open' ? { error: { message: 'x' } } : undefined))
  await quiet(async () => assertEquals(await fetchSignupsOpen(), true))
})

Deno.test('signupGate: erro do Google na URL (query ou hash)', () => {
  assertEquals(oauthErrorFromUrl({ search: '?error=access_denied&error_description=Novos+cadastros+fechados', hash: '' }), 'Novos cadastros fechados')
  assertEquals(oauthErrorFromUrl({ search: '', hash: '#error=server_error&error_description=Falhou' }), 'Falhou')
  assertEquals(oauthErrorFromUrl({ search: '?error=x', hash: '' }), 'Não foi possível entrar com o Google.')
  assertEquals(oauthErrorFromUrl({ search: '?redirect=/x', hash: '' }), null)
})
