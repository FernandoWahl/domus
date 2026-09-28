import { ref } from 'vue';
import { supabase } from '@/lib/supabase';

// Open Finance v2: registro intermediário (bank_feed_entries). Tudo que vem
// do banco espera decisão em Lançamentos › A conferir. Ver migration
// 20260928020000_open_finance_inbox.

export type BankFeedStatus = 'pending' | 'imported' | 'linked' | 'ignored';
export type BankFeedFilter = 'pending' | 'duplicates' | 'changed' | 'decided' | 'ignored';

export interface BankFeedEntry {
  id: string;
  workspace_id: string;
  pluggy_account_row_id: string;
  pluggy_transaction_id: string;
  date: string;
  amount: number;
  direction: 'in' | 'out';
  description: string | null;
  merchant_name: string | null;
  bank_category: string | null;
  bank_status: 'PENDING' | 'POSTED' | null;
  installment_number: number | null;
  installment_total: number | null;
  installment_total_amount: number | null;
  purchase_date: string | null;
  status: BankFeedStatus;
  bank_change: 'updated' | 'deleted' | null;
  suggested_category_id: string | null;
  suggested_tag_ids: string[];
  suggested_rule_id: string | null;
  suggested_match_id: string | null;
  transaction_id: string | null;
  decided_at: string | null;
  pluggy_accounts: {
    name: string | null;
    number: string | null;
    kind: 'bank' | 'credit';
    account_id: string | null;
    credit_card_id: string | null;
    pluggy_items: { connector_name: string | null; connector_image_url: string | null } | null;
  } | null;
}

export interface BankFeedCounts {
  pending: number;
  duplicates: number;
  changed: number;
}

const ENTRY_SELECT = `
  id, workspace_id, pluggy_account_row_id, pluggy_transaction_id, date, amount, direction, description,
  merchant_name, bank_category, bank_status, installment_number, installment_total, installment_total_amount, purchase_date, status, bank_change,
  suggested_category_id, suggested_tag_ids, suggested_rule_id, suggested_match_id, transaction_id, decided_at,
  pluggy_accounts ( name, number, kind, account_id, credit_card_id, pluggy_items ( connector_name, connector_image_url ) )
`;

export async function fetchBankFeed(workspaceId: string, filter: BankFeedFilter, pluggyAccountRowId?: string | null): Promise<BankFeedEntry[]> {
  let query = supabase.from('bank_feed_entries').select(ENTRY_SELECT).eq('workspace_id', workspaceId);
  if (filter === 'pending') query = query.eq('status', 'pending');
  if (filter === 'duplicates') query = query.eq('status', 'pending').not('suggested_match_id', 'is', null);
  if (filter === 'changed') query = query.in('status', ['imported', 'linked']).not('bank_change', 'is', null);
  if (filter === 'decided') query = query.in('status', ['imported', 'linked']);
  if (filter === 'ignored') query = query.eq('status', 'ignored');
  if (pluggyAccountRowId) query = query.eq('pluggy_account_row_id', pluggyAccountRowId);
  const { data, error } = await query
    .order(filter === 'decided' ? 'decided_at' : 'date', { ascending: false })
    .limit(300);
  if (error) throw error;
  return (data ?? []) as unknown as BankFeedEntry[];
}

// Contagem compartilhada (menu lateral, barra do celular, tela A conferir).
const counts = ref<BankFeedCounts>({ pending: 0, duplicates: 0, changed: 0 });
let lastWorkspace: string | null = null;
let lastFetch = 0;

export function useBankFeedCounts() {
  const refresh = async (workspaceId: string | null | undefined, force = false) => {
    if (!workspaceId) return;
    // Sidebar remonta a cada navegação: evita uma consulta por clique.
    if (!force && workspaceId === lastWorkspace && Date.now() - lastFetch < 30_000) return;
    lastWorkspace = workspaceId;
    lastFetch = Date.now();
    const { data, error } = await supabase.rpc('get_bank_feed_counts', { p_workspace_id: workspaceId });
    if (error) {
      console.error('Erro ao contar A conferir:', error.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    counts.value = { pending: row?.pending ?? 0, duplicates: row?.duplicates ?? 0, changed: row?.changed ?? 0 };
  };
  return { counts, refresh };
}

export interface ImportData {
  type?: 'income' | 'expense';
  merchant_name?: string;
  date?: string;
  amount?: number;
  account_id?: string | null;
  credit_card_id?: string | null;
  category_id?: string | null;
  tag_ids?: string[];
  notes?: string | null;
}

export async function importEntry(entryId: string, data: ImportData): Promise<string> {
  const { data: txId, error } = await supabase.rpc('bank_feed_import', { p_entry_id: entryId, p_data: data });
  if (error) throw error;
  return txId as string;
}

export async function linkEntry(entryId: string, transactionId: string): Promise<void> {
  const { error } = await supabase.rpc('bank_feed_link', { p_entry_id: entryId, p_transaction_id: transactionId });
  if (error) throw error;
}

export async function setEntryStatus(entryId: string, action: 'ignore' | 'restore' | 'dismiss_change' | 'apply_change'): Promise<void> {
  const { error } = await supabase.rpc('bank_feed_set_status', { p_entry_id: entryId, p_action: action });
  if (error) throw error;
}

export async function bulkEntries(entryIds: string[], action: 'import_suggested' | 'ignore'): Promise<{ done: number; skipped: number }> {
  const { data, error } = await supabase.rpc('bank_feed_bulk', { p_entry_ids: entryIds, p_action: action });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { done: row?.done ?? 0, skipped: row?.skipped ?? 0 };
}

// Texto do banco pra mostrar: estabelecimento quando veio, senão a descrição.
export const entryTitle = (e: Pick<BankFeedEntry, 'merchant_name' | 'description'>) =>
  e.merchant_name || e.description || 'Lançamento do banco';

// "parcela 2/6 de R$ 966,00 · compra em 12/07" (cartão parcelado).
export function installmentLabel(e: Pick<BankFeedEntry, 'installment_number' | 'installment_total' | 'installment_total_amount' | 'purchase_date'>): string | null {
  if (!e.installment_total) return null;
  const parts = [`parcela ${e.installment_number ?? '?'}/${e.installment_total}`];
  if (e.installment_total_amount != null) {
    parts[0] += ` de ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(e.installment_total_amount)}`;
  }
  if (e.purchase_date) {
    const [y, m, d] = e.purchase_date.split('-');
    const sameYear = Number(y) === new Date().getFullYear();
    parts.push(`compra em ${d}/${m}${sameYear ? '' : `/${y}`}`);
  }
  return parts.join(' · ');
}
