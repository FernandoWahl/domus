// Regra pura de "em que fatura cai esta data" (sem Supabase — testável).
import type { InvoicePeriod } from './cardInvoicePeriod';

// Espelho de compute_invoice_period_for_card (SQL) pra prévia no formulário
// (ex.: "Parcela 2/6 → Nov/2026") sem uma chamada por data. Se a regra mudar
// lá, mudar aqui.
export interface PeriodCard {
  card_type?: string | null;
  closing_day?: number | null;
  due_day?: number | null;
  is_closing_date_dynamic?: boolean | null;
  closing_days_buffer?: number | null;
}

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Soma meses como o Postgres (date + interval 'N month'): limita ao último dia.
const addMonthsYmd = (y: number, m: number, d: number, n: number) => {
  const index = m - 1 + n;
  const year = y + Math.floor(index / 12);
  const month = (((index % 12) + 12) % 12) + 1;
  return { y: year, m: month, d: Math.min(d, lastDay(year, month)) };
};

const ymdKey = (p: { y: number; m: number; d: number }) => p.y * 10000 + p.m * 100 + p.d;

export function invoicePeriodForDate(card: PeriodCard, isoDate: string): InvoicePeriod | null {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;

  if (card.card_type === 'benefit') return { month: m, year: y };

  if (card.is_closing_date_dynamic) {
    const dueDay = Number(card.due_day) || 1;
    // make_date(ano, mês, due_day); dia inexistente → último dia do mês.
    let due = dueDay > lastDay(y, m) ? { y, m, d: lastDay(y, m) } : { y, m, d: dueDay };
    if (dueDay < d) due = addMonthsYmd(due.y, due.m, due.d, 1);
    const buffer = card.closing_days_buffer ?? 10;
    const closingDate = new Date(Date.UTC(due.y, due.m - 1, due.d - buffer));
    const closing = { y: closingDate.getUTCFullYear(), m: closingDate.getUTCMonth() + 1, d: closingDate.getUTCDate() };
    const target = ymdKey({ y, m, d }) > ymdKey(closing) ? addMonthsYmd(due.y, due.m, due.d, 1) : due;
    return { month: target.m, year: target.y };
  }

  // Fixo: fechamento no dia closing_day deste mês (dia inexistente → último
  // dia); compra no dia do fechamento já vai pra próxima. Se fecha no mês
  // ANTERIOR ao vencimento (closing_day >= due_day, ex.: fecha 29, vence 4),
  // a fatura anda +1 mês.
  const closingDay = Math.max(Number(card.closing_day) || 1, 1);
  let shift = d >= Math.min(closingDay, lastDay(y, m)) ? 1 : 0;
  if (closingDay >= (Number(card.due_day) || 1)) shift += 1;
  const target = addMonthsYmd(y, m, 1, shift);
  return { month: target.m, year: target.y };
}
