import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildFcmBody, isInvalidTokenResponse, parseServiceAccount } from './fcm.ts'

Deno.test('parseServiceAccount: aceita JSON válido e corrige \\n literal', () => {
  const raw = JSON.stringify({ project_id: 'p', client_email: 'a@b', private_key: 'K1\\nK2' })
  assertEquals(parseServiceAccount(raw)?.private_key, 'K1\nK2')
})

Deno.test('parseServiceAccount: vazio, inválido ou incompleto vira null', () => {
  assertEquals(parseServiceAccount(undefined), null)
  assertEquals(parseServiceAccount('não é json'), null)
  assertEquals(parseServiceAccount(JSON.stringify({ project_id: 'p' })), null)
})

Deno.test('buildFcmBody: notification + data com url/tag e canal Android', () => {
  const body = buildFcmBody('tok', { title: 'T', body: 'B', url: '/budgets/1', tag: 'budget_warning:1' })
  assertEquals(body.message.token, 'tok')
  assertEquals(body.message.notification, { title: 'T', body: 'B' })
  assertEquals(body.message.data, { url: '/budgets/1', tag: 'budget_warning:1' })
  assertEquals(body.message.android.notification.channel_id, 'domus_default')
})

Deno.test('buildFcmBody: sem tag não manda tag', () => {
  const body = buildFcmBody('tok', { title: 'T', body: '', url: '/notifications' })
  assertEquals(body.message.data, { url: '/notifications' })
})

Deno.test('isInvalidTokenResponse: só token morto, não erro de argumento', () => {
  assertEquals(isInvalidTokenResponse(404, {}), true)
  assertEquals(isInvalidTokenResponse(400, { error: { status: 'NOT_FOUND' } }), true)
  assertEquals(isInvalidTokenResponse(400, { error: { details: [{ errorCode: 'UNREGISTERED' }] } }), true)
  assertEquals(isInvalidTokenResponse(400, { error: { status: 'INVALID_ARGUMENT' } }), false)
  assertEquals(isInvalidTokenResponse(500, null), false)
})
