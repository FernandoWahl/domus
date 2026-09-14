// Testes de regressão pra import-row-guard.ts (auditoria de segurança
// 14/09/2026 — F-08 em import-transactions/index.ts: commit não reconfirmava
// que categoryId/tagIds pertencem ao workspace resolvido a partir do
// targetId).
//
// Rodar: deno test supabase/functions/_shared/import-row-guard.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { sanitizeImportRow } from './import-row-guard.ts'

Deno.test('F-08 zera categoryId de outro workspace em vez de gravar a referência cruzada', () => {
  const validCategoryIds = new Set(['cat-a'])
  const validTagIds = new Set<string>()

  const result = sanitizeImportRow({ categoryId: 'cat-b', tagIds: [] }, validCategoryIds, validTagIds)
  assertEquals(result.categoryId, null)
})

Deno.test('F-08 mantém categoryId válido do próprio workspace', () => {
  const validCategoryIds = new Set(['cat-a'])
  const validTagIds = new Set<string>()

  const result = sanitizeImportRow({ categoryId: 'cat-a', tagIds: [] }, validCategoryIds, validTagIds)
  assertEquals(result.categoryId, 'cat-a')
})

Deno.test('F-08 filtra tagIds de outro workspace, mantendo só os válidos', () => {
  const validCategoryIds = new Set<string>()
  const validTagIds = new Set(['tag-a'])

  const result = sanitizeImportRow({ categoryId: null, tagIds: ['tag-a', 'tag-b'] }, validCategoryIds, validTagIds)
  assertEquals(result.tagIds, ['tag-a'])
})

Deno.test('F-08 categoryId null passa direto (linha sem categoria não é erro)', () => {
  const result = sanitizeImportRow({ categoryId: null, tagIds: [] }, new Set(), new Set())
  assertEquals(result.categoryId, null)
})
