import { computed, ref } from 'vue';
import { updateItem, type ItemPatch, type ShoppingItem, type ShoppingList } from '@/composables/useShopping';

// Mercado sem sinal: marcações vão pra uma fila no aparelho e são enviadas
// quando a internet volta (evento "online" ou próxima tentativa). A lista
// aberta também fica guardada pra abrir sem internet. Só conveniência do
// aparelho — o banco continua sendo a fonte da verdade.

const QUEUE_KEY = 'domus.shopping.queue.v1';
const SNAPSHOT_KEY = (listId: string) => `domus.shopping.list.v1.${listId}`;

interface QueuedPatch { itemId: string; listId: string; patch: ItemPatch; at: number }

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sem armazenamento (aba privada): segue só online */
  }
};

const queue = ref<QueuedPatch[]>(read(QUEUE_KEY, []));
const flushing = ref(false);
let listening = false;

const persist = () => write(QUEUE_KEY, queue.value);

// Erro de rede (fetch falhou), não erro do banco — erro do banco não adianta
// repetir e é mostrado na hora.
const isNetworkError = (err: unknown) =>
  (typeof navigator !== 'undefined' && !navigator.onLine) ||
  (err instanceof TypeError) ||
  /fetch|network|Failed to fetch|Load failed/i.test(err instanceof Error ? err.message : String(err));

export async function flushShoppingQueue(): Promise<number> {
  if (flushing.value || !queue.value.length) return 0;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  flushing.value = true;
  let sent = 0;
  try {
    while (queue.value.length) {
      const next = queue.value[0];
      try {
        await updateItem(next.itemId, next.patch);
      } catch (err) {
        if (isNetworkError(err)) break;
        console.error('[Compras] marcação descartada (erro do banco):', err);
      }
      queue.value.shift();
      persist();
      sent++;
    }
  } finally {
    flushing.value = false;
  }
  return sent;
}

export function useShoppingOffline(listId?: () => string | null) {
  if (!listening && typeof window !== 'undefined') {
    window.addEventListener('online', () => void flushShoppingQueue());
    listening = true;
  }

  const pendingForList = computed(() => {
    const id = listId?.();
    return id ? queue.value.filter((q) => q.listId === id).length : queue.value.length;
  });

  // Tenta gravar; sem rede, enfileira (e junta com a marcação anterior do
  // mesmo item). Devolve 'queued' pra tela avisar.
  const saveItem = async (item: Pick<ShoppingItem, 'id' | 'list_id'>, patch: ItemPatch): Promise<'saved' | 'queued'> => {
    const enqueue = () => {
      const existing = queue.value.find((q) => q.itemId === item.id);
      if (existing) existing.patch = { ...existing.patch, ...patch };
      else queue.value.push({ itemId: item.id, listId: item.list_id, patch, at: Date.now() });
      persist();
      return 'queued' as const;
    };
    if (typeof navigator !== 'undefined' && !navigator.onLine) return enqueue();
    try {
      await updateItem(item.id, patch);
      return 'saved';
    } catch (err) {
      if (isNetworkError(err)) return enqueue();
      throw err;
    }
  };

  const saveSnapshot = (list: ShoppingList, items: ShoppingItem[]) => write(SNAPSHOT_KEY(list.id), { list, items, at: Date.now() });
  const loadSnapshot = (id: string) => read<{ list: ShoppingList; items: ShoppingItem[]; at: number } | null>(SNAPSHOT_KEY(id), null);

  // Aplica na lista local as marcações ainda na fila (tela sem internet).
  const applyQueued = (items: ShoppingItem[]) =>
    items.map((i) => {
      const q = queue.value.find((p) => p.itemId === i.id);
      return q ? { ...i, ...q.patch } : i;
    });

  return { pendingForList, flushing, saveItem, saveSnapshot, loadSnapshot, applyQueued, flush: flushShoppingQueue };
}
