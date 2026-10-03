// Limite do cartão: tudo que ainda não foi pago ocupa o limite — a fatura
// atual, as anteriores ainda em aberto/fechadas e as futuras (parcelas). Por
// isso o "livre" NUNCA depende de qual fatura está na tela: é o limite menos a
// soma de todas as faturas não pagas. Mesma regra do Início, dos Gráficos e da
// tela de Faturas.

export interface InvoiceAmount {
  credit_card_id?: string | null;
  status: string | null;
  total_amount: number | string | null;
}

/** Status de fatura que ainda pesam no limite (a paga já liberou). */
export const LIMIT_BLOCKING_STATUSES = ['open', 'closed'] as const;

/** Quanto uma fatura ocupa do limite: o total se não foi paga, senão 0. Fatura negativa (crédito) não "cria" limite. */
export const invoiceLimitUse = (invoice: InvoiceAmount): number =>
  (LIMIT_BLOCKING_STATUSES as readonly (string | null)[]).includes(invoice.status)
    ? Math.max(0, Number(invoice.total_amount) || 0)
    : 0;

/** Soma do que ocupa o limite entre as faturas dadas (de um cartão ou de vários). */
export const limitUsed = (invoices: InvoiceAmount[]): number =>
  invoices.reduce((sum, invoice) => sum + invoiceLimitUse(invoice), 0);

/** Mesmo cálculo agrupado por cartão: { [credit_card_id]: usado }. */
export const limitUsedByCard = (invoices: InvoiceAmount[]): Record<string, number> => {
  const byCard: Record<string, number> = {};
  for (const invoice of invoices) {
    if (!invoice.credit_card_id) continue;
    byCard[invoice.credit_card_id] = (byCard[invoice.credit_card_id] ?? 0) + invoiceLimitUse(invoice);
  }
  return byCard;
};
