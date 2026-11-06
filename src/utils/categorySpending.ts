// Pagamento de fatura só leva dinheiro da conta pro cartão: as compras já
// estão nas categorias delas (Alimentação, Transporte...). Somar o pagamento
// no total do mês contaria o mesmo gasto duas vezes. Vale para a perna da
// conta ("Pagamento Cartão") e para a perna do cartão ("Pagamento Antecipado").
// Função pura para dar pra testar sem Supabase.

const NOT_SPENDING_SYSTEM_KEYS = new Set(['card_payment', 'card_prepayment']);

/** A categoria entra no total/barra de gastos do mês? */
export const countsAsSpending = (systemKey: string | null | undefined): boolean =>
  !NOT_SPENDING_SYSTEM_KEYS.has(systemKey ?? '');

/** Participação (%) no total; null quando a categoria não entra no total. */
export const spendingShare = (value: number, total: number, counts: boolean): number | null => {
  if (!counts) return null;
  return total > 0 ? (value / total) * 100 : 0;
};
