// Rodar: deno test tests/unit/payables.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  CHARGE_TEMPLATES, NO_CHARGES, PAYABLE_KINDS, computeCharges, financingSchedule, hasCharges, itemStatus, kindInfo, matchTemplate, splitInstallments, suggestedItem, summarizePayable,
} from '../../src/utils/payables.ts'

const rule = (value: string) => CHARGE_TEMPLATES.find((t) => t.value === value)!.rule

Deno.test('encargos: boleto do IPTU SP (200 dias, multa no teto de 20%)', () => {
  // Boleto real: principal 334,68, vencimento 14/03/2026, pago 30/09/2026 →
  // multa 66,93 (bate); juros 22,06 no boleto (Selic) vs 22,31 estimado a 1% a.m.
  const c = computeCharges(rule('iptu_sp'), 334.68, '2026-03-14', '2026-09-30')
  assertEquals(c.daysLate, 200)
  assertEquals(c.fine, 66.93)
  assertEquals(c.interest, 22.31)
  assertEquals(c.total, 89.24)
})

Deno.test('encargos: multa diária abaixo do teto', () => {
  const c = computeCharges(rule('iptu_sp'), 100, '2026-09-20', '2026-09-30')
  assertEquals([c.daysLate, c.fine, c.interest], [10, 3.3, 0.33])
})

Deno.test('encargos: multa fixa + juros de boleto comum', () => {
  const c = computeCharges(rule('boleto'), 500, '2026-09-01', '2026-10-01')
  assertEquals([c.fine, c.interest, c.total], [10, 5, 15])
})

Deno.test('encargos: em dia, sem regra ou sem saldo não cobra', () => {
  assertEquals(computeCharges(rule('boleto'), 500, '2026-09-30', '2026-09-30').total, 0)
  assertEquals(computeCharges(rule('boleto'), 500, '2026-10-05', '2026-09-30').total, 0)
  assertEquals(computeCharges(NO_CHARGES, 500, '2026-01-01', '2026-09-30').total, 0)
  assertEquals(computeCharges(null, 500, '2026-01-01', '2026-09-30').total, 0)
  assertEquals(computeCharges(rule('boleto'), 0, '2026-01-01', '2026-09-30').total, 0)
})

Deno.test('encargos: modelo reconhecido pela regra e regra vazia', () => {
  assertEquals(matchTemplate({ fine_mode: 'daily', fine_pct: 0.33, fine_cap_pct: 20, interest_monthly_pct: 1 }), 'iptu_sp')
  assertEquals(matchTemplate({ fine_mode: 'fixed', fine_pct: 10, fine_cap_pct: null, interest_monthly_pct: 1 }), 'custom')
  assertEquals(hasCharges(NO_CHARGES), false)
  assertEquals(hasCharges({ fine_mode: 'none', fine_pct: 0, fine_cap_pct: null, interest_monthly_pct: 1 }), true)
})

const TODAY = '2026-09-30'

Deno.test('status: pago, vencido e a vencer (vence hoje ainda não atrasou)', () => {
  assertEquals(itemStatus(100, 100, '2026-09-01', TODAY), 'paid')
  assertEquals(itemStatus(100, 99.999, '2026-09-01', TODAY), 'paid')
  assertEquals(itemStatus(100, 40, '2026-09-29', TODAY), 'overdue')
  assertEquals(itemStatus(100, 0, TODAY, TODAY), 'upcoming')
})

Deno.test('resumo com pagamento parcial, vencido e próximo', () => {
  const s = summarizePayable([
    { id: 'c', description: 'Cota 3', amount: 150, due_date: '2026-11-15', position: 3, paid: 0 },
    { id: 'a', description: 'Cota 1', amount: 150, due_date: '2026-09-15', position: 1, paid: 100 },
    { id: 'b', description: 'Cota 2', amount: 150, due_date: '2026-10-15', position: 2, paid: 0 },
  ], TODAY)
  assertEquals(s.items.map((i) => i.id), ['a', 'b', 'c'])
  assertEquals(s.total, 450)
  assertEquals(s.paid, 100)
  assertEquals(s.remaining, 350)
  assertEquals(s.overdue, 50)
  assertEquals(s.overdueCount, 1)
  assertEquals(s.paidCount, 0)
  assertEquals(s.next?.id, 'b')
  assertEquals(suggestedItem(s)?.id, 'a')
})

Deno.test('resumo sem itens', () => {
  const s = summarizePayable([], TODAY)
  assertEquals([s.total, s.remaining, s.overdue, s.next, suggestedItem(s)], [0, 0, 0, null, null])
})

Deno.test('parcelas: centavos da divisão vão na última', () => {
  const items = splitInstallments(100, 3, '2026-10-10', 'IPTU')
  assertEquals(items.map((i) => i.amount), [33.33, 33.33, 33.34])
  assertEquals(items.map((i) => i.description), ['IPTU 1/3', 'IPTU 2/3', 'IPTU 3/3'])
  assertEquals(items.map((i) => i.due_date), ['2026-10-10', '2026-11-10', '2026-12-10'])
})

Deno.test('parcelas: dia 31 cai no último dia de cada mês', () => {
  assertEquals(splitInstallments(90, 3, '2027-01-31', '').map((i) => i.due_date), ['2027-01-31', '2027-02-28', '2027-03-31'])
})

Deno.test('parcelas: 1 item usa só o rótulo; entrada inválida devolve vazio', () => {
  assertEquals(splitInstallments(80, 1, '2026-10-01', 'Cota única'), [{ description: 'Cota única', amount: 80, due_date: '2026-10-01' }])
  assertEquals(splitInstallments(0, 3, '2026-10-01', 'x'), [])
  assertEquals(splitInstallments(100, 0, '2026-10-01', 'x'), [])
  assertEquals(splitInstallments(100, 2, '', 'x'), [])
})

Deno.test('financiamento Price com o contrato real (CAIXA, 8,16% a.a., 144 meses)', () => {
  const input = { balance: 163213.67, annualRate: 8.16, months: 144, system: 'price' as const, referenceDate: '2026-09-10', dueDay: 10, insurance: 113.15, adminFee: 25 }
  const all = financingSchedule(input)
  assertEquals(all.length, 144)
  assertEquals(all[0], { number: 1, due_date: '2026-10-10', amortization: 671.21, interest: 1109.85, insurance: 113.15, admin_fee: 25, amount: 1919.21, balanceAfter: 162542.46 })
  assertEquals(all[143].due_date, '2038-09-10')
  assertEquals(all[143].balanceAfter, 0)
  assertEquals(Math.round(all.reduce((s, p) => s + p.amortization, 0) * 100) / 100, 163213.67)
  assertEquals(financingSchedule(input, 3).length, 3)
})

Deno.test('financiamento SAC: amortização constante, parcela cai', () => {
  const s = financingSchedule({ balance: 12000, annualRate: 12, months: 12, system: 'sac', referenceDate: '2027-01-31', dueDay: 31, insurance: 0, adminFee: 0 })
  assertEquals(s.map((p) => p.amortization).slice(0, 2), [1000, 1000])
  assertEquals([s[0].interest, s[1].interest], [120, 110])
  assertEquals([s[0].due_date, s[1].due_date], ['2027-02-28', '2027-03-31'])
  assertEquals(s[11].balanceAfter, 0)
})

Deno.test('financiamento: entrada inválida e taxa zero', () => {
  assertEquals(financingSchedule({ balance: 0, annualRate: 8, months: 10, system: 'price', referenceDate: '2026-01-10', dueDay: 10, insurance: 0, adminFee: 0 }), [])
  const z = financingSchedule({ balance: 1000, annualRate: 0, months: 4, system: 'price', referenceDate: '2026-01-10', dueDay: 10, insurance: 0, adminFee: 0 })
  assertEquals(z.map((p) => p.amount), [250, 250, 250, 250])
})

Deno.test('tipos: preset do financiamento entra no fluxo; desconhecido vira Outra', () => {
  assertEquals(kindInfo('financing').inCashflow, true)
  assertEquals(kindInfo('tax').chargeTemplate, 'iptu_sp')
  assertEquals(kindInfo('xyz').value, 'other')
  assertEquals(PAYABLE_KINDS.length, 8)
})

Deno.test('item sem vencimento (Pessoa): nunca vence, vai pro fim, sem encargos', () => {
  assertEquals(itemStatus(100, 0, null, TODAY), 'upcoming')
  const s = summarizePayable([
    { id: 'x', description: 'solto', amount: 100, due_date: null, position: 1, paid: 0 },
    { id: 'y', description: 'com data', amount: 50, due_date: '2026-09-01', position: 2, paid: 0 },
  ], TODAY)
  assertEquals(s.items.map((i) => i.id), ['y', 'x'])
  assertEquals(s.overdueCount, 1)
  assertEquals(computeCharges(CHARGE_TEMPLATES[1].rule, 100, null, TODAY).total, 0)
})
