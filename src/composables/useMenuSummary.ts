// Informações curtas ao lado de algumas telas do menu lateral (opção G):
// Contas, Cartões, Parcelas, Orçamentos, Gastos fixos, Assinaturas, A pagar e
// A receber. O menu remonta a cada troca de
// rota (cada tela tem seu AdminLayout), então o resultado fica em cache por
// espaço durante alguns minutos em vez de consultar o banco a cada clique.
import { ref, watch, type Ref } from 'vue';
import { supabase } from '@/lib/supabase';
import { loadCashflowPayables } from '@/composables/usePayablesCashflow';
import type { MenuInfoKey } from '@/navigation/menu';

type Summary = Partial<Record<MenuInfoKey, string>>;

const TTL_MS = 5 * 60 * 1000;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const cache = ref<{ workspaceId: string; at: number; values: Summary } | null>(null);
let inFlight: Promise<void> | null = null;

const todayBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const brl0 = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`;

async function fixedExpenses(workspaceId: string, month: string): Promise<string | undefined> {
  const { data, error } = await supabase.from('fixed_expense_reports').select('totals')
    .eq('workspace_id', workspaceId).eq('is_preview', false).lte('month', month)
    .order('month', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  const committed = Number(data?.totals?.committed);
  return Number.isFinite(committed) && committed > 0 ? `${brl0(committed)}/mês` : undefined;
}

async function payables(workspaceId: string, today: string): Promise<string | undefined> {
  const until = new Date(Date.now() + 120 * 86400000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const next = (await loadCashflowPayables(workspaceId, until))
    .filter((p) => p.day >= today)
    .sort((a, b) => a.day.localeCompare(b.day))[0];
  return next ? `${next.day.slice(8, 10)}/${next.day.slice(5, 7)} · ${brl0(next.remaining)}` : undefined;
}

async function receivables(workspaceId: string): Promise<string | undefined> {
  const { data: open, error } = await supabase.from('receivables').select('id, total_amount, written_off_amount')
    .eq('workspace_id', workspaceId).is('closed_at', null);
  if (error) throw error;
  if (!open?.length) return undefined;
  const { data: paid, error: payError } = await supabase.from('receivable_payments').select('receivable_id, amount')
    .in('receivable_id', open.map((r) => r.id));
  if (payError) throw payError;
  const received = (paid ?? []).reduce((s, p) => s + Number(p.amount || 0), 0);
  const total = open.reduce((s, r) => s + Number(r.total_amount || 0) - Number(r.written_off_amount || 0), 0) - received;
  return total > 0.5 ? `${brl0(total)} em aberto` : undefined;
}

async function installments(workspaceId: string, today: string): Promise<string | undefined> {
  const { data, error } = await supabase.from('transactions').select('date')
    .eq('workspace_id', workspaceId).eq('type', 'expense').gt('installment_total', 1)
    .gte('date', `${today}T00:00:00`).order('date', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!data?.date) return undefined;
  const [y, m] = String(data.date).slice(0, 7).split('-').map(Number);
  return `até ${MONTHS[m - 1]}/${String(y).slice(2)}`;
}

// Saldo atual das contas que entram nos totais (mesmo cálculo do Início).
async function accounts(workspaceId: string, month: string): Promise<string | undefined> {
  const [{ data: accs, error }, { data: balances, error: balError }] = await Promise.all([
    supabase.from('accounts').select('id').eq('workspace_id', workspaceId).eq('archived', false).eq('exclude_from_totals', false),
    supabase.rpc('get_balances_for_month', { p_month: month, p_workspace_id: workspaceId }),
  ]);
  if (error) throw error;
  if (balError) throw balError;
  const included = new Set((accs ?? []).map((a) => a.id));
  if (!included.size) return undefined;
  const total = (balances ?? []).filter((b: { account_id: string }) => included.has(b.account_id))
    .reduce((s: number, b: { saldo_atual: number | string }) => s + Number(b.saldo_atual || 0), 0);
  return brl0(total);
}

// Próxima fatura a pagar de cada cartão de crédito (benefício fica de fora).
async function cards(workspaceId: string): Promise<string | undefined> {
  const { data, error } = await supabase.from('invoices')
    .select('credit_card_id, due_date, total_amount, credit_cards!inner(card_type, archived)')
    .eq('workspace_id', workspaceId).in('status', ['open', 'closed'])
    .neq('credit_cards.card_type', 'benefit').eq('credit_cards.archived', false)
    .order('due_date', { ascending: true });
  if (error) throw error;
  const next = new Map<string, number>();
  for (const inv of data ?? []) {
    if (!next.has(inv.credit_card_id)) next.set(inv.credit_card_id, Number(inv.total_amount || 0));
  }
  if (!next.size) return undefined;
  return brl0([...next.values()].reduce((s, v) => s + v, 0));
}

// Orçamentos de despesa acima do limite no período atual.
async function budgets(workspaceId: string): Promise<string | undefined> {
  const { data, error } = await supabase.rpc('get_budget_status_for_date', { filter_workspace_id: workspaceId, p_ref: new Date().toISOString() });
  if (error) throw error;
  type Row = { budget_id: string; category_type: string | null; amount_limit: number | null; percentage_of_income: number | null; income_budget_id: string | null; current_spent: number | null };
  const rows = (data ?? []) as Row[];
  const spentById = new Map(rows.map((r) => [r.budget_id, Number(r.current_spent || 0)]));
  const limitOf = (r: Row) => (r.amount_limit !== null && r.amount_limit !== undefined
    ? Number(r.amount_limit)
    : r.percentage_of_income && r.income_budget_id ? (Number(r.percentage_of_income) / 100) * (spentById.get(r.income_budget_id) ?? 0) : 0);
  const over = rows.filter((r) => r.category_type !== 'income' && limitOf(r) > 0 && Number(r.current_spent || 0) > limitOf(r)).length;
  if (!over) return undefined;
  return over === 1 ? '1 estourado' : `${over} estourados`;
}

// Total mensal das assinaturas ativas (anual ÷ 12, semanal × 52 ÷ 12).
async function subscriptions(workspaceId: string): Promise<string | undefined> {
  const { data, error } = await supabase.from('subscriptions').select('amount, frequency').eq('workspace_id', workspaceId).eq('active', true);
  if (error) throw error;
  const monthly = (data ?? []).reduce((s, sub) => {
    const amount = Number(sub.amount || 0);
    return s + (sub.frequency === 'yearly' ? amount / 12 : sub.frequency === 'weekly' ? (amount * 52) / 12 : amount);
  }, 0);
  return monthly > 0 ? `${brl0(monthly)}/mês` : undefined;
}

async function load(workspaceId: string) {
  const today = todayBR();
  const month = `${today.slice(0, 7)}-01`;
  // Cada informação é independente: uma falha não apaga as outras.
  const settle = async (key: MenuInfoKey, fn: () => Promise<string | undefined>) => {
    try {
      return [key, await fn()] as const;
    } catch (err) {
      console.warn(`Menu: não foi possível calcular "${key}":`, err);
      return [key, undefined] as const;
    }
  };
  const results = await Promise.all([
    settle('fixedExpenses', () => fixedExpenses(workspaceId, month)),
    settle('payables', () => payables(workspaceId, today)),
    settle('receivables', () => receivables(workspaceId)),
    settle('installments', () => installments(workspaceId, today)),
    settle('accounts', () => accounts(workspaceId, month)),
    settle('cards', () => cards(workspaceId)),
    settle('budgets', () => budgets(workspaceId)),
    settle('subscriptions', () => subscriptions(workspaceId)),
  ]);
  const values: Summary = {};
  for (const [key, value] of results) if (value) values[key] = value;
  cache.value = { workspaceId, at: Date.now(), values };
}

export function useMenuSummary(workspaceId: Ref<string | undefined | null>) {
  const refresh = (force = false) => {
    const id = workspaceId.value;
    if (!id) return;
    const fresh = cache.value && cache.value.workspaceId === id && Date.now() - cache.value.at < TTL_MS;
    if (fresh && !force) return;
    if (inFlight !== null) return;
    inFlight = load(id).finally(() => { inFlight = null; });
  };
  watch(workspaceId, () => refresh(), { immediate: true });
  const info = (key?: MenuInfoKey) => {
    if (!key || !cache.value || cache.value.workspaceId !== workspaceId.value) return '';
    return cache.value.values[key] ?? '';
  };
  return { info, refresh };
}
