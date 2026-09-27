// Rodar: deno test supabase/functions/_shared/ai-estoque.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { brandLabel, resolveBrandLabel } from './ai-estoque.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

Deno.test('brandLabel junta a dica da marca ao nome quando houver', () => {
  assertEquals(brandLabel('Ypê', 'produtos de limpeza'), 'Ypê (produtos de limpeza)')
  assertEquals(brandLabel('Ypê', '   '), 'Ypê')
  assertEquals(brandLabel('Ypê', null), 'Ypê')
  assertEquals(brandLabel('', 'qualquer'), '')
  assertEquals(brandLabel(null), '')
})

Deno.test('resolveBrandLabel acha a marca do workspace pelo nome (sem caixa/acento) e junta a dica', async () => {
  const fake = makeFakeSupabase({
    estoque_brands: [
      { name: 'Ypê', ai_instructions: 'produtos de limpeza', workspace_id: 'ws-a' },
      { name: 'Nestlé', ai_instructions: null, workspace_id: 'ws-a' },
      { name: 'Coca-Cola', ai_instructions: 'dica de outro workspace', workspace_id: 'ws-b' },
    ],
  })
  assertEquals(await resolveBrandLabel(fake, 'ws-a', ' ype '), 'Ypê (produtos de limpeza)')
  assertEquals(await resolveBrandLabel(fake, 'ws-a', 'Nestlé'), 'Nestlé')
  assertEquals(await resolveBrandLabel(fake, 'ws-a', 'Coca-Cola'), 'Coca-Cola') // dica de outro workspace não vaza
  assertEquals(await resolveBrandLabel(fake, 'ws-a', 'Marca Nova'), 'Marca Nova')
  assertEquals(await resolveBrandLabel(fake, 'ws-a', '  '), '')
})

Deno.test('resolveBrandLabel devolve só o nome quando a busca falha', async () => {
  const failing = { from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: null, error: { message: 'boom' } }) }) }) }
  assertEquals(await resolveBrandLabel(failing, 'ws-a', 'Ypê'), 'Ypê')
  const throwing = { from: () => { throw new Error('rede') } }
  assertEquals(await resolveBrandLabel(throwing, 'ws-a', 'Ypê'), 'Ypê')
})
