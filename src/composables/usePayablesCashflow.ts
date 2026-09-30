// Itens de A pagar que entram no fluxo de caixa (payables.in_cashflow) — mesma
// regra do bloco 'payable' de _cashflow_projection
// (supabase/migrations/20260930090000_payable_kinds_financing.sql): item em
// aberto, com vencimento, de dívida não encerrada, na conta payment_account_id.
// Usado pela curva do Início (Dashboard.vue) e pelo Calendário
// (useFinanceTimeline.ts).
import { supabase } from '@/lib/supabase';

export interface CashflowPayable {
  id: string;
  payableId: string;
  day: string;
  /** Quanto falta do item (positivo). */
  remaining: number;
  accountId: string;
  name: string;
}

interface Row {
  id: string;
  description: string | null;
  amount: number;
  due_date: string;
  payable_payments: { amount: number }[];
  payables: { id: string; creditor: string; payment_account_id: string | null };
}

/** Itens em aberto com vencimento até `until` (YYYY-MM-DD), inclusive os vencidos. */
export const loadCashflowPayables = async (workspaceId: string, until: string): Promise<CashflowPayable[]> => {
  const { data, error } = await supabase
    .from('payable_items')
    .select('id, description, amount, due_date, payable_payments(amount), payables!inner(id, creditor, payment_account_id, in_cashflow, closed_at)')
    .eq('workspace_id', workspaceId)
    .eq('payables.in_cashflow', true)
    .is('payables.closed_at', null)
    .not('due_date', 'is', null)
    .lte('due_date', until)
    .order('due_date', { ascending: true })
    .limit(1000);
  if (error) throw error;
  return ((data ?? []) as unknown as Row[])
    .map((r) => {
      const paid = r.payable_payments.reduce((s, p) => s + Number(p.amount), 0);
      return {
        id: r.id,
        payableId: r.payables.id,
        day: String(r.due_date).slice(0, 10),
        remaining: Math.round((Number(r.amount) - paid) * 100) / 100,
        accountId: r.payables.payment_account_id ?? '',
        name: r.description ? `${r.payables.creditor} · ${r.description}` : r.payables.creditor,
      };
    })
    .filter((p) => p.remaining > 0.005 && !!p.accountId);
};
