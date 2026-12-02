// Rodar: deno test supabase/functions/_shared/text-utils.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { groupThousands, stripTags, trimChars, trimEndChars, trimEndWhile, trimStartWhile } from './text-utils.ts'

Deno.test('trimEndChars: igual a .replace(/X+$/, "")', () => {
  for (const s of ['https://a.co///', 'https://a.co', '', '////', 'a/b/']) {
    assertEquals(trimEndChars(s, '/'), s.replace(/\/+$/, ''))
  }
  assertEquals(trimEndChars('abc==', '='), 'abc')
  assertEquals(trimEndChars('ok.!  ', '.!', { whitespace: true }), 'ok')
})

Deno.test('trimChars: igual a .replace(/^X+|X+$/g, "")', () => {
  for (const s of ['--a.b--.', '..', 'a-b', '', '.-x-.']) {
    assertEquals(trimChars(s, '-.'), s.replace(/^[-.]+|[-.]+$/g, ''))
  }
  assertEquals(trimChars(' "ola" ', '"\'', { whitespace: true }), 'ola')
})

Deno.test('trimEndWhile/trimStartWhile tratam emoji como um caractere', () => {
  assertEquals(trimEndWhile('sim 👍✅', (ch) => ch === '👍' || ch === '✅' || ch === ' '), 'sim')
  assertEquals(trimEndWhile('😀', (ch) => ch === '👍'), '😀')
  assertEquals(trimStartWhile('__x', (ch) => ch === '_'), 'x')
  assertEquals(trimStartWhile('x', (ch) => ch === '_'), 'x')
})

Deno.test('stripTags: igual a .replace(/<[^>]+>/g, r)', () => {
  const casos = ['<b>oi</b> mundo', 'a <> b', 'sem tag', '<a<b>c', 'x < y', 'abre <i sem fechar', '<p>1</p><p>2</p>', '']
  for (const s of casos) {
    assertEquals(stripTags(s), s.replace(/<[^>]+>/g, ''))
    assertEquals(stripTags(s, ' '), s.replace(/<[^>]+>/g, ' '))
  }
})

Deno.test('stripTags é linear com muitos "<" sem fechamento', () => {
  const big = '<'.repeat(200_000)
  const t0 = performance.now()
  assertEquals(stripTags(big), big)
  assertEquals(performance.now() - t0 < 1000, true)
})

Deno.test('groupThousands: igual ao separador de milhar com regex', () => {
  for (const s of ['0', '12', '123', '1234', '12345', '123456', '1234567', '']) {
    assertEquals(groupThousands(s), s.replace(/\B(?=(\d{3})+(?!\d))/g, '.'))
  }
})
