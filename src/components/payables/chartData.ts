// Carrega as dívidas no formato dos gráficos (src/utils/payableCharts.ts).
// Usado pela tela A pagar e por Gráficos › Dívidas.
import { supabase } from '@/lib/supabase';
import type { ChartPayable } from '@/utils/payableCharts';
import type { PayableKind } from '@/utils/payables';

interface Row {
  id: string;
  creditor: string;
  description: string | null;
  kind: PayableKind;
  created_at: string;
  payable_items: {
    id: string; amount: number; due_date: string | null; amortization: number | null; interest: number | null; correction: number | null;
    payable_payments: { amount: number; amortization: number | null; interest: number | null; paid_at: string }[];
  }[];
  payable_financing: { reference_balance: number; reference_date: string } | null;
  payable_amortizations: { date: string; amount: number }[];
}

const num = (v: unknown) => (v == null ? null : Number(v));

/** Dívidas não encerradas do espaço, com itens, pagamentos, contrato e amortizações extras. */
export const loadChartPayables = async (workspaceId: string): Promise<ChartPayable[]> => {
  const { data, error } = await supabase
    .from('payables')
    .select(`id, creditor, description, kind, created_at,
      payable_items(id, amount, due_date, amortization, interest, correction, payable_payments(amount, amortization, interest, paid_at)),
      payable_financing(reference_balance, reference_date),
      payable_amortizations(date, amount)`)
    .eq('workspace_id', workspaceId)
    .is('closed_at', null);
  if (error) throw error;
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id,
    creditor: r.creditor,
    description: r.description,
    kind: r.kind,
    created_at: r.created_at,
    financing: r.payable_financing
      ? { reference_balance: Number(r.payable_financing.reference_balance), reference_date: r.payable_financing.reference_date }
      : null,
    amortizations: (r.payable_amortizations ?? []).map((a) => ({ date: a.date, amount: Number(a.amount) })),
    items: r.payable_items.map((i) => ({
      id: i.id,
      amount: Number(i.amount),
      due_date: i.due_date,
      amortization: num(i.amortization),
      interest: num(i.interest),
      correction: num(i.correction),
      payments: i.payable_payments.map((p) => ({ amount: Number(p.amount), amortization: num(p.amortization), interest: num(p.interest), paid_at: p.paid_at })),
    })),
  }));
};
