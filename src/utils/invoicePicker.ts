// Lógica do seletor de fatura (InvoicePicker): rótulos, período, busca e
// grupos. Sem Vue/Supabase — só dados, pra ficar fácil de conferir.

export type InvoiceStatus = 'open' | 'closed' | 'paid' | null;

export interface InvoicePickerOption {
  key: string; // "YYYY-M" — mesma chave que o modal usa pra achar/criar a fatura
  month: number;
  year: number;
  id: string | null; // null = fatura ainda não existe ("nova fatura")
  status: InvoiceStatus | string;
  total_amount: number | null;
  due_date: string | null; // YYYY-MM-DD
  closing_date: string | null; // YYYY-MM-DD
  count: number; // lançamentos na fatura
}

export interface InvoiceCard {
  closing_day?: number | null;
  is_closing_date_dynamic?: boolean | null;
  closing_days_buffer?: number | null;
  due_day?: number | null;
}

export const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const MONTH_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export const invoiceKey = (year: number, month: number) => `${year}-${month}`;
export const invoiceOrder = (o: Pick<InvoicePickerOption, 'year' | 'month'>) => o.year * 100 + o.month;
export const monthLabel = (o: Pick<InvoicePickerOption, 'year' | 'month'>) => `${MONTH_SHORT[o.month - 1]}/${o.year}`;

export function statusLabel(o: Pick<InvoicePickerOption, 'id' | 'status'>): string {
  if (!o.id) return 'nova';
  if (o.status === 'closed') return 'fechada';
  if (o.status === 'paid') return 'paga';
  return 'aberta';
}

// "dd/mm" de uma data YYYY-MM-DD, sem passar por Date (sem risco de fuso).
export const dayMonth = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : null);

const pad = (n: number) => String(n).padStart(2, '0');
const lastDayOfMonth = (year: number, month: number) => new Date(year, month, 0).getDate();

// Dia de fechamento, pela mesma regra de compute_invoice_period_for_card:
// fixo = dia `closing_day` do mês da fatura — ou do mês ANTERIOR, se fecha
// antes do vencimento virar o mês (closing_day >= due_day, ex.: fecha 29,
// vence 4) — dia inexistente vira o último do mês (compra nesse dia já vai
// pra próxima); dinâmico = vencimento − `closing_days_buffer` (padrão 10).
// `override` = invoices.closing_date (exceção só desta fatura): vence tudo.
export function closingDate(
  card: InvoiceCard | null | undefined,
  year: number,
  month: number,
  dueDate: string | null,
  override?: string | null,
): string | null {
  if (override) return override.slice(0, 10);
  if (!card) return null;
  if (card.is_closing_date_dynamic) {
    if (!dueDate) return null;
    const d = new Date(`${dueDate}T12:00:00`);
    d.setDate(d.getDate() - (card.closing_days_buffer ?? 10));
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  if (!card.closing_day) return null;
  let closingYear = year;
  let closingMonth = month;
  if (card.closing_day >= (Number(card.due_day) || 1)) {
    closingMonth = month === 1 ? 12 : month - 1;
    if (month === 1) closingYear = year - 1;
  }
  const day = Math.min(card.closing_day, lastDayOfMonth(closingYear, closingMonth));
  return `${closingYear}-${pad(closingMonth)}-${pad(day)}`;
}

// "fecha 01/10 · vence 10/10" (o que tiver).
export function periodLabel(o: Pick<InvoicePickerOption, 'closing_date' | 'due_date'>): string {
  return [o.closing_date && `fecha ${dayMonth(o.closing_date)}`, o.due_date && `vence ${dayMonth(o.due_date)}`].filter(Boolean).join(' · ');
}

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Texto pesquisável: "outubro out 10/2026 10-2026 2026 aberta".
export function searchText(o: InvoicePickerOption): string {
  const mm = pad(o.month);
  return normalize([
    MONTH_LONG[o.month - 1], MONTH_SHORT[o.month - 1],
    `${mm}/${o.year}`, `${o.month}/${o.year}`, `${mm}-${o.year}`, `${mm}/${String(o.year).slice(2)}`,
    String(o.year), statusLabel(o),
  ].join(' '));
}

// Todas as palavras da busca precisam aparecer ("out 2026", "fechada 2025").
export function matchesSearch(o: InvoicePickerOption, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = searchText(o);
  return words.every((w) => text.includes(w));
}

export type InvoiceFilter = 'all' | 'current' | 'next' | 'past';

export interface InvoiceGroup {
  id: 'current' | 'next' | 'past' | 'results';
  label: string;
  options: InvoicePickerOption[];
}

// Grupos da lista: Fatura atual · Próximas (crescente) · Anteriores
// (decrescente). Com busca, uma lista só de resultados em ordem de mês.
export function groupInvoiceOptions(
  options: InvoicePickerOption[],
  currentKey: string | null,
  filter: InvoiceFilter,
  query: string,
): InvoiceGroup[] {
  const current = options.find((o) => o.key === currentKey) ?? null;
  const pivot = current ? invoiceOrder(current) : null;
  const visible = options.filter((o) => matchesSearch(o, query));

  const inFilter = (o: InvoicePickerOption) => {
    if (filter === 'all' || pivot === null) return true;
    if (filter === 'current') return o.key === currentKey;
    return filter === 'next' ? invoiceOrder(o) > pivot : invoiceOrder(o) < pivot;
  };
  const filtered = visible.filter(inFilter);

  if (query.trim()) {
    return filtered.length ? [{ id: 'results', label: 'Resultados', options: [...filtered].sort((a, b) => invoiceOrder(b) - invoiceOrder(a)) }] : [];
  }
  if (pivot === null) {
    return filtered.length ? [{ id: 'results', label: 'Faturas', options: [...filtered].sort((a, b) => invoiceOrder(a) - invoiceOrder(b)) }] : [];
  }
  const groups: InvoiceGroup[] = [
    { id: 'current', label: 'Fatura atual', options: filtered.filter((o) => o.key === currentKey) },
    { id: 'next', label: 'Próximas', options: filtered.filter((o) => invoiceOrder(o) > pivot).sort((a, b) => invoiceOrder(a) - invoiceOrder(b)) },
    { id: 'past', label: 'Anteriores', options: filtered.filter((o) => invoiceOrder(o) < pivot).sort((a, b) => invoiceOrder(b) - invoiceOrder(a)) },
  ];
  return groups.filter((g) => g.options.length);
}
