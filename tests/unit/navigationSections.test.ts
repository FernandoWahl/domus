// Rodar: deno test tests/unit/navigationSections.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { PRIMARY_DESTINATIONS, destinationMatches, findActiveTab, findDestination } from '../../src/navigation/sections.ts'

const dest = (name: string) => PRIMARY_DESTINATIONS.find((d) => d.name === name)!

Deno.test('A receber, A pagar e A conferir ficam no Planejar', () => {
  for (const path of ['/transactions/payables', '/transactions/receivables', '/transactions/bank-feed']) {
    assertEquals(findDestination(path)?.name, 'Planejar', path)
    assertEquals(destinationMatches(dest('Planejar'), path), true, path)
    assertEquals(destinationMatches(dest('Lançamentos'), path), false, path)
  }
  assertEquals(findActiveTab(dest('Planejar').tabs!, '/transactions/payables')?.label, 'A pagar')
})

Deno.test('resto de /transactions continua em Lançamentos', () => {
  for (const path of ['/transactions/statement', '/transactions/expense', '/transactions/series/abc', '/transactions/expense/123']) {
    assertEquals(findDestination(path)?.name, 'Lançamentos', path)
  }
})

Deno.test('outros destinos não mudam', () => {
  assertEquals(findDestination('/budgets/1')?.name, 'Planejar')
  assertEquals(findDestination('/credit-cards/abc/invoices')?.name, 'Contas e cartões')
  assertEquals(findDestination('/categories')?.name, 'Categorias, tags e regras')
  assertEquals(findDestination('/rota-que-nao-existe'), undefined)
})

Deno.test('Gastos fixos fica no Planejar', () => {
  assertEquals(findDestination('/planning/fixed-expenses')?.name, 'Planejar')
  assertEquals(findActiveTab(dest('Planejar').tabs!, '/planning/fixed-expenses')?.label, 'Gastos fixos')
})
