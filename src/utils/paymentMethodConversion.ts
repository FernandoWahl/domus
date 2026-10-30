// Mover lançamento entre conta e cartão (mesma linha de `transactions`, troca
// account_id ↔ credit_card_id/invoice_id). O usuário revisa no modal do lado
// de destino antes de salvar — aqui só a regra de quando dá pra mover.
// Função pura para dar pra testar sem Supabase.

export type ConversionTarget = 'card' | 'account';

export interface ConvertibleTx {
  type: string;
  account_id?: string | null;
  credit_card_id?: string | null;
  recurrence_id?: string | null;
  installment_group_id?: string | null;
  categories?: { name?: string | null } | null;
}

// Pagamento de fatura é a perna que liga conta e cartão — não muda de lado.
const CARD_PAYMENT_CATEGORIES = new Set(['Pagamento Cartão', 'Pagamento Antecipado']);

/** Para onde o lançamento pode ir, ou null se não pode ser movido. */
export const conversionTarget = (tx: ConvertibleTx | null | undefined): ConversionTarget | null => {
  if (!tx || (tx.type !== 'income' && tx.type !== 'expense')) return null;
  // Série (fixa/parcelada): cada ocorrência tem fatura própria; fica de fora.
  if (tx.recurrence_id || tx.installment_group_id) return null;
  if (CARD_PAYMENT_CATEGORIES.has(tx.categories?.name ?? '')) return null;
  if (tx.account_id && !tx.credit_card_id) return 'card';
  if (tx.credit_card_id && !tx.account_id) return 'account';
  return null;
};

/** Quanto o lançamento pesa no total da fatura: despesa soma, estorno abate. */
export const invoiceSignedAmount = (type: string, amount: number): number =>
  type === 'expense' ? Math.abs(amount) : -Math.abs(amount);

/** Sair do cartão só com a fatura aberta: fechada/paga já foi cobrada. */
export const canLeaveInvoice = (status: string | null | undefined): boolean =>
  !status || status === 'open';
