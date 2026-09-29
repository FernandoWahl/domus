// Rodar: deno test tests/unit/shoppingParse.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { formatShoppingQuantity, parseShoppingItem } from '../../src/utils/shoppingParse.ts'

const p = (s: string) => parseShoppingItem(s)

Deno.test('quantidade e unidade no começo', () => {
  assertEquals(p('2 kg de arroz'), { name: 'Arroz', quantity: 2, unit: 'kg', note: null })
  assertEquals(p('2kg arroz'), { name: 'Arroz', quantity: 2, unit: 'kg', note: null })
  assertEquals(p('1,5 litros leite'), { name: 'Leite', quantity: 1.5, unit: 'L', note: null })
  assertEquals(p('3 iogurte'), { name: 'Iogurte', quantity: 3, unit: null, note: null })
  assertEquals(p('12 rolos papel higiênico'), { name: 'Papel higiênico', quantity: 12, unit: 'rolo', note: null })
})

Deno.test('tamanho do produto fica no nome; número solto no fim é quantidade', () => {
  assertEquals(p('Arroz Tio João 5kg'), { name: 'Arroz Tio João 5kg', quantity: null, unit: null, note: null })
  assertEquals(p('café 500g'), { name: 'Café 500g', quantity: null, unit: null, note: null })
  assertEquals(p('coca 2'), { name: 'Coca', quantity: 2, unit: null, note: null })
  assertEquals(p('leite x4'), { name: 'Leite', quantity: 4, unit: null, note: null })
  assertEquals(p('4x leite'), { name: 'Leite', quantity: 4, unit: null, note: null })
})

Deno.test('observação entre parênteses ou depois de travessão', () => {
  assertEquals(p('3 iogurte (sem açúcar)'), { name: 'Iogurte', quantity: 3, unit: null, note: 'sem açúcar' })
  assertEquals(p('banana - bem madura'), { name: 'Banana', quantity: null, unit: null, note: 'bem madura' })
})

Deno.test('só texto e casos vazios', () => {
  assertEquals(p('  pão   de forma '), { name: 'Pão de forma', quantity: null, unit: null, note: null })
  assertEquals(p('2'), { name: '2', quantity: null, unit: null, note: null })
  assertEquals(p('0 banana'), { name: 'Banana', quantity: null, unit: null, note: null })
})

Deno.test('formatShoppingQuantity', () => {
  assertEquals(formatShoppingQuantity(1.5, 'kg'), '1,5 kg')
  assertEquals(formatShoppingQuantity(2, null), '2 un')
  assertEquals(formatShoppingQuantity(null, 'kg'), 'kg')
  assertEquals(formatShoppingQuantity(null, null), '')
})
