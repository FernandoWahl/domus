// Rodar: deno test tests/unit/pinLock.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  attemptsLeft, checkPin, clearFailures, hasStoredPin, lockoutRemainingMs, readConfig, readFailures, readLocked,
  registerFailure, savePin, weakPinReason, wipeUser, writeConfig, writeLocked,
} from '../../src/lib/pinLock.ts'

// localStorage em memória (a lib só usa getItem/setItem/removeItem).
const store = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
})

const reset = () => store.clear()

Deno.test('weakPinReason recusa tamanho errado, repetido e sequências', () => {
  for (const pin of ['12345', '1234567', 'abcdef', '111111', '123456', '654321', '012345']) {
    assert(weakPinReason(pin) !== null, `deveria recusar ${pin}`)
  }
  assertEquals(weakPinReason('482915'), null)
})

Deno.test('savePin/checkPin: só o PIN certo passa, e ele não fica em claro', async () => {
  reset()
  assertEquals(hasStoredPin('u1'), false)
  await savePin('u1', '482915')
  assertEquals(hasStoredPin('u1'), true)
  assertEquals(await checkPin('u1', '482915'), true)
  assertEquals(await checkPin('u1', '482916'), false)
  assertEquals(await checkPin('u1', 'abc'), false)
  assertEquals(await checkPin('u2', '482915'), false) // outro usuário não tem PIN
  assert(!store.get('domus_pin_u1')!.includes('482915'))
})

Deno.test('o mesmo PIN gera hashes diferentes (sal por usuário)', async () => {
  reset()
  await savePin('a', '482915')
  await savePin('b', '482915')
  assert(store.get('domus_pin_a') !== store.get('domus_pin_b'))
})

Deno.test('tentativas erradas: a cada 5 trava, e o tempo dobra', () => {
  reset()
  const t0 = 1_000_000
  for (let i = 1; i <= 4; i++) assertEquals(registerFailure('u1', t0).until, 0)
  assertEquals(registerFailure('u1', t0).until, t0 + 30_000) // 5º erro
  assertEquals(lockoutRemainingMs('u1', t0 + 10_000), 20_000)
  assertEquals(lockoutRemainingMs('u1', t0 + 40_000), 0)
  for (let i = 6; i <= 9; i++) registerFailure('u1', t0)
  assertEquals(registerFailure('u1', t0).until, t0 + 60_000) // 10º erro
  assertEquals(attemptsLeft('u1'), 5)
  clearFailures('u1')
  assertEquals(readFailures('u1'), { count: 0, until: 0 })
})

Deno.test('o travamento não passa de 5 minutos', () => {
  reset()
  const t0 = 1_000_000
  let last = 0
  for (let i = 1; i <= 50; i++) last = registerFailure('u1', t0).until
  assertEquals(last, t0 + 5 * 60_000)
})

Deno.test('configuração: padrão ligado em 5 min; valor inválido volta ao padrão', () => {
  reset()
  assertEquals(readConfig('u1'), { enabled: true, timeoutMin: 5, lockOnOpen: false })
  writeConfig('u1', { enabled: false, timeoutMin: 15, lockOnOpen: true })
  assertEquals(readConfig('u1'), { enabled: false, timeoutMin: 15, lockOnOpen: true })
  store.set('domus_lock_cfg_u1', JSON.stringify({ timeoutMin: 7 }))
  assertEquals(readConfig('u1').timeoutMin, 5)
})

Deno.test('sair da conta (wipeUser) apaga PIN, estado e configuração', async () => {
  reset()
  await savePin('u1', '482915')
  writeLocked('u1', true)
  writeConfig('u1', { enabled: true, timeoutMin: 30, lockOnOpen: true })
  registerFailure('u1')
  assertEquals(readLocked('u1'), true)
  wipeUser('u1')
  assertEquals(hasStoredPin('u1'), false)
  assertEquals(readLocked('u1'), false)
  assertEquals([...store.keys()], [])
})
