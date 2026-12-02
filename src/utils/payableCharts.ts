// Séries dos gráficos de dívidas (tela A pagar e Gráficos › Dívidas).
// Funções puras sobre as linhas do banco (payables + itens + pagamentos +
// financiamento), pra dar pra testar sem Supabase.
//
// Saldo de uma dívida no fim de um mês:
// - Financiamento: saldo de referência + correções − amortizações pagas −
//   amortizações extras (mesma regra de payable_financing_balance). Antes da data de
//   referência não se sabe (null = sem ponto no gráfico).
// - Demais: soma dos itens − o que já foi pago até a data. A dívida aparece a
//   partir do primeiro vencimento (ou do cadastro, se nenhum item tiver data).
// Meses futuros são previsão "se pagar em dia": itens que vencem até lá contam
// como pagos; os já vencidos continuam em aberto.
import type { PayableKind } from './payables.ts';

export interface ChartPayment { amount: number; amortization: number | null; interest: number | null; paid_at: string }
export interface ChartItem {
  id: string;
  amount: number;
  due_date: string | null;
  amortization: number | null;
  interest: number | null;
  /** Correção monetária do mês (financiamento indexado). */
  correction?: number | null;
  payments: ChartPayment[];
}
export interface ChartPayable {
  id: string;
  creditor: string;
  description: string | null;
  kind: PayableKind;
  created_at: string;
  items: ChartItem[];
  financing: { reference_balance: number; reference_date: string } | null;
  amortizations: { date: string; amount: number }[];
}

// Grupos com cor fixa (a cor segue o tipo, nunca a posição). A paleta tem 5
// cores: os 5 tipos mais comuns ficam com a sua, o resto vira "Outros".
export type KindGroup = 'financing' | 'tax' | 'loan' | 'agreement' | 'personal' | 'other';
export const KIND_GROUPS: { key: KindGroup; label: string; colorIndex: number | null }[] = [
  { key: 'financing', label: 'Financiamento', colorIndex: 0 },
  { key: 'tax', label: 'Imposto', colorIndex: 1 },
  { key: 'loan', label: 'Empréstimo', colorIndex: 2 },
  { key: 'agreement', label: 'Acordo', colorIndex: 3 },
  { key: 'personal', label: 'Pessoa', colorIndex: 4 },
  { key: 'other', label: 'Outros', colorIndex: null },
];
export const kindGroup = (kind: PayableKind): KindGroup =>
  (['financing', 'tax', 'loan', 'agreement', 'personal'] as string[]).includes(kind) ? (kind as KindGroup) : 'other';

const round2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM' → último dia do mês. */
export const monthEnd = (key: string): string => {
  const [y, m] = key.split('-').map(Number);
  return `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
};

/** Meses de `back` antes até `ahead` depois de `today` (inclusive o atual). */
export const monthKeys = (today: string, back: number, ahead: number): string[] => {
  const [y, m] = today.split('-').map(Number);
  const keys: string[] = [];
  for (let k = -back; k <= ahead; k++) {
    const idx = m - 1 + k;
    keys.push(`${y + Math.floor(idx / 12)}-${pad(((idx % 12) + 12) % 12 + 1)}`);
  }
  return keys;
};

const paidBy = (item: ChartItem, date: string) =>
  item.payments.filter((p) => p.paid_at <= date).reduce((s, p) => s + Number(p.amount), 0);
const totalPaid = (item: ChartItem) => item.payments.reduce((s, p) => s + Number(p.amount), 0);
const isOpen = (item: ChartItem) => totalPaid(item) < Number(item.amount) - 0.005;

/** Saldo da dívida em `date` (YYYY-MM-DD); null quando não dá pra saber. */
export const balanceAt = (p: ChartPayable, date: string, today: string): number | null => {
  const future = date > today;
  if (p.financing) {
    const ref = p.financing.reference_date;
    if (date < ref) return null;
    let bal = Number(p.financing.reference_balance);
    for (const item of p.items) {
      if (!item.due_date || item.due_date <= ref) continue;
      const paid = item.payments.filter((pay) => pay.paid_at <= date);
      // Parcela paga soma a correção do mês e tira a amortização real.
      if (paid.length) bal += Number(item.correction) || 0;
      bal -= paid.reduce((s, pay) => s + (Number(pay.amortization) || 0), 0);
      if (future && item.due_date > today && item.due_date <= date && item.payments.length === 0) {
        bal += (Number(item.correction) || 0) - (Number(item.amortization) || 0);
      }
    }
    bal -= p.amortizations.filter((a) => a.date >= ref && a.date <= date).reduce((s, a) => s + Number(a.amount), 0);
    return Math.max(0, round2(bal));
  }
  const dues = p.items.map((i) => i.due_date).filter((d): d is string => !!d).sort((a, b) => a.localeCompare(b));
  const start = dues[0] ?? p.created_at.slice(0, 10);
  if (date < start) return 0;
  let bal = 0;
  for (const item of p.items) {
    let open = Number(item.amount) - paidBy(item, date);
    if (future && item.due_date && item.due_date > today && item.due_date <= date) open = 0;
    bal += Math.max(0, open);
  }
  return round2(bal);
};

export interface GroupSeries { key: KindGroup; label: string; colorIndex: number | null; data: (number | null)[] }

/** Evolução do saldo por tipo, um ponto por fim de mês. Só grupos com algum valor. */
export const debtEvolution = (payables: ChartPayable[], keys: string[], today: string): GroupSeries[] =>
  KIND_GROUPS.map((g) => {
    const members = payables.filter((p) => kindGroup(p.kind) === g.key);
    const data = keys.map((key) => {
      const date = key === today.slice(0, 7) ? today : monthEnd(key);
      const values = members.map((p) => balanceAt(p, date, today)).filter((v): v is number => v !== null);
      return values.length ? round2(values.reduce((s, v) => s + v, 0)) : null;
    });
    return { ...g, data };
  }).filter((s) => s.data.some((v) => v !== null && v > 0.005));

/**
 * Quanto vence por mês nos próximos meses, por tipo. A 1ª coluna ("Vencido")
 * junta o que já venceu e não foi pago.
 */
export const upcomingByMonth = (payables: ChartPayable[], keys: string[], today: string): GroupSeries[] =>
  KIND_GROUPS.map((g) => {
    const data = [0, ...keys.map(() => 0)];
    payables.filter((p) => kindGroup(p.kind) === g.key).forEach((p) => p.items.forEach((item) => {
      if (!item.due_date || !isOpen(item)) return;
      const remaining = Number(item.amount) - totalPaid(item);
      if (item.due_date < today) data[0] += remaining;
      else {
        const idx = keys.indexOf(item.due_date.slice(0, 7));
        if (idx >= 0) data[idx + 1] += remaining;
      }
    }));
    return { ...g, data: data.map(round2) };
  }).filter((s) => s.data.some((v) => (v ?? 0) > 0.005));

/**
 * Financiamento: juros × amortização por mês. Passado = pagamentos reais
 * (divisão informada); futuro = parcelas em aberto (estimativa).
 */
export const financingSplit = (p: ChartPayable, keys: string[]): { interest: number[]; amortization: number[] } => {
  const interest = keys.map(() => 0);
  const amortization = keys.map(() => 0);
  for (const item of p.items) {
    if (item.payments.length) {
      for (const pay of item.payments) {
        const idx = keys.indexOf(pay.paid_at.slice(0, 7));
        if (idx < 0) continue;
        interest[idx] += Number(pay.interest) || 0;
        amortization[idx] += Number(pay.amortization) || 0;
      }
    } else if (item.due_date) {
      const idx = keys.indexOf(item.due_date.slice(0, 7));
      if (idx < 0) continue;
      interest[idx] += Number(item.interest) || 0;
      amortization[idx] += Number(item.amortization) || 0;
    }
  }
  return { interest: interest.map(round2), amortization: amortization.map(round2) };
};

/** Saldo atual de cada dívida, maior primeiro. */
export const currentBalances = (payables: ChartPayable[], today: string) =>
  payables
    .map((p) => ({ id: p.id, name: p.description ? `${p.creditor} · ${p.description}` : p.creditor, group: kindGroup(p.kind), value: balanceAt(p, today, today) ?? 0 }))
    .filter((r) => r.value > 0.005)
    .sort((a, b) => b.value - a.value);
