// Rodar: deno test tests/unit/authRedirect.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { safeRedirect, saveAuthRedirect, takeAuthRedirect } from '../../src/utils/authRedirect.ts'

Deno.test('safeRedirect: só caminho interno, nunca externo nem tela de login', () => {
  assertEquals(safeRedirect('/oauth/consent?authorization_id=abc'), '/oauth/consent?authorization_id=abc')
  assertEquals(safeRedirect('/dashboard'), '/dashboard')
  assertEquals(safeRedirect('https://evil.com'), null)
  assertEquals(safeRedirect('//evil.com/x'), null)
  assertEquals(safeRedirect('/\\evil.com'), null)
  assertEquals(safeRedirect('/signin?x=1'), null)
  assertEquals(safeRedirect(['/a']), null)
  assertEquals(safeRedirect(undefined), null)
})

Deno.test('save/take: guarda uma vez e consome', () => {
  sessionStorage.clear()
  saveAuthRedirect('/oauth/consent?authorization_id=abc')
  saveAuthRedirect('https://evil.com') // ignorado, não sobrescreve
  assertEquals(takeAuthRedirect(), '/oauth/consent?authorization_id=abc')
  assertEquals(takeAuthRedirect(), null)
})
