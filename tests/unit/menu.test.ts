import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { findActiveMenuPath, MENU_GROUPS, quickActionRoute, searchMenu } from '../../src/navigation/menu.ts'

Deno.test('menu: 5 grupos e nenhuma rota repetida', () => {
  assertEquals(MENU_GROUPS.map((g) => g.title), ['Visão geral', 'Dinheiro', 'Planejar', 'Casa', 'Ajustes'])
  const paths = MENU_GROUPS.flatMap((g) => g.items.map((i) => i.path))
  assertEquals(new Set(paths).size, paths.length)
})

Deno.test('item ativo: o prefixo mais longo vence', () => {
  assertEquals(findActiveMenuPath('/credit-cards/installments'), '/credit-cards/installments')
  assertEquals(findActiveMenuPath('/credit-cards/abc/statement'), '/credit-cards')
  assertEquals(findActiveMenuPath('/transactions/expense/123/edit'), '/transactions/expense')
  assertEquals(findActiveMenuPath('/transactions/series/9'), '/transactions/statement')
  assertEquals(findActiveMenuPath('/inventory/catalogs'), '/inventory/catalogs')
  assertEquals(findActiveMenuPath('/inventory/scan'), '/inventory/items')
  assertEquals(findActiveMenuPath('/rota-que-nao-existe'), null)
})

Deno.test('"+" abre a tela com ?novo ou o caminho direto', () => {
  const item = (label: string) => MENU_GROUPS.flatMap((g) => g.items).find((i) => i.label === label)!
  assertEquals(quickActionRoute(item('Despesas')), '/transactions/expense?novo=1')
  assertEquals(quickActionRoute(item('Extrato')), '/transactions/statement?novo=expense')
  assertEquals(quickActionRoute(item('Cozinha')), '/kitchen/recipes/new?modo=manual')
  assertEquals(quickActionRoute(item('Início')), null)
})

Deno.test('busca: sem acento, telas e ações; vazio = sugestões', () => {
  const gas = searchMenu('gas')
  assertEquals(gas.screens.map((s) => s.label), ['Gastos fixos'])
  const desp = searchMenu('DESPÉSA')
  assertEquals(desp.screens.map((s) => s.label), ['Despesas'])
  assertEquals(desp.actions.map((a) => a.label), ['Nova despesa'])
  const empty = searchMenu('  ')
  assertEquals(empty.screens.map((s) => s.label), ['Início', 'Extrato', 'Gastos fixos', 'Compras'])
  assertEquals(empty.actions.length, 4)
  assertEquals(searchMenu('quanto gastei no mercado?').screens.length, 0)
})

Deno.test('valores escondidos: só os R$ viram ••••', async () => {
  const { maskMoney } = await import('../../src/navigation/menu.ts')
  assertEquals(maskMoney('R$ 9.723/mês'), 'R$ ••••/mês')
  assertEquals(maskMoney('10/12 · R$ 1.927'), '10/12 · R$ ••••')
  assertEquals(maskMoney('R$ 3.317 em aberto'), 'R$ •••• em aberto')
  assertEquals(maskMoney('R$ -1.234'), 'R$ ••••')
  assertEquals(maskMoney('até jun/28'), 'até jun/28')
  assertEquals(maskMoney('1 estourado'), '1 estourado')
  assertEquals(maskMoney(''), '')
})
