// Rodar: deno test supabase/functions/_shared/notification-recipients.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { filterUsersByPreference, resolveRecipients } from './notification-recipients.ts'

Deno.test('sem configuração nenhuma: tipo padrão ligado vai pra todos', () => {
  assertEquals(filterUsersByPreference(['a', 'b'], 'invoice_due', []), ['a', 'b'])
})

Deno.test('sem configuração nenhuma: goal_deadline (desligado por padrão) não vai pra ninguém', () => {
  assertEquals(filterUsersByPreference(['a', 'b'], 'goal_deadline', []), [])
})

Deno.test('quem desligou o tipo fica de fora, os outros continuam', () => {
  const settings = [{ user_id: 'a', enabled: false }]
  assertEquals(filterUsersByPreference(['a', 'b'], 'invoice_due', settings), ['b'])
})

Deno.test('quem ligou um tipo desligado por padrão recebe', () => {
  const settings = [{ user_id: 'b', enabled: true }]
  assertEquals(filterUsersByPreference(['a', 'b'], 'goal_deadline', settings), ['b'])
})

Deno.test('tipo ausente cai no padrão ligado', () => {
  assertEquals(filterUsersByPreference(['a'], undefined, []), ['a'])
})

Deno.test('remove usuário repetido', () => {
  assertEquals(filterUsersByPreference(['a', 'a', 'b'], 'invoice_due', []), ['a', 'b'])
})

// Stub mínimo do query builder do supabase-js (encadeável + await).
const stubClient = (result: { data: unknown; error: unknown }) => {
  const builder: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in']) builder[m] = () => builder
  builder.then = (resolve: (v: unknown) => unknown) => resolve(result)
  return { from: () => builder }
}

Deno.test('resolveRecipients aplica as linhas lidas do banco', async () => {
  const client = stubClient({ data: [{ user_id: 'a', enabled: false }], error: null })
  assertEquals(await resolveRecipients(client, 'ws', 'budget_warning', ['a', 'b']), ['b'])
})

Deno.test('resolveRecipients com erro na consulta cai no padrão do tipo', async () => {
  const client = stubClient({ data: null, error: { message: 'boom' } })
  assertEquals(await resolveRecipients(client, 'ws', 'budget_warning', ['a', 'b']), ['a', 'b'])
  assertEquals(await resolveRecipients(client, 'ws', 'goal_deadline', ['a', 'b']), [])
})

Deno.test('resolveRecipients sem usuários não consulta o banco', async () => {
  const client = { from: () => { throw new Error('não deveria consultar') } }
  assertEquals(await resolveRecipients(client, 'ws', 'invoice_due', []), [])
})
