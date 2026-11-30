import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { normalizeClassifyOps, parseMonth } from './cato-fixed-expenses.ts'

const known = new Set(['merchant|conta vivo|cat-1', 'payable|p-1', 'installment|g-1'])

Deno.test('parseMonth aceita YYYY-MM e YYYY-MM-DD', () => {
  assertEquals(parseMonth('2027-02'), '2027-02-01')
  assertEquals(parseMonth('2027-02-15'), '2027-02-01')
  assertEquals(parseMonth('2027-13'), undefined)
  assertEquals(parseMonth('fev/2027'), undefined)
  assertEquals(parseMonth(undefined), undefined)
})

Deno.test('confirma, descarta e volta para a confirmar candidatos conhecidos', () => {
  const r = normalizeClassifyOps([
    { source: 'merchant', source_ref: 'conta vivo|cat-1', status: 'confirmed', label: 'Vivo', expected_amount: 340.004 },
    { source: 'payable', source_ref: 'p-1', status: 'dismissed' },
    { source: 'installment', source_ref: 'g-1', status: 'reset' },
  ], known)
  assert('ops' in r)
  assertEquals(r.ops.map((o) => o.status), ['confirmed', 'dismissed', 'reset'])
  assertEquals(r.ops[0].expected_amount, 340)
  assertEquals(r.ops[0].label, 'Vivo')
})

Deno.test('recusa candidato que não existe no espaço', () => {
  const r = normalizeClassifyOps([{ source: 'merchant', source_ref: 'outra loja|x', status: 'confirmed' }], known)
  assert('error' in r)
  assert(r.error.includes('não está entre'))
})

Deno.test('item manual novo: gera referência e exige nome, valor e tipo', () => {
  const ok = normalizeClassifyOps([{ source: 'manual', status: 'confirmed', label: 'Energia', kind: 'fixed', expected_amount: 370 }], known)
  assert('ops' in ok)
  assertEquals(ok.ops[0].source_ref.length, 36)

  const noAmount = normalizeClassifyOps([{ source: 'manual', status: 'confirmed', label: 'Energia', kind: 'fixed' }], known)
  assert('error' in noAmount)
  const termNoEnd = normalizeClassifyOps([{ source: 'manual', status: 'confirmed', label: 'Curso', kind: 'term', expected_amount: 200 }], known)
  assert('error' in termNoEnd)
  const dismissedNew = normalizeClassifyOps([{ source: 'manual', status: 'dismissed', label: 'X', kind: 'fixed', expected_amount: 1 }], known)
  assert('error' in dismissedNew)
})

Deno.test('valida valores, tipo, fim e lista', () => {
  assert('error' in normalizeClassifyOps([], known))
  assert('error' in normalizeClassifyOps('x', known))
  assert('error' in normalizeClassifyOps([{ source: 'payable', source_ref: 'p-1', status: 'confirmed', expected_amount: -1 }], known))
  assert('error' in normalizeClassifyOps([{ source: 'payable', source_ref: 'p-1', status: 'confirmed', kind: 'outro' }], known))
  assert('error' in normalizeClassifyOps([{ source: 'payable', source_ref: 'p-1', status: 'confirmed', ends_on: '03/2027' }], known))
  assert('error' in normalizeClassifyOps([{ source: 'payable', source_ref: 'p-1', status: 'talvez' }], known))
  const end = normalizeClassifyOps([{ source: 'payable', source_ref: 'p-1', status: 'confirmed', kind: 'term', ends_on: '2038-09' }], known)
  assert('ops' in end)
  assertEquals(end.ops[0].ends_on, '2038-09-01')
})
