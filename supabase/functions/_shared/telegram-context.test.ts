import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { CONTINUATION_WINDOW_MS, displayName, isContinuation, labelSpeaker, REPLY_QUOTE_MAX, withReplyContext } from './telegram-context.ts'

Deno.test('displayName: nome completo, depois @usuario, senão null', () => {
  assertEquals(displayName({ first_name: 'Ana', last_name: 'Souza', username: 'ana' }), 'Ana Souza')
  assertEquals(displayName({ first_name: ' Ana ' }), 'Ana')
  assertEquals(displayName({ username: 'ana_s' }), '@ana_s')
  assertEquals(displayName({}), null)
  assertEquals(displayName(null), null)
})

Deno.test('labelSpeaker: só no grupo e só se houver nome', () => {
  assertEquals(labelSpeaker('gastei 50 no mercado', true, { first_name: 'Ana' }), '[Ana] gastei 50 no mercado')
  assertEquals(labelSpeaker('gastei 50 no mercado', false, { first_name: 'Ana' }), 'gastei 50 no mercado')
  assertEquals(labelSpeaker('oi', true, {}), 'oi')
  assertEquals(labelSpeaker('oi', true, undefined), 'oi')
  assertEquals(labelSpeaker('', true, { first_name: 'Ana' }), '')
})

Deno.test('withReplyContext: cita o texto e diz quem falou', () => {
  const out = withReplyContext('sim', { from: { id: 999 }, text: 'Registro R$ 50 no mercado?' }, 999)
  assertEquals(out, 'sim\n(em resposta a Cato: "Registro R$ 50 no mercado?")')
  const other = withReplyContext('esse', { from: { id: 7, first_name: 'Bia' }, text: 'comprei pão' }, 999)
  assertEquals(other, 'esse\n(em resposta a Bia: "comprei pão")')
})

Deno.test('withReplyContext: usa a legenda de foto, ignora espaços repetidos e corta o excesso', () => {
  assertEquals(withReplyContext('ok', { from: { id: 1, first_name: 'Cris' }, caption: 'nota   fiscal\n  do mercado' }, null), 'ok\n(em resposta a Cris: "nota fiscal do mercado")')
  const long = 'x'.repeat(REPLY_QUOTE_MAX + 50)
  const out = withReplyContext('ok', { from: { id: 1, first_name: 'D' }, text: long }, null)
  assertEquals(out.endsWith('…")'), true)
  assertEquals(out.length < long.length, true)
})

Deno.test('withReplyContext: sem texto citado (foto sem legenda, sticker) devolve o texto como veio', () => {
  assertEquals(withReplyContext('sim', { from: { id: 1 } }, 999), 'sim')
  assertEquals(withReplyContext('sim', null, 999), 'sim')
  assertEquals(withReplyContext('', { text: 'algo' }, 999), '')
})

Deno.test('withReplyContext: autor desconhecido vira "outra pessoa"', () => {
  assertEquals(withReplyContext('sim', { from: {}, text: 'oi' }, 999), 'sim\n(em resposta a outra pessoa: "oi")')
})

const T0 = Date.parse('2026-10-03T12:00:00Z')
const marker = { last_turn_telegram_user_id: 42, last_turn_at: new Date(T0).toISOString() }

Deno.test('isContinuation: a mesma pessoa dentro da janela continua sendo atendida', () => {
  assertEquals(isContinuation(marker, 42, T0 + 60_000), true)
  assertEquals(isContinuation(marker, '42', T0 + 60_000), true) // id como texto também
  assertEquals(isContinuation(marker, 42, T0 + CONTINUATION_WINDOW_MS), true) // no limite ainda vale
})

Deno.test('isContinuation: depois da janela não vale', () => {
  assertEquals(isContinuation(marker, 42, T0 + CONTINUATION_WINDOW_MS + 1), false)
})

Deno.test('isContinuation: outra pessoa não entra na janela', () => {
  assertEquals(isContinuation(marker, 43, T0 + 1_000), false)
})

Deno.test('isContinuation: sem marcador, sem remetente ou data inválida nunca vale', () => {
  assertEquals(isContinuation(null, 42, T0), false)
  assertEquals(isContinuation({ last_turn_telegram_user_id: null, last_turn_at: null }, 42, T0), false)
  assertEquals(isContinuation({ last_turn_telegram_user_id: 42, last_turn_at: null }, 42, T0), false)
  assertEquals(isContinuation(marker, undefined, T0), false)
  assertEquals(isContinuation(marker, null, T0), false)
  assertEquals(isContinuation({ last_turn_telegram_user_id: 42, last_turn_at: 'lixo' }, 42, T0), false)
})

Deno.test('isContinuation: relógio adiantado (marcador no futuro) não vale', () => {
  assertEquals(isContinuation(marker, 42, T0 - 5_000), false)
})

Deno.test('isContinuation: janela personalizada', () => {
  assertEquals(isContinuation(marker, 42, T0 + 90_000, 60_000), false)
  assertEquals(isContinuation(marker, 42, T0 + 30_000, 60_000), true)
})
