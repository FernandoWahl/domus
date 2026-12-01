// Rodar: deno test tests/unit/pinLock.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
// O travamento por tentativas erradas e o PIN de verdade ficam no servidor:
// testados em tests/sql/app_lock_pin_simulation.sql.
import {
  checkPin, hasStoredPin, normalizeConfig, readConfig, readLocked, removePin, savePin, weakPinReason, wipeUser,
  writeConfig, writeLocked, writeSync,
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

Deno.test('PIN antigo (local): removePin apaga o PIN e as tentativas antigas', async () => {
  reset()
  await savePin('u1', '482915')
  store.set('domus_pin_fail_u1', JSON.stringify({ count: 3, until: 0 }))
  removePin('u1')
  assertEquals(hasStoredPin('u1'), false)
  assertEquals(store.has('domus_pin_fail_u1'), false)
})

Deno.test('configuração: padrão ligado em 5 min; valor inválido volta ao padrão', () => {
  reset()
  assertEquals(readConfig('u1'), { enabled: true, timeoutMin: 5, lockOnOpen: false })
  writeConfig('u1', { enabled: false, timeoutMin: 15, lockOnOpen: true })
  assertEquals(readConfig('u1'), { enabled: false, timeoutMin: 15, lockOnOpen: true })
  store.set('domus_lock_cfg_u1', JSON.stringify({ timeoutMin: 7 }))
  assertEquals(readConfig('u1').timeoutMin, 5)
})

Deno.test('normalizeConfig: resposta do servidor vira LockConfig; ausente vai ao padrão', () => {
  assertEquals(normalizeConfig({ enabled: false, timeoutMin: 60, lockOnOpen: true }), { enabled: false, timeoutMin: 60, lockOnOpen: true })
  assertEquals(normalizeConfig(null), { enabled: true, timeoutMin: 5, lockOnOpen: false })
  assertEquals(normalizeConfig({ timeoutMin: 2 }).timeoutMin, 5)
})

Deno.test('sair da conta (wipeUser) apaga o que é deste navegador', async () => {
  reset()
  await savePin('u1', '482915')
  writeLocked('u1', true)
  writeConfig('u1', { enabled: true, timeoutMin: 30, lockOnOpen: true })
  writeSync('u1')
  assertEquals(readLocked('u1'), true)
  wipeUser('u1')
  assertEquals(hasStoredPin('u1'), false)
  assertEquals(readLocked('u1'), false)
  assertEquals([...store.keys()], [])
})
