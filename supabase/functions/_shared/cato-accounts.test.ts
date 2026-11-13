// deno-lint-ignore-file no-explicit-any
// Rodar: deno test supabase/functions/_shared/cato-accounts.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { ACCOUNT_TOOL_DEFINITIONS, bankDetailsText, buildAccountExecutors, formatPixKey } from './cato-accounts.ts'
import { buildMcpTools } from './mcp-server.ts'
import { toolsForRole } from './cato-roles.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS = 'ws-a'
const OTHER = 'ws-b'

function seed() {
  return {
    accounts: [
      { id: 'c6', workspace_id: WS, name: 'Conta C6', archived: false, institutions: { name: 'C6', bank_code: '336' } },
      { id: 'mp', workspace_id: WS, name: 'Conta Mercado Pago', archived: false, institutions: { name: 'Mercado Pago', bank_code: '323' } },
      { id: 'cx', workspace_id: WS, name: 'Carteira', archived: false, institutions: { name: 'Caixa', bank_code: '104' } },
      // Mesmo nome em outro espaço: nunca pode aparecer.
      { id: 'c6-other', workspace_id: OTHER, name: 'Conta C6', archived: false },
    ],
    account_bank_details: [
      { account_id: 'c6', workspace_id: WS, bank_code: '336', bank_name: 'C6 Bank', branch: '0001', account_number: '1234567-8', account_kind: 'checking', holder_name: 'Fernando', holder_document: '52998224725', notes: null },
      { account_id: 'c6-other', workspace_id: OTHER, bank_code: '336', bank_name: 'C6 Bank', branch: '9999', account_number: '999-9', account_kind: 'checking', holder_name: 'Outra família', holder_document: null, notes: null },
    ],
    account_pix_keys: [
      { account_id: 'c6', workspace_id: WS, key_type: 'email', key_value: 'eu@exemplo.com', label: 'principal' },
      { account_id: 'mp', workspace_id: WS, key_type: 'phone', key_value: '+5511912345678', label: null },
      { account_id: 'c6-other', workspace_id: OTHER, key_type: 'random', key_value: '123e4567-e89b-12d3-a456-426614174000', label: null },
    ],
  }
}

Deno.test('formatação igual à da tela', () => {
  assertEquals(formatPixKey('cpf', '52998224725'), '529.982.247-25')
  assertEquals(formatPixKey('phone', '+5511912345678'), '(11) 91234-5678')
  assertEquals(
    bankDetailsText({ bank_code: '336', bank_name: 'C6 Bank', branch: '0001', account_number: '1-2', account_kind: 'savings' }, [{ key_type: 'cnpj', key_value: '11222333000181' }]),
    'Banco: 336 - C6 Bank\nAgência: 0001\nPoupança: 1-2\nPix (CNPJ): 11.222.333/0001-81',
  )
})

Deno.test('get_account_bank_details: conta pelo nome, só do espaço', async () => {
  const fake = makeFakeSupabase(seed())
  const r: any = await buildAccountExecutors(fake, WS).get_account_bank_details({ account_name: 'c6' })
  assertEquals(r.items.length, 1)
  const c6 = r.items[0]
  assertEquals([c6.account, c6.bank, c6.branch, c6.account_number, c6.account_kind], ['Conta C6', '336 - C6 Bank', '0001', '1234567-8', 'Conta corrente'])
  assertEquals(c6.holder_document, '529.982.247-25')
  assertEquals(c6.pix_keys, [{ type: 'E-mail', key: 'eu@exemplo.com', label: 'principal' }])
  assert(c6.copy_text.includes('Agência: 0001'))
  assert(fake.calls.every((c) => c.filters.workspace_id === WS), JSON.stringify(fake.calls))
})

Deno.test('get_account_bank_details: sem nome lista só as que têm algo salvo', async () => {
  const r: any = await buildAccountExecutors(makeFakeSupabase(seed()), WS).get_account_bank_details({})
  assertEquals(r.items.map((i: any) => i.account), ['Conta C6', 'Conta Mercado Pago'])
  assertEquals(r.items[1].pix_keys, [{ type: 'Celular', key: '(11) 91234-5678', label: null }])
  // Sem banco nos dados da conta: vem da instituição.
  assertEquals(r.items[1].bank, '323 - Mercado Pago')
  assert(r.items[1].copy_text.startsWith('Banco: 323 - Mercado Pago'))
})

Deno.test('get_account_bank_details: conta sem dados e conta inexistente', async () => {
  const exec = buildAccountExecutors(makeFakeSupabase(seed()), WS)
  const empty: any = await exec.get_account_bank_details({ account_name: 'Carteira' })
  assertEquals(empty.items, [])
  assert(empty.message.includes('ainda não tem dados bancários'), empty.message)
  assertEquals(empty.institution_banks, [{ account: 'Carteira', bank: '104 - Caixa' }])
  assertEquals((await exec.get_account_bank_details({ account_name: 'Itaú' }) as any).error, 'Nenhuma conta parecida com "Itaú".')
})

Deno.test('MCP e Visualizador: ferramenta de leitura', () => {
  const { tools } = buildMcpTools(ACCOUNT_TOOL_DEFINITIONS as any)
  assertEquals(tools.find((t) => t.name === 'get_account_bank_details')!.annotations.readOnlyHint, true)
  assertEquals(toolsForRole(ACCOUNT_TOOL_DEFINITIONS as any, 'viewer').length, 1)
})
