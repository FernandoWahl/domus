// Reembolso ligado ao A pagar (ex.: sessões da psicóloga → pedido ao plano).
// Banco: supabase/migrations/20261113200000_receivable_payable_link.sql.
// Cálculos puros da tela: situação dos pedidos de uma dívida e o rascunho de
// um pedido novo.

const round2 = (n: number) => Math.round(n * 100) / 100;

export type CloseReason = 'full' | 'partial' | 'written_off' | 'cancelled';

export interface LinkedRequest {
  id: string;
  person: string;
  total_amount: number;
  closed_at: string | null;
  /** Glosa registrada no encerramento (20261113210000_receivable_close). */
  written_off_amount?: number | null;
  receivable_payments: { amount: number }[];
}

export interface ReimbursementSummary {
  /** Quantos pedidos existem pra esta dívida. */
  count: number;
  requested: number;
  received: number;
  /** Pedidos com valor ainda a receber (e não encerrados). */
  openCount: number;
  /** Quanto o plano não pagou (glosa) nos pedidos encerrados. */
  writtenOff: number;
  /** Quem reembolsa, sem repetir (pro texto do card). */
  payers: string[];
}

export const summarizeReimbursements = (requests: LinkedRequest[] | null | undefined): ReimbursementSummary => {
  const list = requests ?? [];
  let requested = 0;
  let received = 0;
  let openCount = 0;
  let writtenOff = 0;
  const payers: string[] = [];
  for (const r of list) {
    const total = Number(r.total_amount) || 0;
    const got = (r.receivable_payments ?? []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    requested += total;
    received += got;
    if (!r.closed_at && total - got > 0.005) openCount += 1;
    if (r.closed_at) writtenOff += Number(r.written_off_amount) || 0;
    const name = (r.person ?? '').trim();
    if (name && !payers.some((p) => p.toLowerCase() === name.toLowerCase())) payers.push(name);
  }
  return { count: list.length, requested: round2(requested), received: round2(received), openCount, writtenOff: round2(writtenOff), payers };
};

export interface RequestableItem {
  id: string;
  description: string | null;
  amount: number;
  due_date: string | null;
  status: 'paid' | 'overdue' | 'upcoming';
  /** Já está em algum pedido. */
  requested: boolean;
}

/** Itens que ainda podem entrar num pedido. */
export const availableItems = <T extends RequestableItem>(items: T[]): T[] => items.filter((i) => !i.requested);

/**
 * Seleção inicial: os itens já pagos e não pedidos (o plano só reembolsa o
 * que foi pago). Sem nenhum pago, começa vazio — a pessoa escolhe.
 */
export const defaultSelection = (items: RequestableItem[]): string[] =>
  availableItems(items).filter((i) => i.status === 'paid').map((i) => i.id);

export const selectionTotal = (items: RequestableItem[], selected: string[]): number => {
  const ids = new Set(selected);
  return round2(items.filter((i) => ids.has(i.id)).reduce((s, i) => s + (Number(i.amount) || 0), 0));
};

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthLabel = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}`;

/**
 * "Reembolso · Psicóloga · out/2026" (1 mês) ou "… · out–nov/2026"; sem datas,
 * só o credor. Usado como descrição sugerida do pedido.
 */
export const suggestDescription = (creditor: string, items: RequestableItem[], selected: string[]): string => {
  const ids = new Set(selected);
  const dates = items
    .filter((i) => ids.has(i.id) && i.due_date)
    .map((i) => (i.due_date as string).slice(0, 10))
    .sort((a, b) => a.localeCompare(b));
  const base = `Reembolso · ${creditor.trim()}`;
  if (!dates.length) return base;
  const first = monthLabel(dates[0]);
  const last = monthLabel(dates[dates.length - 1]);
  if (first === last) return `${base} · ${first}`;
  const sameYear = dates[0].slice(0, 4) === dates[dates.length - 1].slice(0, 4);
  return sameYear
    ? `${base} · ${first.split('/')[0]}–${last}`
    : `${base} · ${first}–${last}`;
};

export interface CloseInfo {
  label: string;
  /** Cor do selo. */
  tone: 'success' | 'warning' | 'danger' | 'neutral';
}

/**
 * Selo do a receber encerrado. Sem motivo (registro antigo) e 100% recebido
 * conta como "full".
 */
export const closeInfo = (reason: CloseReason | null | undefined, writtenOff: number, pct: number): CloseInfo => {
  const glosa = Number(writtenOff) || 0;
  const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  switch (reason) {
    case 'partial':
      return { label: `Recebido ${pct}% · não pago ${brl(glosa)}`, tone: 'warning' };
    case 'written_off':
      return { label: `Negado · não pago ${brl(glosa)}`, tone: 'danger' };
    case 'cancelled':
      return { label: 'Cancelado', tone: 'neutral' };
    default:
      return { label: '100% recebido', tone: 'success' };
  }
};

/**
 * O que acontece se encerrar agora (texto do modal): motivo que o banco vai
 * gravar e a glosa. Espelha close_receivable.
 */
export const previewClose = (total: number, received: number, cancel: boolean): { reason: CloseReason; writtenOff: number } => {
  const rest = Math.max(round2(total - received), 0);
  if (cancel) return { reason: 'cancelled', writtenOff: 0 };
  if (rest <= 0.005) return { reason: 'full', writtenOff: 0 };
  return { reason: received > 0 ? 'partial' : 'written_off', writtenOff: rest };
};
