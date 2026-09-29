import { supabase } from '@/lib/supabase';
import { callEdgeFunction } from '@/composables/useEdgeFunction';

// Lista de compras — tabelas shopping_* e RPCs shopping_* (migration
// 20260929030000_shopping_lists). Tempo real e fila sem internet ficam em
// useShoppingRealtime / useShoppingOffline.

export interface ShoppingStore { id: string; name: string }

export interface ShoppingList {
  id: string;
  name: string;
  status: 'active' | 'completed';
  is_template: boolean;
  store_id: string | null;
  budget_id: string | null;
  calendar_event_id: string | null;
  total_paid: number | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  store: ShoppingStore | null;
}

export interface ShoppingListWithCounts extends ShoppingList {
  total: number;
  checked: number;
  last_checked_at: string | null;
  last_checked_by: string | null;
}

export type ShoppingItemSource = 'manual' | 'suggestion' | 'telegram' | 'cato' | 'mcp' | 'template' | 'carryover' | 'scanner';

export interface ShoppingItem {
  id: string;
  list_id: string;
  name: string;
  estoque_item_id: string | null;
  category_id: string | null;
  quantity: number | null;
  unit: string | null;
  note: string | null;
  checked: boolean;
  checked_by: string | null;
  checked_at: string | null;
  unit_price: number | null;
  bought_quantity: number | null;
  expiration_date: string | null;
  source: ShoppingItemSource;
  position: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PriceEstimate { item_id: string; unit_price: number; price_date: string | null; store_name: string | null }

export type SuggestionKind = 'low_stock' | 'expiring' | 'frequency' | 'agenda';
export interface ShoppingSuggestion {
  kind: SuggestionKind;
  estoque_item_id: string | null;
  name: string;
  detail: string;
  quantity: number | null;
  event_id: string | null;
  event_date: string | null;
  category_id: string | null;
}

export interface AddItemResult { id: string; name: string; merged: boolean; summed: boolean; quantity: number | null; unit: string | null }

export interface EstoqueOption {
  id: string;
  name: string;
  category_id: string | null;
  min_quantity: number;
  stock: number;
  brand: string | null;
}

export interface Section { id: string; name: string }

export const SUGGESTION_LABEL: Record<SuggestionKind, string> = {
  low_stock: 'Acabando',
  expiring: 'Vencendo',
  frequency: 'Costuma comprar',
  agenda: 'Agenda',
};

export const SOURCE_LABEL: Record<ShoppingItemSource, string> = {
  manual: 'Você',
  suggestion: 'Sugestão',
  telegram: 'Telegram',
  cato: 'Cato',
  mcp: 'Integração (MCP)',
  template: 'Modelo',
  carryover: 'Ficou da última',
  scanner: 'Código de barras',
};

const LIST_SELECT = 'id, name, status, is_template, store_id, budget_id, calendar_event_id, total_paid, created_at, updated_at, completed_at, store:shopping_stores(id, name)';
const ITEM_SELECT = 'id, list_id, name, estoque_item_id, category_id, quantity, unit, note, checked, checked_by, checked_at, unit_price, bought_quantity, expiration_date, source, position, created_by, created_at, updated_at';

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

async function withCounts(lists: ShoppingList[]): Promise<ShoppingListWithCounts[]> {
  if (!lists.length) return [];
  const { data, error } = await supabase
    .from('shopping_list_items')
    .select('list_id, checked, checked_at, checked_by')
    .in('list_id', lists.map((l) => l.id));
  fail(error);
  return lists.map((l) => {
    const own = (data ?? []).filter((i) => i.list_id === l.id);
    const last = own.filter((i) => i.checked_at).sort((a, b) => String(b.checked_at).localeCompare(String(a.checked_at)))[0];
    return { ...l, total: own.length, checked: own.filter((i) => i.checked).length, last_checked_at: last?.checked_at ?? null, last_checked_by: last?.checked_by ?? null };
  });
}

export async function listShoppingLists(workspaceId: string, kind: 'active' | 'templates' | 'completed', storeId?: string | null) {
  let query = supabase.from('shopping_lists').select(LIST_SELECT).eq('workspace_id', workspaceId);
  if (kind === 'active') query = query.eq('status', 'active').eq('is_template', false).order('updated_at', { ascending: false });
  if (kind === 'templates') query = query.eq('is_template', true).order('name');
  if (kind === 'completed') {
    query = query.eq('status', 'completed').order('completed_at', { ascending: false }).limit(30);
    if (storeId) query = query.eq('store_id', storeId);
  }
  const { data, error } = await query;
  fail(error);
  return withCounts((data ?? []) as unknown as ShoppingList[]);
}

export async function getShoppingList(listId: string): Promise<ShoppingList | null> {
  const { data, error } = await supabase.from('shopping_lists').select(LIST_SELECT).eq('id', listId).maybeSingle();
  fail(error);
  return (data as unknown as ShoppingList) ?? null;
}

export async function listItems(listId: string): Promise<ShoppingItem[]> {
  const { data, error } = await supabase.from('shopping_list_items').select(ITEM_SELECT).eq('list_id', listId).order('position');
  fail(error);
  return (data ?? []) as ShoppingItem[];
}

export async function getItem(itemId: string): Promise<ShoppingItem | null> {
  const { data, error } = await supabase.from('shopping_list_items').select(ITEM_SELECT).eq('id', itemId).maybeSingle();
  fail(error);
  return (data as ShoppingItem) ?? null;
}

export async function listStores(workspaceId: string): Promise<ShoppingStore[]> {
  const { data, error } = await supabase.from('shopping_stores').select('id, name').eq('workspace_id', workspaceId).order('name');
  fail(error);
  return data ?? [];
}

export async function listSections(workspaceId: string): Promise<Section[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name')
    .eq('type', 'estoque')
    .or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`)
    .order('name');
  fail(error);
  return data ?? [];
}

export async function searchEstoque(workspaceId: string, term: string): Promise<EstoqueOption[]> {
  const t = term.trim();
  if (t.length < 2) return [];
  const { data, error } = await supabase
    .from('estoque_items')
    .select('id, name, category_id, min_quantity, brand:estoque_brands(name), lotes:estoque_lotes(quantity)')
    .eq('workspace_id', workspaceId)
    .ilike('name', `%${t.replace(/[%_]/g, (c) => `\\${c}`)}%`)
    .order('name')
    .limit(6);
  fail(error);
  return (data ?? []).map((i) => ({
    id: i.id,
    name: i.name,
    category_id: i.category_id,
    min_quantity: Number(i.min_quantity) || 0,
    stock: ((i.lotes as { quantity: number }[] | null) ?? []).reduce((s, l) => s + Number(l.quantity), 0),
    brand: (i.brand as unknown as { name: string } | null)?.name ?? null,
  }));
}

export async function findEstoqueByEan(workspaceId: string, ean: string): Promise<EstoqueOption | null> {
  const { data, error } = await supabase
    .from('estoque_items')
    .select('id, name, category_id, min_quantity, lotes:estoque_lotes(quantity)')
    .eq('workspace_id', workspaceId)
    .eq('ean', ean)
    .limit(1)
    .maybeSingle();
  fail(error);
  if (!data) return null;
  return {
    id: data.id, name: data.name, category_id: data.category_id, min_quantity: Number(data.min_quantity) || 0, brand: null,
    stock: ((data.lotes as { quantity: number }[] | null) ?? []).reduce((s, l) => s + Number(l.quantity), 0),
  };
}

export async function lookupProductName(ean: string): Promise<string | null> {
  const result = await callEdgeFunction<{ found: boolean; name: string | null; brand: string | null }>('estoque-product-lookup', { ean });
  if (!result?.found || !result.name) return null;
  return result.brand && !result.name.toLowerCase().includes(result.brand.toLowerCase()) ? `${result.name} ${result.brand}` : result.name;
}

export interface AddItemInput {
  name: string;
  estoque_item_id?: string | null;
  quantity?: number | null;
  unit?: string | null;
  note?: string | null;
  category_id?: string | null;
  source?: ShoppingItemSource;
}

export async function addItem(listId: string, input: AddItemInput): Promise<AddItemResult> {
  const { data, error } = await supabase.rpc('shopping_add_item', {
    p_list_id: listId,
    p_name: input.name,
    p_estoque_item_id: input.estoque_item_id ?? null,
    p_quantity: input.quantity ?? null,
    p_unit: input.unit ?? null,
    p_note: input.note ?? null,
    p_category_id: input.category_id ?? null,
    p_source: input.source ?? 'manual',
  });
  fail(error);
  return data as AddItemResult;
}

export type ItemPatch = Partial<Pick<ShoppingItem, 'name' | 'estoque_item_id' | 'category_id' | 'quantity' | 'unit' | 'note' | 'checked' | 'unit_price' | 'bought_quantity' | 'expiration_date'>>;

export async function updateItem(itemId: string, patch: ItemPatch): Promise<void> {
  const { error } = await supabase.from('shopping_list_items').update(patch).eq('id', itemId);
  fail(error);
}

export async function deleteItem(itemId: string): Promise<void> {
  const { error } = await supabase.from('shopping_list_items').delete().eq('id', itemId);
  fail(error);
}

export async function priceEstimates(listId: string): Promise<Record<string, PriceEstimate>> {
  const { data, error } = await supabase.rpc('shopping_price_estimates', { p_list_id: listId });
  fail(error);
  return Object.fromEntries(((data ?? []) as PriceEstimate[]).map((p) => [p.item_id, { ...p, unit_price: Number(p.unit_price) }]));
}

export async function suggestions(workspaceId: string, listId: string | null): Promise<ShoppingSuggestion[]> {
  const { data, error } = await supabase.rpc('shopping_suggestions', { p_workspace_id: workspaceId, p_list_id: listId });
  fail(error);
  return (data ?? []) as ShoppingSuggestion[];
}

export interface CreateListInput {
  workspaceId: string;
  name: string;
  storeId?: string | null;
  storeName?: string | null;
  start?: 'empty' | 'carryover' | 'copy';
  sourceListId?: string | null;
  includeSuggestions?: boolean;
  budgetId?: string | null;
  calendarEventId?: string | null;
  isTemplate?: boolean;
}

export async function createList(input: CreateListInput): Promise<string> {
  const { data, error } = await supabase.rpc('shopping_create_list', {
    p_workspace_id: input.workspaceId,
    p_name: input.name,
    p_store_id: input.storeId ?? null,
    p_store_name: input.storeName ?? null,
    p_start: input.start ?? 'empty',
    p_source_list_id: input.sourceListId ?? null,
    p_include_suggestions: input.includeSuggestions ?? false,
    p_budget_id: input.budgetId ?? null,
    p_calendar_event_id: input.calendarEventId ?? null,
    p_is_template: input.isTemplate ?? false,
  });
  fail(error);
  return data as string;
}

export async function updateList(listId: string, patch: Partial<Pick<ShoppingList, 'name' | 'store_id' | 'budget_id' | 'calendar_event_id'>>) {
  const { error } = await supabase.from('shopping_lists').update(patch).eq('id', listId);
  fail(error);
}

export async function deleteList(listId: string) {
  const { error } = await supabase.from('shopping_lists').delete().eq('id', listId);
  fail(error);
}

// Quantos itens da loja ficaram da última compra (pra "Começar com").
export async function countCarryover(workspaceId: string, storeId: string | null): Promise<{ count: number; names: string[] }> {
  let query = supabase
    .from('shopping_list_items')
    .select('name, list:shopping_lists!inner(store_id)')
    .eq('workspace_id', workspaceId)
    .eq('carry_pending', true);
  query = storeId ? query.eq('list.store_id', storeId) : query.is('list.store_id', null);
  const { data, error } = await query;
  fail(error);
  return { count: data?.length ?? 0, names: (data ?? []).map((d) => d.name) };
}

export interface CompleteEntry {
  item_id: string;
  add_to_stock: boolean;
  create_item?: boolean;
  quantity?: number | null;
  unit_price?: number | null;
  expiration_date?: string | null;
  location_id?: string | null;
}

export async function completeList(listId: string, params: {
  entries: CompleteEntry[];
  carry: 'next' | 'list' | 'discard';
  carryListId?: string | null;
  saveTemplate?: boolean;
  templateName?: string | null;
}) {
  const { data, error } = await supabase.rpc('shopping_complete', {
    p_list_id: listId,
    p_entries: params.entries,
    p_carry: params.carry,
    p_carry_list_id: params.carryListId ?? null,
    p_save_template: params.saveTemplate ?? false,
    p_template_name: params.templateName ?? null,
  });
  fail(error);
  return data as { stock_entries: number; created_items: number; carried: number; template_id: string | null };
}

export interface BudgetOption { budget_id: string; name: string; amount_limit: number; current_spent: number }

export async function listBudgets(workspaceId: string): Promise<BudgetOption[]> {
  const { data, error } = await supabase.rpc('get_budget_status', { filter_workspace_id: workspaceId });
  fail(error);
  return ((data ?? []) as BudgetOption[]).map((b) => ({ ...b, amount_limit: Number(b.amount_limit) || 0, current_spent: Number(b.current_spent) || 0 }));
}

export interface EventOption { id: string; title: string; starts_on: string }

export async function upcomingEvents(workspaceId: string): Promise<EventOption[]> {
  const today = new Date().toLocaleDateString('sv-SE');
  const until = new Date(Date.now() + 30 * 86400000).toLocaleDateString('sv-SE');
  const { data, error } = await supabase
    .from('calendar_events')
    .select('id, title, starts_on')
    .eq('workspace_id', workspaceId)
    .gte('starts_on', today)
    .lte('starts_on', until)
    .order('starts_on')
    .limit(30);
  fail(error);
  return data ?? [];
}

export async function memberNames(workspaceId: string): Promise<Record<string, string>> {
  const { data, error } = await supabase
    .from('workspace_members')
    .select('user_id, profile:profiles(full_name, email)')
    .eq('workspace_id', workspaceId);
  fail(error);
  return Object.fromEntries((data ?? []).map((m) => {
    const p = m.profile as unknown as { full_name: string | null; email: string | null } | null;
    return [m.user_id, (p?.full_name || p?.email || 'Alguém').split(' ')[0]];
  }));
}

export const firstLetter = (name: string | null | undefined) => (name?.trim()?.[0] ?? '?').toUpperCase();
