// Exibição de transações nas listagens (Despesas, Receitas, Transferências e
// Extrato): valor com sinal, tom de cor, transferência como "origem → destino"
// e o resumo do mês. Regras de valor iguais às do saldo
// (transaction_balance_effect): despesa = valor + taxa, receita = valor − taxa.

import { restSliceLabel } from './chartTheme';

// Colunas extras do select para montar a transferência numa linha só.
export const TRANSFER_LEGS_SELECT = `
  transfer_out:transfers!transfers_origin_transaction_id_fkey (
    destination_transaction_id,
    leg:transactions!transfers_destination_transaction_id_fkey ( accounts:accounts!transactions_account_id_fkey (name) )
  ),
  transfer_in:transfers!transfers_destination_transaction_id_fkey (
    origin_transaction_id,
    leg:transactions!transfers_origin_transaction_id_fkey ( accounts:accounts!transactions_account_id_fkey (name) )
  )`;

export type AmountTone = 'out' | 'in' | 'transfer' | 'muted';

/* eslint-disable @typescript-eslint/no-explicit-any -- linhas cruas do Supabase (sem tipos gerados) */
type Tx = Record<string, any>;

const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatBRL = (value: number) => brlFormatter.format(value || 0);

// Valor absoluto do lançamento, já com taxa (o que de fato saiu/entrou).
export const displayValue = (tx: Tx): number => {
  const value = Math.abs(Number(tx.amount) || 0);
  const fees = Math.abs(Number(tx.fees) || 0);
  if (tx.type === 'expense') return value + fees;
  if (tx.type === 'income') return value - fees;
  return value;
};

// Efeito com sinal no saldo da conta (transferência: saída negativa).
export const signedValue = (tx: Tx): number => {
  if (tx.type === 'expense') return -displayValue(tx);
  if (tx.type === 'income') return displayValue(tx);
  return (Number(tx.amount) || 0) - Math.abs(Number(tx.fees) || 0);
};

export const amountTone = (tx: Tx): AmountTone => {
  if (!tx.done) return 'muted';
  if (tx.type === 'expense') return 'out';
  if (tx.type === 'income') return 'in';
  return 'transfer';
};

// "− R$ 10,00" / "+ R$ 10,00"; sem sinal quando `unsigned` (listas de um tipo só).
export const formatSigned = (value: number, unsigned = false): string => {
  if (unsigned) return formatBRL(Math.abs(value));
  if (value < 0) return `− ${formatBRL(Math.abs(value))}`;
  if (value > 0) return `+ ${formatBRL(value)}`;
  return formatBRL(0);
};

export interface TransferInfo {
  role: 'origin' | 'destination';
  from: string;
  to: string;
  partnerId: string | null;
}

export const transferInfo = (tx: Tx): TransferInfo | null => {
  if (tx.type !== 'transfer') return null;
  const own = tx.accounts?.name ?? 'Conta';
  const out = tx.transfer_out?.[0];
  if (out) return { role: 'origin', from: own, to: out.leg?.accounts?.name ?? '?', partnerId: out.destination_transaction_id ?? null };
  const inn = tx.transfer_in?.[0];
  if (inn) return { role: 'destination', from: inn.leg?.accounts?.name ?? '?', to: own, partnerId: inn.origin_transaction_id ?? null };
  return { role: Number(tx.amount) < 0 ? 'origin' : 'destination', from: own, to: '?', partnerId: null };
};

// Lista de transferências: uma linha por transferência (fica a perna de
// origem); a de destino só aparece quando a origem não veio (outro filtro).
export const collapseTransferLegs = <T extends Tx>(rows: T[]): T[] => {
  const ids = new Set(rows.map((r) => r.id));
  return rows.filter((row) => {
    const info = transferInfo(row);
    if (!info || info.role === 'origin') return true;
    return !(info.partnerId && ids.has(info.partnerId));
  });
};

// Cor da categoria (ou do tipo) para o ícone da linha.
export const accentColor = (tx: Tx): string => {
  if (tx.categories?.color) return tx.categories.color;
  if (tx.type === 'income') return '#22c55e';
  if (tx.type === 'transfer') return '#60a5fa';
  return '#f43f5e';
};

export interface SummarySlice {
  key: string;
  label: string;
  color: string;
  value: number;
  pct: number;
}

export interface MonthSummary {
  total: number;
  done: number;
  pending: number;
  pendingCount: number;
  nextPending: { name: string; date: string } | null;
  slices: SummarySlice[];
}

const OTHER_COLOR = '#78716c';

// Resumo do mês para Despesas/Receitas/Transferências. Fatias = categorias
// (ou destino, na transferência): as 3 maiores + "Demais (N)".
export const summarizeMonth = (rows: Tx[], kind: 'expense' | 'income' | 'transfer', todayIso: string): MonthSummary => {
  let total = 0;
  let done = 0;
  let pendingCount = 0;
  let nextPending: MonthSummary['nextPending'] = null;
  const groups = new Map<string, { label: string; color: string; value: number }>();

  for (const tx of rows) {
    const value = displayValue(tx);
    total += value;
    if (tx.done) {
      done += value;
    } else {
      pendingCount++;
      const due = String(tx.due_date || tx.date || '').slice(0, 10);
      if (due >= todayIso && (!nextPending || due < nextPending.date)) {
        nextPending = { name: tx.merchant_name || 'Sem descrição', date: due };
      }
    }
    const key = kind === 'transfer'
      ? (transferInfo(tx)?.to ?? '?')
      : (tx.categories?.id ?? 'none');
    const label = kind === 'transfer' ? key : (tx.categories?.name ?? 'Sem categoria');
    const color = kind === 'transfer' ? '' : (tx.categories?.color ?? OTHER_COLOR);
    const current = groups.get(key) ?? { label, color, value: 0 };
    current.value += value;
    groups.set(key, current);
  }

  const TRANSFER_COLORS = ['#60a5fa', '#34d399', '#c084fc'];
  const sorted = [...groups.entries()].sort((a, b) => b[1].value - a[1].value);
  const top = sorted.slice(0, 3).map(([key, g], i) => ({
    key,
    label: g.label,
    color: kind === 'transfer' ? TRANSFER_COLORS[i] : g.color,
    value: g.value,
  }));
  const restGroups = sorted.slice(3);
  const rest = restGroups.reduce((sum, [, g]) => sum + g.value, 0);
  if (rest > 0) top.push({ key: '__other__', label: restSliceLabel(restGroups.length), color: OTHER_COLOR, value: rest });

  const slices = top.map((s) => ({ ...s, pct: total > 0 ? Math.round((s.value / total) * 100) : 0 }));
  return { total, done, pending: total - done, pendingCount, nextPending, slices };
};
/* eslint-enable @typescript-eslint/no-explicit-any */
