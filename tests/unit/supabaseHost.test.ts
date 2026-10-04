// Rodar: deno test tests/unit/supabaseHost.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { hostnameOf, isSupabaseHostname } from '../../src/lib/supabaseHost.ts'

Deno.test('hostnameOf: URL válida, vazia e inválida', () => {
  assertEquals(hostnameOf('https://api-domus.fwahl.me'), 'api-domus.fwahl.me')
  assertEquals(hostnameOf('http://127.0.0.1:54321/x'), '127.0.0.1')
  assertEquals(hostnameOf(''), '')
  assertEquals(hostnameOf(undefined), '')
  assertEquals(hostnameOf('não é url'), '')
})

Deno.test('isSupabaseHostname: *.supabase.co sempre; o host configurado também', () => {
  const proxy = 'https://api-domus.fwahl.me'
  assertEquals(isSupabaseHostname('fwztnnpytfenrhrgbhcl.supabase.co', proxy), true)
  assertEquals(isSupabaseHostname('api-domus.fwahl.me', proxy), true)
  assertEquals(isSupabaseHostname('domus.fwahl.me', proxy), false)
  assertEquals(isSupabaseHostname('fonts.gstatic.com', proxy), false)
})

Deno.test('isSupabaseHostname: sem URL configurada só vale *.supabase.co (e vazio não casa com vazio)', () => {
  assertEquals(isSupabaseHostname('x.supabase.co', undefined), true)
  assertEquals(isSupabaseHostname('api-domus.fwahl.me', undefined), false)
  assertEquals(isSupabaseHostname('', ''), false)
  assertEquals(isSupabaseHostname('evil.supabase.co.attacker.com', 'https://api-domus.fwahl.me'), false)
})

Deno.test('isSupabaseHostname: localhost configurado (dev) é reconhecido', () => {
  assertEquals(isSupabaseHostname('127.0.0.1', 'http://127.0.0.1:54321'), true)
})
