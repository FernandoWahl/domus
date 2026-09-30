// Recorrência de transações — tipos e cálculos de prévia no front.
// As datas e valores espelham o banco (recurrence_occurrence_date e
// create_recurrence em supabase/migrations/20260925020000_recurrences.sql):
// se a regra mudar lá, mudar aqui.

export type RecurrenceKind = 'none' | 'fixed' | 'installment';
export type RecurrencePeriod = 'monthly' | 'daily' | 'weekly' | 'quarterly' | 'yearly' | 'custom';
export type RecurrenceValueMode = 'total' | 'parcel';
// Fim de semana/feriado: mantém, dia útil anterior ou próximo dia útil
// (adjust_business_day em 20260930030000_recurrence_business_day.sql).
export type BusinessDayRule = 'none' | 'previous' | 'next';

export interface RecurrenceValue {
  kind: RecurrenceKind;
  startNumber: number;
  totalCount: number;
  period: RecurrencePeriod;
  intervalDays: number;
  valueMode: RecurrenceValueMode;
  businessDayRule: BusinessDayRule;
}

export const MAX_OCCURRENCES = 120;

export const defaultRecurrence = (): RecurrenceValue => ({
  kind: 'none',
  startNumber: 1,
  totalCount: 2,
  period: 'monthly',
  intervalDays: 2,
  valueMode: 'total',
  businessDayRule: 'none',
});

export const BUSINESS_DAY_OPTIONS: { value: BusinessDayRule; label: string }[] = [
  { value: 'none', label: 'Manter a data' },
  { value: 'previous', label: 'Dia útil anterior' },
  { value: 'next', label: 'Próximo dia útil' },
];

// Mesmo critério de is_business_day no banco: sábado, domingo e feriado
// nacional (holidays) não são dia útil.
export const isBusinessDay = (iso: string, holidays: ReadonlySet<string>): boolean => {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow !== 0 && dow !== 6 && !holidays.has(iso);
};

export const adjustBusinessDay = (iso: string, rule: BusinessDayRule, holidays: ReadonlySet<string>): string => {
  if (rule === 'none') return iso;
  let date = iso;
  for (let guard = 0; guard < 10 && !isBusinessDay(date, holidays); guard++) {
    date = addDays(date, rule === 'previous' ? -1 : 1);
  }
  return date;
};

export const PERIOD_OPTIONS: { value: RecurrencePeriod; label: string; adjective: string }[] = [
  { value: 'monthly', label: 'Mensal', adjective: 'mensal' },
  { value: 'daily', label: 'Diário', adjective: 'diária' },
  { value: 'weekly', label: 'Semanal', adjective: 'semanal' },
  { value: 'quarterly', label: 'Trimestral', adjective: 'trimestral' },
  { value: 'yearly', label: 'Anual', adjective: 'anual' },
  { value: 'custom', label: 'Personalizado', adjective: 'personalizada' },
];

export const periodDescription = (period: RecurrencePeriod, intervalDays: number): string => {
  if (period === 'custom') return intervalDays === 1 ? 'a cada 1 dia' : `a cada ${intervalDays} dias`;
  return PERIOD_OPTIONS.find((p) => p.value === period)?.adjective ?? period;
};

const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Soma meses a partir da âncora, limitando ao último dia do mês (31/01 → 28/02 → 31/03).
const addMonths = (iso: string, months: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const index = (m - 1) + months;
  const year = y + Math.floor(index / 12);
  const month = ((index % 12) + 12) % 12 + 1;
  return toIso(year, month, Math.min(d, daysInMonth(year, month)));
};

const addDays = (iso: string, days: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return toIso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};

// Data da k-ésima ocorrência (k = 0 é a âncora).
export const occurrenceDate = (anchor: string, period: RecurrencePeriod, intervalDays: number, k: number): string => {
  switch (period) {
    case 'monthly': return addMonths(anchor, k);
    case 'quarterly': return addMonths(anchor, 3 * k);
    case 'yearly': return addMonths(anchor, 12 * k);
    case 'weekly': return addDays(anchor, 7 * k);
    case 'daily': return addDays(anchor, k);
    case 'custom': return addDays(anchor, Math.max(1, intervalDays) * k);
  }
};

export interface PlannedOccurrence {
  number: number;
  total: number | null;
  date: string;
  amount: number;
}

// Ocorrências que o "Salvar" vai lançar agora. Parcelada: da parcela inicial
// até o total; "Valor total" divide pela quantidade toda e o resto de centavos
// fica na 1ª lançada. Fixa: a de agora + a do mês seguinte quando cabe na
// janela de 1 mês (o cron cria as demais).
export const plannedOccurrences = (
  value: RecurrenceValue,
  amount: number,
  firstDate: string,
  today: string,
  // Feriados nacionais (useHolidays) — só usados quando há regra de dia útil.
  holidays: ReadonlySet<string> = new Set(),
): PlannedOccurrence[] => {
  if (!firstDate || !amount || value.kind === 'none') return [];
  const cents = Math.round(Math.abs(amount) * 100);
  const rule = value.businessDayRule ?? 'none';
  const shift = (date: string) => adjustBusinessDay(date, rule, holidays);

  if (value.kind === 'fixed') {
    const list: PlannedOccurrence[] = [{ number: 1, total: null, date: shift(firstDate), amount: cents / 100 }];
    const limit = addMonths(today, 1);
    for (let k = 1; k < 240; k++) {
      const date = addMonths(firstDate, k);
      if (date > limit) break;
      list.push({ number: k + 1, total: null, date: shift(date), amount: cents / 100 });
    }
    return list;
  }

  const total = value.totalCount;
  const start = Math.min(value.startNumber, total);
  const base = value.valueMode === 'total' ? Math.trunc(cents / total) : cents;
  const remainder = value.valueMode === 'total' ? cents - base * total : 0;
  const list: PlannedOccurrence[] = [];
  for (let n = start; n <= total; n++) {
    list.push({
      number: n,
      total,
      date: shift(occurrenceDate(firstDate, value.period, value.intervalDays, n - start)),
      amount: (base + (n === start ? remainder : 0)) / 100,
    });
  }
  return list;
};

export const recurrenceIsValid = (value: RecurrenceValue): string | null => {
  if (value.kind !== 'installment') return null;
  if (!Number.isInteger(value.totalCount) || value.totalCount < 2 || value.totalCount > MAX_OCCURRENCES) {
    return `Quantidade deve ser entre 2 e ${MAX_OCCURRENCES}.`;
  }
  if (!Number.isInteger(value.startNumber) || value.startNumber < 1 || value.startNumber > value.totalCount) {
    return 'A parcela inicial deve ser entre 1 e a quantidade.';
  }
  if (value.period === 'custom' && (!Number.isInteger(value.intervalDays) || value.intervalDays < 1)) {
    return 'Informe de quantos em quantos dias repetir.';
  }
  return null;
};

export interface CreateRecurrenceInput {
  workspaceId: string;
  type: 'income' | 'expense' | 'transfer';
  accountId: string | null;
  destinationAccountId?: string | null;
  creditCardId: string | null;
  categoryId: string | null;
  merchantName: string;
  notes: string | null;
  amount: number;
  tagIds: string[];
  firstDate: string;
  done: boolean;
  value: RecurrenceValue;
}

// Payload do RPC create_recurrence.
export const createRecurrencePayload = (input: CreateRecurrenceInput) => ({
  workspace_id: input.workspaceId,
  kind: input.value.kind,
  type: input.type,
  account_id: input.accountId || null,
  destination_account_id: input.destinationAccountId || null,
  credit_card_id: input.creditCardId || null,
  category_id: input.categoryId || null,
  merchant_name: input.merchantName,
  notes: input.notes || null,
  amount: Math.abs(input.amount),
  value_mode: input.value.valueMode,
  tag_ids: input.tagIds,
  period: input.value.period,
  interval_days: input.value.period === 'custom' ? input.value.intervalDays : null,
  start_number: input.value.startNumber,
  total_count: input.value.kind === 'installment' ? input.value.totalCount : null,
  first_date: input.firstDate,
  done: input.done,
});

// "2026-10-10" → "10/10/2026".
export const formatDateBR = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

// "n/N" (parcelada) ou "nº n" (fixa) para listas.
export const occurrenceLabel = (number: number | null | undefined, total: number | null | undefined): string => {
  if (!number) return '';
  return total ? `${number}/${total}` : `nº ${number}`;
};
