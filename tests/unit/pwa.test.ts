// Rodar: deno test tests/unit/pwa.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { isChunkLoadError, shouldReloadForChunkError, withExtension } from '../../src/lib/pwa.ts'

const memoryStorage = () => {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

Deno.test('isChunkLoadError reconhece as mensagens dos navegadores', () => {
  assertEquals(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Chat-abc.js')), true) // Chrome
  assertEquals(isChunkLoadError(new TypeError('Importing a module script failed.')), true) // Safari
  assertEquals(isChunkLoadError(new TypeError('error loading dynamically imported module: https://x/a.js')), true) // Firefox
  assertEquals(isChunkLoadError(new Error('Unable to preload CSS for /assets/a.css')), true)
  assertEquals(isChunkLoadError(new Error('Cannot read properties of undefined')), false)
  assertEquals(isChunkLoadError(null), false)
})

Deno.test('shouldReloadForChunkError recarrega uma vez a cada 10s', () => {
  const storage = memoryStorage()
  assertEquals(shouldReloadForChunkError(1_000_000, storage), true)
  assertEquals(shouldReloadForChunkError(1_005_000, storage), false) // mesmo erro logo após o reload: não entra em loop
  assertEquals(shouldReloadForChunkError(1_011_000, storage), true)
})

Deno.test('shouldReloadForChunkError funciona sem sessionStorage', () => {
  assertEquals(shouldReloadForChunkError(1_000_000, null), true)
  const broken = { getItem: () => { throw new Error('bloqueado') }, setItem: () => {} }
  assertEquals(shouldReloadForChunkError(1_000_000, broken), true)
})

Deno.test('withExtension põe extensão só quando falta', () => {
  assertEquals(withExtension('compartilhado', 'image/jpeg'), 'compartilhado.jpg')
  assertEquals(withExtension('lista', 'application/pdf'), 'lista.pdf')
  assertEquals(withExtension('IMG_20260929.jpg', 'image/jpeg'), 'IMG_20260929.jpg')
  assertEquals(withExtension('foto.PNG', 'image/png'), 'foto.PNG')
  assertEquals(withExtension('arquivo', 'image/heic'), 'arquivo')
})
