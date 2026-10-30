// Curva do saldo do mês no Resumo: linha real (só efetivadas) até hoje e
// linha prevista (efetivadas + pendentes + faturas a pagar) de hoje até o fim
// do mês. Mesma regra de saldo do banco (migration 20260924150000):
// despesa −(valor + taxa), receita valor − taxa, transferência valor − taxa.
// Função pura para dar pra testar sem Supabase.

export type ProjectionMode = 'past' | 'current' | 'future';

export interface BalanceEvent {
  /** Dia YYYY-MM-DD dentro do mês. */
  day: string;
  effect: number;
  done: boolean;
}

export interface ProjectionInput {
  /** Primeiro dia do mês, YYYY-MM-DD. */
  monthStart: string;
  daysInMonth: number;
  /** Hoje, YYYY-MM-DD (fuso local). */
  today: string;
  /** Saldo antes do dia 1 (efetivadas; no mês futuro, já com o previsto). */
  base: number;
  /** Transações das contas no mês e faturas a pagar que vencem nele. */
  events: BalanceEvent[];
  /** Pendentes vencidas antes do dia 1 (só conta no mês corrente). */
  overdueBeforeMonth: number;
}

export interface Projection {
  mode: ProjectionMode;
  /** Saldo real por dia (null depois de hoje). */
  actual: (number | null)[];
  /** Saldo previsto por dia (null antes de hoje). */
  projected: (number | null)[];
  /** Índice do dia de hoje; -1 no mês futuro, último dia no passado. */
  todayIndex: number;
  startBalance: number;
  todayBalance: number;
  endBalance: number;
  min: { value: number; index: number };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export const balanceEffect = (type: string, amount: number, fees: number | null | undefined): number => {
  const fee = Math.abs(Number(fees) || 0);
  const value = Number(amount) || 0;
  if (type === 'expense') return -(Math.abs(value) + fee);
  if (type === 'transfer') return value - fee;
  return Math.abs(value) - fee;
};

export const projectionMode = (monthStart: string, daysInMonth: number, today: string): ProjectionMode => {
  const monthEnd = `${monthStart.slice(0, 8)}${String(daysInMonth).padStart(2, '0')}`;
  if (today < monthStart) return 'future';
  if (today > monthEnd) return 'past';
  return 'current';
};

export interface BalanceSeriesInput {
  /** Dias consecutivos YYYY-MM-DD, em ordem. */
  days: string[];
  today: string;
  /** Saldo antes do primeiro dia (efetivadas; se todos os dias são futuros, já com o previsto). */
  base: number;
  events: BalanceEvent[];
  /** Pendentes vencidas antes do primeiro dia (só contam quando hoje está no período). */
  overdueBefore: number;
}

/** Curva real/prevista sobre qualquer sequência de dias (mês, semana, quinzena). */
export const buildBalanceSeries = (input: BalanceSeriesInput): Projection => {
  const { days, today, base, events, overdueBefore } = input;
  const n = days.length;
  const indexOf = new Map(days.map((d, i) => [d, i]));
  const mode: ProjectionMode = today < days[0] ? 'future' : today > days[n - 1] ? 'past' : 'current';
  const done = new Array<number>(n).fill(0);
  const pending = new Array<number>(n).fill(0);
  events.forEach((e) => {
    const index = indexOf.get(e.day);
    if (index === undefined || !Number.isFinite(e.effect)) return;
    if (e.done) done[index] += e.effect;
    else pending[index] += e.effect;
  });

  const actual: (number | null)[] = new Array(n).fill(null);
  const projected: (number | null)[] = new Array(n).fill(null);
  let running = base;
  let todayIndex: number;
  let endBalance: number;
  let min = { value: Infinity, index: 0 };
  const track = (value: number, index: number) => {
    if (value < min.value) min = { value, index };
  };

  if (mode === 'past') {
    todayIndex = n - 1;
    for (let i = 0; i < n; i++) {
      running = round2(running + done[i]);
      actual[i] = running;
      track(running, i);
    }
    endBalance = running;
  } else if (mode === 'future') {
    todayIndex = -1;
    for (let i = 0; i < n; i++) {
      running = round2(running + done[i] + pending[i]);
      projected[i] = running;
      track(running, i);
    }
    endBalance = running;
  } else {
    todayIndex = indexOf.get(today) as number;
    // Pendente com data até hoje não aconteceu: entra na previsão amanhã.
    let carry = overdueBefore;
    for (let i = 0; i <= todayIndex; i++) {
      running = round2(running + done[i]);
      actual[i] = running;
      carry += pending[i];
    }
    projected[todayIndex] = running;
    track(running, todayIndex);
    for (let i = todayIndex + 1; i < n; i++) {
      running = round2(running + done[i] + pending[i] + (i === todayIndex + 1 ? carry : 0));
      projected[i] = running;
      track(running, i);
    }
    if (todayIndex === n - 1) running = round2(running + carry);
    endBalance = running;
    track(endBalance, n - 1);
  }

  const todayBalance = mode === 'future' ? base : (actual[todayIndex] as number);
  if (!Number.isFinite(min.value)) min = { value: endBalance, index: n - 1 };
  return { mode, actual, projected, todayIndex, startBalance: base, todayBalance, endBalance, min };
};

/** Dias YYYY-MM-DD de `start` a `end` (inclusive). */
export const dayKeysBetween = (start: string, end: string): string[] => {
  const keys: string[] = [];
  const cursor = new Date(`${start}T12:00:00`);
  const last = new Date(`${end}T12:00:00`);
  while (cursor <= last) {
    keys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return keys;
};

export const buildProjection = (input: ProjectionInput): Projection => {
  const monthEnd = `${input.monthStart.slice(0, 8)}${String(input.daysInMonth).padStart(2, '0')}`;
  return buildBalanceSeries({
    days: dayKeysBetween(input.monthStart, monthEnd),
    today: input.today,
    base: input.base,
    events: input.events,
    overdueBefore: input.overdueBeforeMonth,
  });
};

// ─── Receitas e despesas acumuladas no mês ──────────────────────────────────
// Duas linhas a mais no gráfico do saldo: quanto já entrou (receitas) e quanto já
// saiu (despesas) até cada dia. Mesma regra dos totais do mês (cartões de
// resumo): fora pagamento de fatura e contas fora do total.

export interface FlowEvent {
  /** Dia YYYY-MM-DD. */
  day: string;
  income: number;
  expense: number;
}

export interface FlowSeries {
  /** Receitas acumuladas até cada dia. */
  income: number[];
  /** Despesas acumuladas até cada dia. */
  expense: number[];
}

/** Acumulado por dia sobre qualquer sequência de dias; eventos fora dela são ignorados. */
export const buildFlowSeries = (days: string[], events: FlowEvent[]): FlowSeries => {
  const indexOf = new Map(days.map((d, i) => [d, i]));
  const income = new Array<number>(days.length).fill(0);
  const expense = new Array<number>(days.length).fill(0);
  events.forEach((e) => {
    const index = indexOf.get(e.day);
    if (index === undefined) return;
    if (Number.isFinite(e.income)) income[index] += e.income;
    if (Number.isFinite(e.expense)) expense[index] += e.expense;
  });
  let incomeTotal = 0;
  let expenseTotal = 0;
  for (let i = 0; i < days.length; i++) {
    incomeTotal = round2(incomeTotal + income[i]);
    expenseTotal = round2(expenseTotal + expense[i]);
    income[i] = incomeTotal;
    expense[i] = expenseTotal;
  }
  return { income, expense };
};

// ─── Resultado do mês pelo vencimento da fatura ─────────────────────────────
// Compra no cartão de crédito conta no mês em que a fatura vence (é quando o
// dinheiro sai de verdade), não no mês da compra. Lançamento em conta, cartão
// benefício (pré-pago, sem fatura a pagar) e cartão sem fatura ficam pela data.

export interface CashBasisTx {
  date: string;
  credit_card_id?: string | null;
  invoice_id?: string | null;
  invoices?: { due_date?: string | null } | null;
}

/** Conta pela data do lançamento (não pela fatura)? */
export const countsByDate = (tx: CashBasisTx, billedCardIds: Set<string>): boolean =>
  !tx.credit_card_id || !tx.invoice_id || !billedCardIds.has(tx.credit_card_id);

/** Dia em que o lançamento pesa no resultado: vencimento da fatura ou a própria data. */
export const cashBasisDay = (tx: CashBasisTx, billedCardIds: Set<string>): string => {
  const due = tx.invoices?.due_date ? String(tx.invoices.due_date).slice(0, 10) : '';
  return !countsByDate(tx, billedCardIds) && due ? due : tx.date.slice(0, 10);
};

/**
 * Lançamentos que entram no resultado do mês [start, end] (YYYY-MM-DD):
 * os datados no mês que contam pela data + os de cartão cuja fatura vence no mês
 * (`invoiceTxs` precisa trazer `invoices.due_date`).
 */
export const cashBasisTransactions = <T extends CashBasisTx>(
  datedInMonth: T[],
  invoiceTxs: T[],
  billedCardIds: Set<string>,
  start: string,
  end: string,
): T[] => [
  ...datedInMonth.filter((tx) => countsByDate(tx, billedCardIds)),
  ...invoiceTxs.filter((tx) => {
    if (countsByDate(tx, billedCardIds)) return false;
    const day = cashBasisDay(tx, billedCardIds);
    return day >= start && day <= end;
  }),
];
