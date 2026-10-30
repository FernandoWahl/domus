// Timeline (tela /timeline): saldo ao fim de cada dia e o que mexeu nele.
// Dois jeitos de contar compra no cartão:
// - 'payment' (padrão): o que sai da conta de verdade. A fatura pesa no
//   vencimento; a compra no cartão não aparece (já está dentro da fatura).
// - 'spend': simulação com a compra no dia em que foi feita. Fatura e
//   pagamento de fatura saem, pra não contar duas vezes; cartão benefício
//   (pré-pago, não sai da conta) fica de fora.
// Função pura para dar pra testar sem Supabase.
import type { Projection } from './dashboardProjection.ts';

export type CardMode = 'payment' | 'spend';

export interface TimelineEntry {
  /** Dia YYYY-MM-DD. */
  day: string;
  layer: 'conta' | 'cartao' | 'fatura';
  /** Com sinal: saída negativa. */
  value: number;
  /** Perna de pagamento de fatura (na conta ou no cartão). */
  cardPayment?: boolean;
  /** Compra em cartão benefício. */
  benefitCard?: boolean;
}

export interface TimelineDay<T> {
  day: string;
  items: T[];
  inflow: number;
  /** Positivo. */
  outflow: number;
  /** Saldo ao fim do dia. */
  balance: number;
  /** Depois de hoje (ou mês futuro): ainda é previsão. */
  projected: boolean;
  turnsNegative: boolean;
  turnsPositive: boolean;
}

export interface NegativeRun {
  start: string;
  end: string;
}

export interface TimelineResult<T> {
  days: TimelineDay<T>[];
  startBalance: number;
  endBalance: number;
  min: { value: number; day: string };
  negativeDays: number;
  runs: NegativeRun[];
  totalIn: number;
  totalOut: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** O lançamento aparece (e pesa) no modo escolhido? */
export const visibleIn = (item: TimelineEntry, mode: CardMode): boolean => {
  if (mode === 'payment') return item.layer !== 'cartao';
  if (item.cardPayment || item.layer === 'fatura') return false;
  return !(item.layer === 'cartao' && item.benefitCard);
};

/** Quanto o modo 'spend' muda o saldo em relação ao saldo real da conta. */
export const spendDelta = (item: TimelineEntry): number => {
  if (item.layer === 'fatura') return -item.value;
  if (item.layer === 'conta' && item.cardPayment) return -item.value;
  if (item.layer === 'cartao' && !item.cardPayment && !item.benefitCard) return item.value;
  return 0;
};

/**
 * Monta os dias a partir da curva real/prevista (buildBalanceSeries) e dos
 * lançamentos do período. No modo 'spend' o saldo é a curva real mais o
 * acumulado de `spendDelta`.
 */
export const buildTimeline = <T extends TimelineEntry>(
  series: Projection,
  days: string[],
  items: T[],
  mode: CardMode,
): TimelineResult<T> => {
  const byDay = new Map<string, T[]>(days.map((d) => [d, []]));
  const deltaByDay = new Map<string, number>();
  items.forEach((item) => {
    const list = byDay.get(item.day);
    if (!list) return;
    if (visibleIn(item, mode)) list.push(item);
    if (mode === 'spend') deltaByDay.set(item.day, (deltaByDay.get(item.day) || 0) + spendDelta(item));
  });

  const startBalance = series.startBalance;
  let delta = 0;
  let previous = startBalance;
  let totalIn = 0;
  let totalOut = 0;
  let min = { value: startBalance, day: days[0] ?? '' };
  let negativeDays = 0;
  const runs: NegativeRun[] = [];

  const result = days.map((day, i) => {
    delta = round2(delta + (deltaByDay.get(day) || 0));
    const real = series.projected[i] ?? series.actual[i] ?? previous;
    const balance = round2(real + delta);
    const list = byDay.get(day) || [];
    const inflow = round2(list.reduce((s, it) => s + Math.max(it.value, 0), 0));
    const outflow = round2(list.reduce((s, it) => s + Math.max(-it.value, 0), 0));
    totalIn += inflow;
    totalOut += outflow;
    if (i === 0 || balance < min.value) min = { value: balance, day };
    if (balance < 0) {
      negativeDays++;
      const last = runs[runs.length - 1];
      if (last && last.end === days[i - 1]) last.end = day;
      else runs.push({ start: day, end: day });
    }
    const entry: TimelineDay<T> = {
      day,
      items: list,
      inflow,
      outflow,
      balance,
      projected: series.mode === 'future' || (series.mode === 'current' && i > series.todayIndex),
      turnsNegative: previous >= 0 && balance < 0,
      turnsPositive: previous < 0 && balance >= 0,
    };
    previous = balance;
    return entry;
  });

  return {
    days: result,
    startBalance,
    endBalance: result.length ? result[result.length - 1].balance : startBalance,
    min,
    negativeDays,
    runs,
    totalIn: round2(totalIn),
    totalOut: round2(totalOut),
  };
};
