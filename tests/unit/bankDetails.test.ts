// Rodar: deno test tests/unit/bankDetails.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  bankDetailsText, bankNameByCode, formatDocument, formatPixKey, guessPixKeyType, hasAnyBankField, isValidCnpj, isValidCpf,
  normalizeBankFields, normalizePixKey, suggestBank,
} from '../../src/utils/bankDetails.ts'

// Documentos de teste com dígito verificador válido (gerados, não reais).
const CPF = '52998224725'
const CNPJ = '11222333000181'

Deno.test('CPF e CNPJ: dígito verificador e sequências repetidas', () => {
  assertEquals(isValidCpf('529.982.247-25'), true)
  assertEquals(isValidCpf('529.982.247-24'), false)
  assertEquals(isValidCpf('111.111.111-11'), false)
  assertEquals(isValidCnpj('11.222.333/0001-81'), true)
  assertEquals(isValidCnpj('11.222.333/0001-80'), false)
  assertEquals(isValidCnpj('00000000000000'), false)
})

Deno.test('chave Pix: normaliza no formato do banco', () => {
  assertEquals(normalizePixKey('cpf', '529.982.247-25'), { value: CPF })
  assertEquals(normalizePixKey('cnpj', '11.222.333/0001-81'), { value: CNPJ })
  assertEquals(normalizePixKey('email', ' Fulano@Exemplo.COM '), { value: 'fulano@exemplo.com' })
  assertEquals(normalizePixKey('phone', '(11) 91234-5678'), { value: '+5511912345678' })
  assertEquals(normalizePixKey('phone', '+55 11 91234-5678'), { value: '+5511912345678' })
  assertEquals(normalizePixKey('random', '123E4567-E89B-12D3-A456-426614174000'), { value: '123e4567-e89b-12d3-a456-426614174000' })
})

Deno.test('chave Pix: recusa inválida com mensagem', () => {
  assertEquals(normalizePixKey('cpf', '123'), { error: 'CPF inválido.' })
  assertEquals(normalizePixKey('email', 'sem-arroba'), { error: 'E-mail inválido.' })
  assertEquals(normalizePixKey('phone', '1234'), { error: 'Celular com DDD, ex.: (11) 91234-5678.' })
  assertEquals(normalizePixKey('random', 'abc'), { error: 'Chave aleatória tem o formato 123e4567-e89b-12d3-a456-426614174000.' })
  assertEquals(normalizePixKey('cpf', '   '), { error: 'Informe a chave.' })
})

Deno.test('chave Pix: adivinha o tipo do que foi colado', () => {
  assertEquals(guessPixKeyType('529.982.247-25'), 'cpf')
  assertEquals(guessPixKeyType('11.222.333/0001-81'), 'cnpj')
  assertEquals(guessPixKeyType('a@b.co'), 'email')
  assertEquals(guessPixKeyType('+55 11 91234-5678'), 'phone')
  assertEquals(guessPixKeyType('(11) 91234-5678'), 'phone')
  assertEquals(guessPixKeyType('123e4567-e89b-12d3-a456-426614174000'), 'random')
  assertEquals(guessPixKeyType(''), null)
})

Deno.test('formatação pra mostrar/copiar', () => {
  assertEquals(formatPixKey('cpf', CPF), '529.982.247-25')
  assertEquals(formatPixKey('cnpj', CNPJ), '11.222.333/0001-81')
  assertEquals(formatPixKey('phone', '+5511912345678'), '(11) 91234-5678')
  assertEquals(formatPixKey('phone', '+551133334444'), '(11) 3333-4444')
  assertEquals(formatDocument(CPF), '529.982.247-25')
  assertEquals(formatDocument(null), '')
})

Deno.test('banco sugerido pelo nome', () => {
  assertEquals(suggestBank('Conta C6'), { code: '336', name: 'C6 Bank' })
  assertEquals(suggestBank('Conta Mercado Pago'), { code: '323', name: 'Mercado Pago' })
  assertEquals(suggestBank('Nubank'), { code: '260', name: 'Nubank' })
  assertEquals(suggestBank('Conta Caixa'), { code: '104', name: 'Caixa Econômica Federal' })
  assertEquals(suggestBank('Carteira'), null)
  assertEquals(bankNameByCode('341'), 'Itaú')
})

Deno.test('campos bancários: limpa, completa nome do banco e valida', () => {
  const r = normalizeBankFields({ bank_code: '336', branch: ' 0001 ', account_number: '1234.567-8', account_kind: 'checking', holder_name: ' Fernando ', holder_document: '529.982.247-25' })
  assertEquals(r, { fields: { bank_code: '336', bank_name: 'C6 Bank', branch: '0001', account_number: '1234567-8', account_kind: 'checking', holder_name: 'Fernando', holder_document: CPF, notes: null } })
  assertEquals(normalizeBankFields({ bank_code: '1' }), { fields: { bank_code: '001', bank_name: 'Banco do Brasil', branch: null, account_number: null, account_kind: null, holder_name: null, holder_document: null, notes: null } })
  assertEquals(normalizeBankFields({ bank_code: '1234' }), { error: 'Código do banco tem 3 dígitos (ex.: 336).' })
  assertEquals(normalizeBankFields({ branch: 'ab' }), { error: 'Agência: só números, com dígito opcional (ex.: 0001 ou 1234-5).' })
  assertEquals(normalizeBankFields({ account_number: '12-345' }), { error: 'Conta: só números, com dígito opcional (ex.: 12345678-9).' })
  assertEquals(normalizeBankFields({ holder_document: '123' }), { error: 'CPF/CNPJ do titular inválido.' })
  assertEquals(normalizeBankFields({ account_number: '12345-x' }).hasOwnProperty('fields'), true)
})

Deno.test('texto pra copiar e "tem algo preenchido"', () => {
  const f = { bank_code: '336', bank_name: 'C6 Bank', branch: '0001', account_number: '1234567-8', account_kind: 'checking' as const, holder_name: 'Fernando', holder_document: CPF, notes: null }
  assertEquals(bankDetailsText(f, [{ key_type: 'email', key_value: 'a@b.co', label: 'principal' }]),
    'Banco: 336 - C6 Bank\nAgência: 0001\nConta corrente: 1234567-8\nTitular: Fernando\nCPF: 529.982.247-25\nPix (E-mail · principal): a@b.co')
  assertEquals(hasAnyBankField(f), true)
  assertEquals(hasAnyBankField({ notes: 'só nota' }), false)
  assertEquals(hasAnyBankField(null), false)
})
