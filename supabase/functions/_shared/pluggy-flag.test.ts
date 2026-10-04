import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { isPluggyEnabled, pluggyGate, PLUGGY_DISABLED } from './pluggy-flag.ts'

// deno-lint-ignore no-explicit-any
const fakeSupabase = (opts: { rpc?: () => any; member?: boolean } = {}): any => ({
  rpc: async () => (opts.rpc ? opts.rpc() : { data: true, error: null }),
  from: () => ({
    select: () => ({
      eq: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: opts.member === false ? null : { role: 'owner' } }) }),
      }),
    }),
  }),
})

Deno.test('isPluggyEnabled: libera só com data === true', async () => {
  assertEquals(await isPluggyEnabled(fakeSupabase(), 'ws'), true)
  assertEquals(await isPluggyEnabled(fakeSupabase({ rpc: () => ({ data: false, error: null }) }), 'ws'), false)
  assertEquals(await isPluggyEnabled(fakeSupabase({ rpc: () => ({ data: null, error: null }) }), 'ws'), false)
})

Deno.test('isPluggyEnabled: sem workspace, erro da consulta ou exceção bloqueiam (falha fechada)', async () => {
  assertEquals(await isPluggyEnabled(fakeSupabase(), undefined), false)
  assertEquals(await isPluggyEnabled(fakeSupabase(), null), false)
  assertEquals(await isPluggyEnabled(fakeSupabase({ rpc: () => ({ data: true, error: { message: 'boom' } }) }), 'ws'), false)
  assertEquals(await isPluggyEnabled(fakeSupabase({ rpc: () => { throw new Error('rede') } }), 'ws'), false)
})

Deno.test('pluggyGate: exige workspaceId, membro e flag ligada', async () => {
  assertEquals((await pluggyGate(fakeSupabase(), 'u', undefined))?.status, 400)
  assertEquals((await pluggyGate(fakeSupabase(), 'u', ''))?.status, 400)
  assertEquals((await pluggyGate(fakeSupabase({ member: false }), 'u', 'ws'))?.status, 403)
  const off = await pluggyGate(fakeSupabase({ rpc: () => ({ data: false, error: null }) }), 'u', 'ws')
  assertEquals(off?.status, 403)
  assertEquals(off?.body, { ...PLUGGY_DISABLED })
  assertEquals(await pluggyGate(fakeSupabase(), 'u', 'ws'), null)
})
