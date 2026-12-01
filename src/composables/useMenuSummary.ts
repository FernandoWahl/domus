// Informações curtas ao lado de algumas telas do menu lateral (opção G):
// Gastos fixos, A pagar, A receber e Parcelas. O menu remonta a cada troca de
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
    if (inFlight) return;
    inFlight = load(id).finally(() => { inFlight = null; });
  };
  watch(workspaceId, () => refresh(), { immediate: true });
  const info = (key?: MenuInfoKey) => {
    if (!key || !cache.value || cache.value.workspaceId !== workspaceId.value) return '';
    return cache.value.values[key] ?? '';
  };
  return { info, refresh };
}
