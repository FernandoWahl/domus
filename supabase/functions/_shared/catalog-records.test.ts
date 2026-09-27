// Rodar: deno test supabase/functions/_shared/catalog-records.test.ts

import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { loadCatalogRecords, saveCatalogRecord } from './catalog-records.ts'
import { buildColorsPrompt, buildDescriptionsPrompt } from './ai-catalog-enrich.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS = 'ws-a'

function seed() {
  const resolved = (id: string, name: string, extra: Record<string, unknown>) => ({
    id, name, workspace_id: WS, is_hidden: false, type: 'expense', parent_id: null, system_key: null,
    color: '#ef4444', ai_instructions: null, ...extra,
  })
  return {
    categories_resolved: [
      resolved('alim', 'Alimentação', { ai_instructions: 'comida' }),
      resolved('rest', 'Restaurante', { parent_id: 'alim' }),
      resolved('transf', 'Transferência', { system_key: 'transfer_out', color: '#06b6d4' }),
      resolved('oculta', 'Pets', { is_hidden: true }),
      resolved('receita', 'Salário', { type: 'income' }),
      resolved('outro-ws', 'Outra', { workspace_id: 'ws-b' }),
    ] as any[],
    categories: [
      { id: 'alim', workspace_id: null, system_key: null, name: 'Alimentação' },
      { id: 'rest', workspace_id: null, system_key: null, name: 'Restaurante' },
      { id: 'minha', workspace_id: WS, system_key: null, name: 'Minha', ai_instructions: null },
    ] as any[],
    category_overrides: [] as any[],
  }
}

Deno.test('categorias/descrições: só sem instrução, do tipo da aba, visíveis, com pai e tipo no rótulo', async () => {
  const fake = makeFakeSupabase(seed())
  const records = await loadCatalogRecords(fake, WS, 'categories', 'descriptions', 'expense')
  assertEquals(records.map((r) => r.id), ['rest', 'transf'])
  assertEquals(records[0].parentName, 'Alimentação')
  assertEquals(records[0].typeLabel, 'despesa')
  assertEquals(records[1].typeLabel, 'transferência')

  const prompt = buildDescriptionsPrompt('categories', records)
  assertEquals(prompt.includes('0. Alimentação › Restaurante [despesa]'), true)
  assertEquals(prompt.includes('1. Transferência [transferência]'), true)
})

Deno.test('categorias/cores: só as principais (subcategoria herda do pai)', async () => {
  const fake = makeFakeSupabase(seed())
  const records = await loadCatalogRecords(fake, WS, 'categories', 'colors', 'expense')
  assertEquals(records.map((r) => r.id), ['alim', 'transf'])
  assertEquals(buildColorsPrompt('categories', records).includes('São só categorias PRINCIPAIS'), true)
})

Deno.test('categorias exigem o tipo da aba', async () => {
  const fake = makeFakeSupabase(seed())
  await assertRejects(() => loadCatalogRecords(fake, WS, 'categories', 'colors'))
})

Deno.test('gravar em categoria padrão cria personalização; em própria atualiza direto', async () => {
  const db = seed()
  const fake = makeFakeSupabase(db)
  assertEquals(await saveCatalogRecord(fake, WS, 'categories', 'alim', 'colors', '#10b981'), true)
  assertEquals(db.category_overrides[0].color, '#10b981')
  assertEquals(db.categories.find((c) => c.id === 'alim').color, undefined) // global intacta

  db.categories_resolved.push({ id: 'minha', workspace_id: WS, ai_instructions: null })
  assertEquals(await saveCatalogRecord(fake, WS, 'categories', 'minha', 'descriptions', 'dica'), true)
  assertEquals(db.categories.find((c) => c.id === 'minha').ai_instructions, 'dica')
})

Deno.test('descrição de categoria não sobrescreve se já foi preenchida enquanto a IA rodava', async () => {
  const db = seed()
  const fake = makeFakeSupabase(db)
  assertEquals(await saveCatalogRecord(fake, WS, 'categories', 'alim', 'descriptions', 'nova'), false)
  assertEquals(db.category_overrides.length, 0)
})
