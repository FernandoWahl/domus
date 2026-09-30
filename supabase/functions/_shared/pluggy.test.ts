import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import { accountKindOf, bankChanged, chunk, directionOf, feedEntryDiffers, mapAccountSnapshot, mapTransaction } from './pluggy.ts';

Deno.test('feedEntryDiffers: igual ao que está gravado não regrava; valor, status ou updatedAt mudam', () => {
  const tx = {
    id: 'tx-9', date: '2026-09-15T12:30:00.000Z', amount: -250, type: 'DEBIT', description: 'Dinheiro retirado Casa',
    category: 'Transfer - Internal', status: 'POSTED', updatedAt: '2026-09-15T12:31:00.000Z',
    creditCardMetadata: { totalAmount: '500.00' },
  };
  const next = mapTransaction(tx, 'bank');
  // Como volta do banco: numeric pode vir como texto, campos sem valor como null.
  const stored = { ...next, amount: '250.00', installment_total_amount: '500.00', raw: { ...tx } };
  assertEquals(feedEntryDiffers(stored, next), false);
  assertEquals(feedEntryDiffers({ ...stored, amount: '260.00' }, next), true);
  assertEquals(feedEntryDiffers({ ...stored, bank_status: 'PENDING' }, next), true);
  assertEquals(feedEntryDiffers({ ...stored, raw: { ...tx, updatedAt: '2026-09-14T00:00:00.000Z' } }, next), true);
  assertEquals(feedEntryDiffers({ ...stored, merchant_name: undefined }, next), false);
});

Deno.test('accountKindOf: CREDIT é cartão, o resto é conta', () => {
  assertEquals(accountKindOf({ type: 'CREDIT' }), 'credit');
  assertEquals(accountKindOf({ type: 'BANK' }), 'bank');
  assertEquals(accountKindOf({}), 'bank');
});

Deno.test('directionOf: conta segue DEBIT/CREDIT, sem type vale o sinal', () => {
  assertEquals(directionOf({ type: 'DEBIT', amount: -10 }, 'bank'), 'out');
  assertEquals(directionOf({ type: 'CREDIT', amount: 10 }, 'bank'), 'in');
  assertEquals(directionOf({ amount: -3 }, 'bank'), 'out');
  assertEquals(directionOf({ amount: 3 }, 'bank'), 'in');
});

Deno.test('directionOf: cartão segue o sinal (compra negativa), ignora type', () => {
  assertEquals(directionOf({ type: 'CREDIT', amount: -186.4 }, 'credit'), 'out');
  assertEquals(directionOf({ type: 'DEBIT', amount: 500 }, 'credit'), 'in');
});

Deno.test('mapTransaction: valor positivo, parcela, fatura, pendente e nome do estabelecimento', () => {
  const m = mapTransaction({
    id: 'tx-1',
    date: '2026-09-28T12:14:00.000Z',
    amount: -161.004,
    description: 'AMAZON MARKETPLACE',
    category: 'Shopping',
    status: 'PENDING',
    merchant: { name: 'AMAZON SERVICOS' },
    creditCardMetadata: { installmentNumber: 2, totalInstallments: 6, totalAmount: -966, purchaseDate: '2026-07-12T03:00:00.000Z', billId: 'bill-9' },
  }, 'credit');
  assertEquals(m.pluggy_transaction_id, 'tx-1');
  assertEquals(m.amount, 161);
  assertEquals(m.direction, 'out');
  assertEquals(m.bank_status, 'PENDING');
  assertEquals(m.installment_number, 2);
  assertEquals(m.installment_total, 6);
  assertEquals(m.pluggy_bill_id, 'bill-9');
  assertEquals(m.installment_total_amount, 966);
  assertEquals(m.purchase_date, '2026-07-12');
  assertEquals(m.merchant_name, 'Amazon Servicos');
  assertEquals(m.bank_category, 'Shopping');
});

Deno.test('mapTransaction: sem merchant fica null (a tela usa a descrição); status padrão POSTED', () => {
  const m = mapTransaction({ id: 7, date: '2026-09-01', amount: 20, type: 'CREDIT', description: 'PIX RECEBIDO' }, 'bank');
  assertEquals(m.pluggy_transaction_id, '7');
  assertEquals(m.merchant_name, null);
  assertEquals(m.bank_status, 'POSTED');
  assertEquals(m.installment_number, null);
  assertEquals(m.installment_total_amount, null);
  assertEquals(m.purchase_date, null);
});

Deno.test('mapTransaction: nome com minúsculas é mantido como veio', () => {
  const m = mapTransaction({ id: 'x', date: '2026-09-01', amount: -5, merchant: { name: 'iFood' } }, 'bank');
  assertEquals(m.merchant_name, 'iFood');
});

Deno.test('mapAccountSnapshot: limites e datas do cartão', () => {
  const s = mapAccountSnapshot({
    type: 'CREDIT', name: 'Ultravioleta', number: 917, balance: 2844.1,
    creditData: { creditLimit: 10000, availableCreditLimit: 7155.9, balanceCloseDate: '2026-10-03T00:00:00Z', balanceDueDate: '2026-10-10' },
  });
  assertEquals(s.kind, 'credit');
  assertEquals(s.number, '917');
  assertEquals(s.credit_limit, 10000);
  assertEquals(s.balance_close_date, '2026-10-03');
  assertEquals(s.balance_due_date, '2026-10-10');
});

Deno.test('bankChanged: só valor ou data importam', () => {
  const prev = { amount: '55.90', date: '2026-09-27T00:00:00.000Z' };
  assertEquals(bankChanged(prev, { amount: 55.9, date: '2026-09-27T00:00:00Z' }), false);
  assertEquals(bankChanged(prev, { amount: 59.9, date: '2026-09-27T00:00:00Z' }), true);
  assertEquals(bankChanged(prev, { amount: 55.9, date: '2026-09-28T00:00:00Z' }), true);
});

Deno.test('chunk: divide ids em lotes (evita URL gigante no filtro in.)', () => {
  const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`);
  const parts = chunk(ids);
  assertEquals(parts.map((p) => p.length), [100, 100, 50]);
  assertEquals(parts.flat(), ids);
  assertEquals(chunk([]), []);
});
