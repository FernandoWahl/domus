import { computed, ref, watch, type Ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { useShoppingOffline } from '@/composables/useShoppingOffline';
import { useShoppingRealtime } from '@/composables/useShoppingRealtime';
import {
  addItem,
  deleteItem,
  getItem,
  getShoppingList,
  listBudgets,
  listItems,
  listSections,
  memberNames,
  priceEstimates,
  type AddItemInput,
  type BudgetOption,
  type ItemPatch,
  type PriceEstimate,
  type Section,
  type ShoppingItem,
  type ShoppingList,
} from '@/composables/useShopping';

// Estado de UMA lista aberta: itens (com tempo real e fila offline),
// preços previstos, seções, nomes dos membros e o orçamento ligado.
// Compartilhado pela tela da lista e pelo modo mercado.

export interface ItemGroup { key: string; title: string; items: ShoppingItem[]; checkedGroup?: boolean }

const OTHER_SECTION = 'Outros';

export const lineQuantity = (i: Pick<ShoppingItem, 'bought_quantity' | 'quantity'>) => Number(i.bought_quantity ?? i.quantity ?? 1);

export function useShoppingListState(listId: Ref<string | null>, options: { market?: Ref<boolean> } = {}) {
  const { currentWorkspace } = storeToRefs(useWorkspaceStore());
  const { user } = useAuth();
  const toast = useToast();
  const offline = useShoppingOffline(() => listId.value);

  const list = ref<ShoppingList | null>(null);
  const items = ref<ShoppingItem[]>([]);
  const estimates = ref<Record<string, PriceEstimate>>({});
  const sections = ref<Section[]>([]);
  const names = ref<Record<string, string>>({});
  const budget = ref<BudgetOption | null>(null);
  const loading = ref(true);
  const fromSnapshot = ref(false);
  const notFound = ref(false);

  const me = computed(() => (user.value ? { id: user.value.id, name: names.value[user.value.id] ?? 'Você' } : null));
  const readOnly = computed(() => list.value?.status === 'completed');

  const sectionName = (id: string | null) => sections.value.find((s) => s.id === id)?.name ?? OTHER_SECTION;
  const nameOf = (userId: string | null) => (userId ? (userId === user.value?.id ? 'você' : names.value[userId] ?? 'alguém') : '');

  const refreshEstimates = async () => {
    if (!listId.value) return;
    try {
      estimates.value = await priceEstimates(listId.value);
    } catch (err) {
      console.error('[Compras] preços previstos:', err);
    }
  };

  const load = async () => {
    const id = listId.value;
    const ws = currentWorkspace.value?.id;
    if (!id || !ws) return;
    loading.value = true;
    notFound.value = false;
    try {
      const [l, its, secs, members] = await Promise.all([getShoppingList(id), listItems(id), listSections(ws), memberNames(ws)]);
      if (!l) {
        notFound.value = true;
        return;
      }
      list.value = l;
      items.value = offline.applyQueued(its);
      sections.value = secs;
      names.value = members;
      fromSnapshot.value = false;
      offline.saveSnapshot(l, its);
      void refreshEstimates();
      if (l.budget_id) {
        listBudgets(ws).then((all) => { budget.value = all.find((b) => b.budget_id === l.budget_id) ?? null; }).catch(() => {});
      } else {
        budget.value = null;
      }
      void offline.flush();
    } catch (err) {
      const snap = offline.loadSnapshot(id);
      if (snap) {
        list.value = snap.list;
        items.value = offline.applyQueued(snap.items);
        fromSnapshot.value = true;
      } else {
        toast.error(err instanceof Error ? err.message : 'Não foi possível carregar a lista.');
      }
    } finally {
      loading.value = false;
    }
  };

  // Tempo real: aplica a mudança que chegou (de outro membro, do Telegram…).
  const onRemote = async (event: 'INSERT' | 'UPDATE' | 'DELETE', row: Partial<ShoppingItem> & { id: string }) => {
    if (event === 'DELETE') {
      items.value = items.value.filter((i) => i.id !== row.id);
      return;
    }
    const full = row.list_id && row.name !== undefined ? (row as ShoppingItem) : await getItem(row.id).catch(() => null);
    if (!full) return;
    const idx = items.value.findIndex((i) => i.id === full.id);
    if (idx >= 0) items.value.splice(idx, 1, { ...items.value[idx], ...full });
    else {
      items.value.push(full);
      void refreshEstimates();
    }
  };

  const market = options.market ?? ref(false);
  const { others } = useShoppingRealtime(listId, me, market, (e, row) => void onRemote(e, row));

  watch([listId, () => currentWorkspace.value?.id], load, { immediate: true });

  // ---- Ações -----------------------------------------------------------------
  const patchLocal = (id: string, patch: ItemPatch) => {
    const idx = items.value.findIndex((i) => i.id === id);
    if (idx >= 0) items.value.splice(idx, 1, { ...items.value[idx], ...patch } as ShoppingItem);
  };

  const saveItem = async (item: ShoppingItem, patch: ItemPatch) => {
    const before = { ...item };
    const local: ItemPatch & Partial<ShoppingItem> = { ...patch };
    if (patch.checked === true) Object.assign(local, { checked_by: user.value?.id ?? null, checked_at: new Date().toISOString() });
    if (patch.checked === false) Object.assign(local, { checked_by: null, checked_at: null });
    patchLocal(item.id, local);
    try {
      const result = await offline.saveItem(item, patch);
      if (result === 'queued') toast.info('Sem internet: a marcação vai quando a conexão voltar.', 2500);
    } catch (err) {
      patchLocal(item.id, before);
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  };

  const add = async (input: AddItemInput) => {
    if (!listId.value) return null;
    const result = await addItem(listId.value, input);
    // O tempo real traz a linha; busca já pra não depender dele.
    const fresh = await getItem(result.id).catch(() => null);
    if (fresh) void onRemote(result.merged ? 'UPDATE' : 'INSERT', fresh);
    return result;
  };

  const remove = async (item: ShoppingItem) => {
    items.value = items.value.filter((i) => i.id !== item.id);
    try {
      await deleteItem(item.id);
    } catch (err) {
      items.value.push(item);
      toast.error(err instanceof Error ? err.message : 'Não foi possível remover.');
    }
  };

  // ---- Derivados -------------------------------------------------------------
  const pending = computed(() => items.value.filter((i) => !i.checked));
  const checked = computed(() => items.value.filter((i) => i.checked));

  const groups = computed<ItemGroup[]>(() => {
    const bySection = new Map<string, ShoppingItem[]>();
    pending.value.forEach((i) => {
      const key = i.category_id ?? '';
      bySection.set(key, [...(bySection.get(key) ?? []), i]);
    });
    const out: ItemGroup[] = [...bySection.entries()]
      .map(([key, its]) => ({ key, title: sectionName(key || null), items: its.sort((a, b) => a.position - b.position) }))
      .sort((a, b) => (a.key === '' ? 1 : b.key === '' ? -1 : a.title.localeCompare(b.title, 'pt-BR')));
    if (checked.value.length) {
      out.push({
        key: '__checked',
        title: 'No carrinho',
        checkedGroup: true,
        items: [...checked.value].sort((a, b) => String(b.checked_at).localeCompare(String(a.checked_at))),
      });
    }
    return out;
  });

  const estimateOf = (i: ShoppingItem) => estimates.value[i.id]?.unit_price ?? null;
  const lineTotal = (i: ShoppingItem) => {
    const unit = i.unit_price ?? estimateOf(i);
    return unit == null ? null : Math.round(unit * lineQuantity(i) * 100) / 100;
  };

  const totals = computed(() => {
    let forecast = 0;
    let cart = 0;
    let priced = 0;
    items.value.forEach((i) => {
      const line = lineTotal(i);
      if (line != null) forecast += line;
      if (i.checked && i.unit_price != null) {
        cart += i.unit_price * lineQuantity(i);
        priced++;
      }
    });
    return { forecast: Math.round(forecast * 100) / 100, cart: Math.round(cart * 100) / 100, priced };
  });

  // Atividade recente: marcações e itens adicionados por outros canais/pessoas.
  const activity = computed(() =>
    [
      ...items.value.filter((i) => i.checked_at).map((i) => ({ at: i.checked_at!, who: i.checked_by, text: `marcou ${i.name}` })),
      ...items.value.filter((i) => i.source !== 'manual' || i.created_by !== user.value?.id).map((i) => ({
        at: i.created_at,
        who: i.created_by,
        text: i.source === 'telegram' ? `adicionou ${i.name} pelo Telegram` : i.source === 'cato' ? `pediu ${i.name} ao Cato` : `adicionou ${i.name}`,
      })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 6),
  );

  return {
    list, items, estimates, sections, names, budget, loading, fromSnapshot, notFound, readOnly, others, me,
    pending, checked, groups, totals, activity, pendingSync: offline.pendingForList,
    load, saveItem, add, remove, sectionName, nameOf, estimateOf, lineTotal, refreshEstimates,
  };
}
