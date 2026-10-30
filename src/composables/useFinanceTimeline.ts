// Linha do tempo financeira dia a dia (Calendário): lançamentos, faturas a
// pagar, gasto por dia e a curva de saldo real/prevista. Regras iguais às do
// Resumo e de Gráficos:
// - Saldo: contas ativas fora de "fora dos totais"; efetivadas no real,
//   pendentes e faturas a pagar só no previsto.
// - Pagamento de fatura ("Pagamento Cartão"/"Pagamento Antecipado") não é
//   gasto: a compra no cartão já conta.
// - Transferência entre contas mexe no saldo de cada conta, mas não aparece
//   na lista (o total não muda).
import { ref } from 'vue';
import { supabase } from '@/lib/supabase';
import { monthRange, effectiveDayKey, toDayKey } from '@/utils/dateRange';
import { balanceEffect, buildBalanceSeries, dayKeysBetween, type BalanceEvent, type Projection } from '@/utils/dashboardProjection';
import { loadCashflowPayables, type CashflowPayable } from '@/composables/usePayablesCashflow';
import { projectFixedOccurrences, type FixedRecurrenceRow, type ProjectedOccurrence } from '@/utils/fixedRecurrenceProjection';

export type TimelineLayer = 'conta' | 'cartao' | 'fatura';

/** Cores padrão das camadas do Financeiro (paleta PRESET_COLORS). */
export const DEFAULT_LAYER_COLORS: Record<TimelineLayer, string> = {
  conta: '#3b82f6',
  cartao: '#8b5cf6',
  fatura: '#ec4899',
};

export interface TimelineItem {
  key: string;
  day: string;
  layer: TimelineLayer;
  name: string;
  meta: string;
  /** Com sinal: saída negativa. */
  value: number;
  done: boolean;
  overdue: boolean;
  /** Conta e receita pendentes podem ser efetivadas direto do calendário. */
  canMarkDone: boolean;
  txId?: string;
  color?: string;
  to: string;
  /** Perna de pagamento de fatura ("Pagamento Cartão"/"Pagamento Antecipado"). */
  cardPayment?: boolean;
  /** Compra em cartão benefício (pré-pago, sem fatura a pagar). */
  benefitCard?: boolean;
}

export interface TimelineLoadOptions {
  /** Inclui as ocorrências de recorrência fixa que o cron ainda não gerou (igual ao Início). */
  fixedRecurrences?: boolean;
}

export interface TimelineData {
  days: string[];
  series: Projection;
  items: TimelineItem[];
  /** Pendentes de conta e faturas vencidas antes de hoje (qualquer mês). */
  overdue: TimelineItem[];
  /** Gasto por dia, separado por camada (para o mapa de calor respeitar os filtros). */
  spend: Record<string, { conta: number; cartao: number }>;
}

const CARD_PAYMENT_CATEGORIES = new Set(['Pagamento Cartão', 'Pagamento Antecipado']);
const isCardPaymentLeg = (tx: any) => CARD_PAYMENT_CATEGORIES.has(tx.categories?.name);

const TX_FIELDS =
  'id, amount, fees, type, date, done, account_id, credit_card_id, merchant_name, installment_number, installment_total, recurrence_id, subscription_id, categories:category_resolved(name, color), credit_cards (name, card_type)';

const pad = (n: number) => String(n).padStart(2, '0');
const monthParam = (key: string) => `${key.slice(0, 7)}-01`;
const previousMonthParam = (key: string) => {
  const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 2, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
};
const dayMonth = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

const recurrenceMeta = (tx: any) => {
  if (tx.subscription_id) return 'assinatura';
  if (tx.recurrence_id && tx.installment_total) return `parcela ${tx.installment_number}/${tx.installment_total}`;
  if (tx.recurrence_id) return 'fixa';
  return '';
};

const txRoute = (tx: any) =>
  tx.credit_card_id
    ? `/credit-cards/${tx.credit_card_id}/statement/${tx.id}`
    : `/transactions/${tx.type === 'income' ? 'income' : 'expense'}/${tx.id}`;

const txItem = (tx: any, accountNames: Record<string, string>, overdue: boolean): TimelineItem => {
  const day = effectiveDayKey(tx.date);
  const onCard = !!tx.credit_card_id;
  const source = onCard ? tx.credit_cards?.name : accountNames[tx.account_id];
  const meta = overdue
    ? [`venceu ${dayMonth(day)}`, source].filter(Boolean).join(' · ')
    : [recurrenceMeta(tx), tx.categories?.name, source].filter(Boolean).join(' · ');
  const value = onCard
    ? (tx.type === 'income' ? 1 : -1) * Math.abs(Number(tx.amount) || 0)
    : balanceEffect(tx.type, tx.amount, tx.fees);
  return {
    key: `tx-${tx.id}`,
    day,
    layer: onCard ? 'cartao' : 'conta',
    name: tx.merchant_name || tx.categories?.name || (tx.type === 'income' ? 'Receita' : 'Despesa'),
    meta,
    value,
    done: !!tx.done,
    overdue,
    canMarkDone: !onCard && !tx.done,
    txId: tx.id,
    color: tx.categories?.color || undefined,
    to: txRoute(tx),
    cardPayment: isCardPaymentLeg(tx),
    benefitCard: onCard && tx.credit_cards?.card_type === 'benefit',
  };
};

const invoiceItem = (inv: any, overdue: boolean): TimelineItem => {
  const day = String(inv.due_date).slice(0, 10);
  return {
    key: `inv-${inv.id}`,
    day,
    layer: 'fatura',
    name: `Fatura ${inv.credit_cards?.name || 'do cartão'}`,
    meta: overdue ? `venceu ${dayMonth(day)}` : inv.status === 'closed' ? 'fechada' : 'aberta',
    value: -Math.abs(Number(inv.total_amount) || 0),
    done: false,
    overdue,
    canMarkDone: false,
    to: `/credit-cards/${inv.credit_card_id}/invoices`,
  };
};

// A pagar que entra no fluxo: aparece como saída da conta (camada 'conta').
const payableItem = (p: CashflowPayable, accountNames: Record<string, string>, overdue: boolean): TimelineItem => ({
  key: `pay-${p.id}`,
  day: p.day,
  layer: 'conta',
  name: p.name,
  meta: overdue ? `a pagar · venceu ${dayMonth(p.day)}` : `a pagar · ${accountNames[p.accountId] || 'conta'}`,
  value: -p.remaining,
  done: false,
  overdue,
  canMarkDone: false,
  to: '/transactions/payables',
});

// Recorrência fixa ainda não gerada (mesma regra do Início): prevista, na conta.
const fixedItem = (o: ProjectedOccurrence, accountNames: Record<string, string>): TimelineItem => ({
  key: `rec-${o.key}`,
  day: o.day,
  layer: 'conta',
  name: o.name,
  meta: ['fixa · prevista', accountNames[o.accountId]].filter(Boolean).join(' · '),
  value: o.type === 'income' ? o.amount : -o.amount,
  done: false,
  overdue: false,
  canMarkDone: false,
  to: `/transactions/series/${o.recurrenceId}`,
});

/**
 * Carrega a linha do tempo de `start` a `end` (YYYY-MM-DD). O período é
 * ampliado para meses inteiros, porque o saldo de partida vem do fechamento
 * do mês anterior (get_balances_for_month).
 */
export function useFinanceTimeline() {
  const loading = ref(false);
  const error = ref<string | null>(null);
  const data = ref<TimelineData | null>(null);

  const load = async (workspaceId: string, start: string, end: string, today: string, options: TimelineLoadOptions = {}) => {
    loading.value = true;
    error.value = null;
    try {
      const spanStart = monthParam(start);
      const endMonth = monthRange(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 1);
      const spanEnd = endMonth.end.slice(0, 10);
      const isFuture = today < spanStart;
      const includesToday = !isFuture && today <= spanEnd;

      const [accountsRes, prevBalancesRes, txRes, overdueRes, unpaidRes, payablesAll, recurrencesRes] = await Promise.all([
        supabase.from('accounts').select('id, name, exclude_from_totals').eq('workspace_id', workspaceId).eq('archived', false),
        supabase.rpc('get_balances_for_month', { p_month: previousMonthParam(spanStart), p_workspace_id: workspaceId }),
        supabase.from('transactions').select(TX_FIELDS).eq('workspace_id', workspaceId)
          .gte('date', `${spanStart}T00:00:00.000Z`).lte('date', `${spanEnd}T23:59:59.999Z`)
          .order('date', { ascending: true }),
        supabase.from('transactions').select(TX_FIELDS).eq('workspace_id', workspaceId).eq('done', false)
          .is('credit_card_id', null).not('account_id', 'is', null).in('type', ['income', 'expense'])
          .lt('date', `${today}T00:00:00.000Z`).order('date', { ascending: true }).limit(200),
        // Cartão de benefício não tem fatura a pagar (saldo pré-pago) — fica de fora.
        supabase.from('invoices').select('id, credit_card_id, due_date, total_amount, status, credit_cards!inner (name, card_type)')
          .eq('workspace_id', workspaceId).in('status', ['open', 'closed']).neq('credit_cards.card_type', 'benefit'),
        loadCashflowPayables(workspaceId, spanEnd),
        options.fixedRecurrences
          ? supabase.from('recurrences').select('id, type, merchant_name, amount, anchor_date, next_number, account_id, category_id')
            .eq('workspace_id', workspaceId).eq('kind', 'fixed').eq('active', true).is('ended_at', null).not('account_id', 'is', null)
          : Promise.resolve({ data: [], error: null }),
      ]);
      for (const res of [accountsRes, prevBalancesRes, txRes, overdueRes, unpaidRes, recurrencesRes]) {
        if (res.error) throw res.error;
      }

      const accountNames: Record<string, string> = {};
      const included = new Set<string>();
      const excluded = new Set<string>();
      (accountsRes.data || []).forEach((a: any) => {
        accountNames[a.id] = a.name;
        (a.exclude_from_totals ? excluded : included).add(a.id);
      });
      const inIncluded = (tx: any) => !tx.credit_card_id && included.has(tx.account_id);
      const dueOf = (inv: any) => String(inv.due_date).slice(0, 10);
      const unpaid = (unpaidRes.data || []).filter((inv: any) => Number(inv.total_amount) > 0 && inv.due_date);

      // Saldo de partida (ver Dashboard.vue: mesma regra).
      const prevRows = (prevBalancesRes.data || []).filter((r: any) => included.has(r.account_id));
      // A pagar no fluxo conta como fatura: só nas contas que entram no saldo.
      const payables = payablesAll.filter((p) => included.has(p.accountId));
      const invoicesBefore = unpaid.filter((inv: any) => dueOf(inv) < spanStart).reduce((s: number, inv: any) => s + Number(inv.total_amount), 0)
        + payables.filter((p) => p.day < spanStart).reduce((s, p) => s + p.remaining, 0);
      // Fixas ainda não geradas: as de antes do período pesam no saldo de
      // partida (só no período futuro), as do período entram na curva.
      const fixed = projectFixedOccurrences((recurrencesRes.data || []) as FixedRecurrenceRow[], spanEnd).filter((o) => included.has(o.accountId));
      const fixedEffect = (o: ProjectedOccurrence) => (o.type === 'income' ? o.amount : -o.amount);
      const fixedBefore = fixed.filter((o) => o.day < spanStart).reduce((s, o) => s + fixedEffect(o), 0);
      const spanFixed = fixed.filter((o) => o.day >= spanStart);
      const base = isFuture
        ? prevRows.reduce((s: number, r: any) => s + (Number(r.saldo_previsto) || 0), 0) - invoicesBefore + fixedBefore
        : prevRows.reduce((s: number, r: any) => s + (Number(r.saldo_atual) || 0), 0);

      const allTx = txRes.data || [];
      const accountTx = allTx.filter(inIncluded);
      const spanInvoices = unpaid.filter((inv: any) => dueOf(inv) >= spanStart && dueOf(inv) <= spanEnd);
      const spanPayables = payables.filter((p) => p.day >= spanStart && p.day <= spanEnd);
      const events: BalanceEvent[] = [
        ...accountTx.map((tx: any) => ({ day: effectiveDayKey(tx.date), effect: balanceEffect(tx.type, tx.amount, tx.fees), done: !!tx.done })),
        ...spanInvoices.map((inv: any) => ({ day: dueOf(inv), effect: -Number(inv.total_amount), done: false })),
        ...spanPayables.map((p) => ({ day: p.day, effect: -p.remaining, done: false })),
        ...spanFixed.map((o) => ({ day: o.day, effect: fixedEffect(o), done: false })),
      ];
      const overdueTx = (overdueRes.data || []).filter(inIncluded);
      const overdueBefore = includesToday
        ? overdueTx.filter((tx: any) => effectiveDayKey(tx.date) < spanStart)
            .reduce((s: number, tx: any) => s + balanceEffect(tx.type, tx.amount, tx.fees), 0) - invoicesBefore
        : 0;

      const days = dayKeysBetween(spanStart, spanEnd);
      const series = buildBalanceSeries({ days, today, base, events, overdueBefore });

      // Itens por dia. No passado, pendente vira "atrasada".
      const items: TimelineItem[] = [];
      allTx.forEach((tx: any) => {
        if (tx.type === 'transfer') return;
        if (!tx.credit_card_id && !included.has(tx.account_id)) return;
        const day = effectiveDayKey(tx.date);
        items.push(txItem(tx, accountNames, !tx.credit_card_id && !tx.done && day < today));
      });
      spanInvoices.forEach((inv: any) => items.push(invoiceItem(inv, dueOf(inv) < today)));
      spanPayables.forEach((p) => items.push(payableItem(p, accountNames, p.day < today)));
      spanFixed.forEach((o) => items.push(fixedItem(o, accountNames)));

      const overdue: TimelineItem[] = [
        ...overdueTx.map((tx: any) => txItem(tx, accountNames, true)),
        ...unpaid.filter((inv: any) => dueOf(inv) < today).map((inv: any) => invoiceItem(inv, true)),
        ...payables.filter((p) => p.day < today).map((p) => payableItem(p, accountNames, true)),
      ].sort((a, b) => a.day.localeCompare(b.day));

      // Gasto por dia (mapa de calor): despesas de conta e cartão, com taxa,
      // sem pagamento de fatura e sem contas fora dos totais.
      const spend: TimelineData['spend'] = {};
      allTx.forEach((tx: any) => {
        if (tx.type !== 'expense' || isCardPaymentLeg(tx)) return;
        if (!tx.credit_card_id && excluded.has(tx.account_id)) return;
        const day = effectiveDayKey(tx.date);
        if (!spend[day]) spend[day] = { conta: 0, cartao: 0 };
        const value = Math.abs(Number(tx.amount) || 0) + Math.abs(Number(tx.fees) || 0);
        spend[day][tx.credit_card_id ? 'cartao' : 'conta'] += value;
      });

      data.value = { days, series, items, overdue, spend };
    } catch (err: any) {
      console.error('Erro ao carregar calendário:', err);
      error.value = err?.message || 'Não deu pra carregar o calendário.';
    } finally {
      loading.value = false;
    }
  };

  /** Efetiva hoje (mesma regra do Efetivar do detalhe da transação). */
  const markDone = async (txId: string) => {
    const { error: err } = await supabase.from('transactions').update({ done: true, date: toDayKey(new Date()) }).eq('id', txId);
    if (err) throw err;
  };

  return { loading, error, data, load, markDone };
}
