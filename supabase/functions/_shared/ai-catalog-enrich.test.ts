// Rodar: deno test supabase/functions/_shared/ai-catalog-enrich.test.ts

import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  buildColorsPrompt,
  buildDescriptionsPrompt,
  buildSingleDescriptionPrompt,
  CATALOG_COLOR_PALETTE,
  chunk,
  cleanDescription,
  isBlank,
  isCatalogEntity,
  parseColors,
  parseDescriptions,
} from './ai-catalog-enrich.ts'

Deno.test('isCatalogEntity aceita só os cadastros suportados (whitelist de tabela)', () => {
  assertEquals(isCatalogEntity('tags'), true)
  assertEquals(isCatalogEntity('estoque_locations'), true)
  assertEquals(isCatalogEntity('estoque_brands'), true)
  assertEquals(isCatalogEntity('transactions'), false)
  assertEquals(isCatalogEntity(undefined), false)
})

Deno.test('isBlank trata null, vazio e só espaço como sem descrição', () => {
  assertEquals(isBlank(null), true)
  assertEquals(isBlank(undefined), true)
  assertEquals(isBlank(''), true)
  assertEquals(isBlank('   '), true)
  assertEquals(isBlank('farmácia'), false)
})

Deno.test('cleanDescription tira aspas e espaços extras', () => {
  assertEquals(cleanDescription('  "Farmácias,   drogarias"  '), 'Farmácias, drogarias')
  assertEquals(cleanDescription('   '), '')
})

Deno.test('parseDescriptions ignora index fora do lote, texto vazio e JSON inválido', () => {
  const content = JSON.stringify({
    items: [
      { index: 0, description: '  "Farmácias,   drogarias e consultas"  ' },
      { index: 1, description: '   ' },
      { index: 99, description: 'fora do lote' },
    ],
  })
  const r = parseDescriptions(content, new Set([0, 1]))
  assertEquals(r.size, 1)
  assertEquals(r.get(0), 'Farmácias, drogarias e consultas')
  assertEquals(parseDescriptions('não é json', new Set([0])).size, 0)
  assertEquals(parseDescriptions(null, new Set([0])).size, 0)
  assertEquals(parseDescriptions('{}', new Set([0])).size, 0)
})

Deno.test('parseColors aceita só cor da paleta (case-insensitive) e index do lote', () => {
  const content = JSON.stringify({
    items: [
      { index: 0, color: '#10B981' },
      { index: 1, color: '#123456' },
      { index: 2, color: 'verde' },
      { index: 7, color: '#ef4444' },
    ],
  })
  const r = parseColors(content, new Set([0, 1, 2]))
  assertEquals(r.size, 1)
  assertEquals(r.get(0), '#10b981')
})

Deno.test('prompts usam o contexto do cadastro e listam os registros por index', () => {
  const records = [{ index: 0, name: 'Geladeira', description: 'refrigerados' }, { index: 1, name: 'Despensa', description: null }]
  const d = buildDescriptionsPrompt('estoque_locations', records)
  assertStringIncludes(d, 'locais da casa')
  assertStringIncludes(d, '0. Geladeira')
  assertStringIncludes(d, '1. Despensa')

  const c = buildColorsPrompt('estoque_locations', records)
  assertStringIncludes(c, '0. Geladeira — refrigerados')
  assertEquals(c.endsWith('1. Despensa'), true) // sem descrição: sem " — "
  for (const color of CATALOG_COLOR_PALETTE) assertStringIncludes(c, color.hex)

  assertStringIncludes(buildDescriptionsPrompt('tags', records), 'transações financeiras')
  assertStringIncludes(buildSingleDescriptionPrompt('estoque_brands', 'Ypê'), 'Registro: "Ypê" (cadastro de marcas')
})

Deno.test('cor de marca usa a identidade visual real; tags e locais usam o significado', () => {
  const records = [{ index: 0, name: 'Coca-Cola', description: null }]
  const brand = buildColorsPrompt('estoque_brands', records)
  assertStringIncludes(brand, 'identidade visual real da marca')
  assertStringIncludes(brand, 'Coca-Cola → vermelho')
  assertEquals(brand.includes('saúde → verde'), false)

  const tag = buildColorsPrompt('tags', records)
  assertStringIncludes(tag, 'saúde → verde')
  assertEquals(tag.includes('identidade visual'), false)

  assertStringIncludes(buildColorsPrompt('estoque_locations', records), 'geladeira/freezer → ciano')
})

Deno.test('chunk divide em lotes e lida com lista vazia', () => {
  assertEquals(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
  assertEquals(chunk([], 2), [])
})
