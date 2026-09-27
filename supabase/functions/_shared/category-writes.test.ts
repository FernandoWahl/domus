// Rodar: deno test supabase/functions/_shared/category-writes.test.ts

import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { hideGlobalCategory, saveCategoryChanges } from './category-writes.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS_A = 'ws-a'
const WS_B = 'ws-b'

function seed() {
  return {
    categories: [
      { id: 'global-alim', workspace_id: null, system_key: null, name: 'Alimentação' },
      { id: 'global-transf', workspace_id: null, system_key: 'transfer_out', name: 'Transferência' },
      { id: 'own-a', workspace_id: WS_A, system_key: null, name: 'Minha' },
      { id: 'own-b', workspace_id: WS_B, system_key: null, name: 'Do B' },
    ] as any[],
    category_overrides: [] as any[],
  }
}

Deno.test('categoria própria é atualizada direto, sem override', async () => {
  const db = seed()
  const fake = makeFakeSupabase(db)
  assertEquals(await saveCategoryChanges(fake, WS_A, 'own-a', { color: '#10b981' }), 'own')
  assertEquals(db.categories.find((c) => c.id === 'own-a').color, '#10b981')
  assertEquals(db.category_overrides.length, 0)
})

Deno.test('categoria padrão vira override do workspace e mescla campos em chamadas seguidas', async () => {
  const db = seed()
  const fake = makeFakeSupabase(db)
  assertEquals(await saveCategoryChanges(fake, WS_A, 'global-alim', { name: 'Comida' }), 'override')
  await saveCategoryChanges(fake, WS_A, 'global-alim', { ai_instructions: 'mercado e restaurante' })
  assertEquals(db.category_overrides.length, 1)
  assertEquals(db.category_overrides[0].workspace_id, WS_A)
  assertEquals(db.category_overrides[0].name, 'Comida')
  assertEquals(db.category_overrides[0].ai_instructions, 'mercado e restaurante')
  assertEquals(db.categories.find((c) => c.id === 'global-alim').name, 'Alimentação') // global intacta
})

Deno.test('categoria de outro workspace é recusada e nada é gravado', async () => {
  const db = seed()
  const fake = makeFakeSupabase(db)
  await assertRejects(() => saveCategoryChanges(fake, WS_A, 'own-b', { name: 'x' }))
  await assertRejects(() => hideGlobalCategory(fake, WS_A, 'own-b'))
  assertEquals(db.categories.find((c) => c.id === 'own-b').name, 'Do B')
  assertEquals(db.category_overrides.length, 0)
})

Deno.test('categoria de sistema: aceita cor, recusa renomear e ocultar', async () => {
  const db = seed()
  const fake = makeFakeSupabase(db)
  assertEquals(await saveCategoryChanges(fake, WS_A, 'global-transf', { color: '#64748b' }), 'override')
  await assertRejects(() => saveCategoryChanges(fake, WS_A, 'global-transf', { name: 'Pix' }))
  await assertRejects(() => hideGlobalCategory(fake, WS_A, 'global-transf'))
})

Deno.test('ocultar: só categoria padrão, grava hidden_at no workspace', async () => {
  const db = seed()
  const fake = makeFakeSupabase(db)
  await hideGlobalCategory(fake, WS_A, 'global-alim')
  assertEquals(typeof db.category_overrides[0].hidden_at, 'string')
  await assertRejects(() => hideGlobalCategory(fake, WS_A, 'own-a'))
  await assertRejects(() => saveCategoryChanges(fake, WS_A, 'nao-existe', { color: '#fff' }))
})
