// Rodar: deno test tests/unit/withLocalDay.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { withLocalDay } from '../../src/utils/withLocalDay.ts'

// Monta o ISO a partir de uma data/hora LOCAL, pra o teste valer em qualquer fuso.
const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).toISOString()

Deno.test('troca o dia e mantém a hora local', () => {
  assertEquals(withLocalDay(local(2026, 10, 3, 14, 35), '2026-10-20'), local(2026, 10, 20, 14, 35))
})

Deno.test('atravessa mês e ano', () => {
  assertEquals(withLocalDay(local(2026, 10, 3, 9, 5), '2027-01-05'), local(2027, 1, 5, 9, 5))
})

Deno.test('dia 31 num mês curto não estoura (a data é aplicada de uma vez)', () => {
  // Base num mês de 30 dias, destino 31 de outro mês.
  assertEquals(withLocalDay(local(2026, 11, 30, 8, 0), '2026-12-31'), local(2026, 12, 31, 8, 0))
  assertEquals(withLocalDay(local(2026, 12, 31, 8, 0), '2026-02-28'), local(2026, 2, 28, 8, 0))
})

Deno.test('dia inválido devolve null', () => {
  assertEquals(withLocalDay(local(2026, 10, 3), ''), null)
  assertEquals(withLocalDay(local(2026, 10, 3), 'abc'), null)
  assertEquals(withLocalDay(local(2026, 10, 3), '2026-00-10'), null)
})

Deno.test('ISO inválido ou vazio parte de agora, mas aplica o dia pedido', () => {
  for (const base of ['lixo', '', null, undefined]) {
    const result = withLocalDay(base, '2026-10-20')!
    const d = new Date(result)
    assertEquals([d.getFullYear(), d.getMonth() + 1, d.getDate()], [2026, 10, 20])
  }
})
