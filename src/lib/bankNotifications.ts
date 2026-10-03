// Notificações do celular (Android) que viraram "lançamentos pendentes" em
// Lançamentos › A conferir. Partes puras: tipos, dia local e o pré-preenchimento
// dos formulários de lançamento. A busca no banco está em
// composables/useBankNotifications.ts.

export type BankNotificationStatus = 'pending' | 'imported' | 'ignored';

export interface BankNotification {
  id: string;
  workspace_id: string;
  package_name: string;
  app_label: string | null;
  raw_title: string | null;
  raw_text: string | null;
  amount: number | string;
  direction: 'in' | 'out' | null;
  kind: 'card_purchase' | 'pix_in' | 'pix_out' | 'boleto' | 'other' | null;
  merchant: string | null;
  card_last4: string | null;
  /** Hora em que a notificação chegou ao aparelho. */
  posted_at: string;
  status: BankNotificationStatus;
  transaction_id: string | null;
  suggested_account_id: string | null;
  suggested_credit_card_id: string | null;
  decided_at: string | null;
}

/** Dia local (YYYY-MM-DD) de um instante ISO — o dia que a pessoa viveu, não o UTC. */
export const localDay = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Nome mostrado na lista: estabelecimento, senão o app, senão o pacote. */
export const notificationTitle = (n: Pick<BankNotification, 'merchant' | 'app_label' | 'package_name'>): string =>
  n.merchant?.trim() || n.app_label?.trim() || n.package_name;

export const KIND_LABEL: Record<NonNullable<BankNotification['kind']>, string> = {
  card_purchase: 'Compra no cartão',
  pix_in: 'Pix recebido',
  pix_out: 'Pix enviado',
  boleto: 'Boleto',
  other: 'Movimentação',
};

export interface TransactionPrefill {
  type: 'income' | 'expense';
  amount: number;
  description: string;
  /** Dia (YYYY-MM-DD) do lançamento: o da notificação. */
  date: string;
  /** Instante exato da notificação: vira a Data de Lançamento. */
  createdAt: string;
}

/**
 * O que o formulário de lançamento recebe. Entrada vira receita; saída (ou
 * sentido desconhecido) vira despesa. Datas partem de quando a notificação chegou.
 */
export const prefillFor = (n: BankNotification): TransactionPrefill => ({
  type: n.direction === 'in' ? 'income' : 'expense',
  amount: Math.abs(Number(n.amount)) || 0,
  description: notificationTitle(n),
  date: localDay(n.posted_at),
  createdAt: new Date(n.posted_at).toISOString(),
});
