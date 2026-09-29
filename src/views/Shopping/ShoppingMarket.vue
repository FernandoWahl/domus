<template>
  <div class="flex min-h-dvh flex-col bg-gray-50 text-gray-900 dark:bg-[#0b0b0d] dark:text-gray-100">
    <header class="sticky top-0 z-20 border-b border-gray-200 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-[#141417]/95">
      <div class="flex h-16 items-center gap-2 px-2">
        <router-link :to="`/shopping/${listId}`" aria-label="Sair do modo mercado" class="flex h-12 w-12 items-center justify-center rounded-lg text-gray-600 dark:text-gray-300">
          <VIcon name="md-close" class="h-6 w-6" />
        </router-link>
        <div class="min-w-0 flex-1">
          <p class="truncate text-[17px] font-bold">{{ list?.name ?? 'Lista' }}</p>
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ checked.length }} de {{ items.length }} · no carrinho {{ formatBRL(totals.cart) }}</p>
        </div>
        <button type="button" :aria-pressed="askPrice" class="h-12 rounded-lg px-2 text-xs text-gray-500 dark:text-gray-400" @click="toggleAskPrice">
          Preço<br>{{ askPrice ? 'ligado' : 'desligado' }}
        </button>
        <button type="button" aria-label="Ler código de barras" class="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-500 text-gray-900" @click="scanner = true">
          <BarcodeIcon />
        </button>
      </div>
      <p v-if="!isOnline || pendingSync" class="flex items-center gap-2 bg-brand-500/15 px-4 py-2 text-[13px] text-brand-800 dark:text-brand-200">
        <VIcon name="md-wifioff" class="h-4 w-4" />
        {{ !isOnline ? 'Sem internet' : 'Enviando' }}{{ pendingSync ? ` — ${pendingSync} ${pendingSync === 1 ? 'marcação esperando' : 'marcações esperando'} pra enviar` : ' — as marcações ficam guardadas' }}
      </p>
      <p class="flex items-center gap-2 px-4 py-1.5 text-xs text-gray-500 dark:text-gray-400">
        <span v-for="p in others" :key="p.user_id" class="inline-flex items-center gap-1 text-success-700 dark:text-success-400"><span class="h-2 w-2 rounded-full bg-success-500" />{{ p.name }} {{ p.market ? 'também está comprando' : 'está vendo a lista' }} ·</span>
        {{ wakeLockOn ? 'tela fica acesa' : 'a tela pode apagar' }}
      </p>
    </header>

    <LoadingSpinner v-if="loading" size="md" class="mt-10" />
    <main v-else class="flex-1 pb-28">
      <p v-if="!items.length" class="p-6 text-gray-500">Lista vazia. Toque em “+ Item” pra adicionar.</p>
      <section v-for="g in groups" :key="g.key">
        <h2 class="px-4 pb-1.5 pt-4 text-[13px] font-bold uppercase tracking-wider" :class="g.checkedGroup ? 'text-gray-400' : 'text-brand-600 dark:text-brand-400'">
          {{ g.title }}<template v-if="g.checkedGroup"> · {{ g.items.length }}</template>
        </h2>
        <ul>
          <li v-for="i in g.items" :key="i.id" :class="recentlyByOther(i) ? 'bg-success-500/10' : ''">
            <label class="flex items-center gap-4 border-t border-gray-200 px-4 dark:border-gray-800/80" :class="i.checked ? 'min-h-[52px]' : 'min-h-16'">
              <input
                type="checkbox"
                class="h-7 w-7 shrink-0 accent-brand-500"
                :checked="i.checked"
                @change="onToggle(i, ($event.target as HTMLInputElement).checked)"
              />
              <span class="min-w-0 flex-1 py-2">
                <span class="block" :class="i.checked ? 'text-[17px] text-gray-400 line-through dark:text-gray-600' : 'text-xl font-medium'">{{ i.name }}</span>
                <span v-if="!i.checked && (i.note || state.estimateOf(i))" class="block text-sm text-gray-500 dark:text-gray-400">
                  {{ [i.note, state.estimateOf(i) ? `~${formatBRL(state.estimateOf(i))}` : null].filter(Boolean).join(' · ') }}
                </span>
                <span v-else-if="recentlyByOther(i)" class="block text-sm text-success-700 dark:text-success-400">{{ nameOf(i.checked_by) }} marcou agora</span>
              </span>
              <span class="shrink-0 text-base text-gray-500 dark:text-gray-400">{{ formatShoppingQuantity(i.quantity, i.unit) }}</span>
            </label>
          </li>
        </ul>
      </section>
    </main>

    <div class="fixed inset-x-3 bottom-4 z-20 flex gap-2.5">
      <button type="button" class="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-gray-200 text-base font-semibold text-gray-800 dark:bg-gray-800 dark:text-gray-100" @click="editorOpen = true">
        <VIcon name="fa-plus" class="h-4 w-4" />Item
      </button>
      <router-link :to="`/shopping/${listId}/complete`" class="flex h-14 flex-[2] items-center justify-center rounded-2xl bg-brand-500 text-base font-bold text-gray-900">Terminei a compra</router-link>
    </div>

    <ItemEditorModal
      :show="editorOpen"
      :workspace-id="workspaceId"
      :sections="sections"
      :items="items"
      @close="editorOpen = false"
      @add="addFromEditor"
      @scan="editorOpen = false; scanner = true"
    />
    <CheckPriceModal :item="priceItem" :estimate="priceItem ? estimates[priceItem.id] ?? null : null" @save="savePrice" @skip="skipPrice" />
    <ShoppingScannerModal :show="scanner" :workspace-id="workspaceId" :items="items" @close="scanner = false" @check="(i) => onToggle(i, true)" @add-and-check="addAndCheck" />
  </div>
</template>

<script setup lang="ts">
// Modo mercado: letra grande, marcados descem, tela não apaga (Wake Lock),
// funciona sem internet (fila no aparelho) e mostra quem mais está comprando.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { storeToRefs } from 'pinia';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import ItemEditorModal from '@/components/shopping/ItemEditorModal.vue';
import CheckPriceModal from '@/components/shopping/CheckPriceModal.vue';
import ShoppingScannerModal from '@/components/shopping/ShoppingScannerModal.vue';
import BarcodeIcon from '@/components/shopping/BarcodeIcon.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { useOnlineStatus } from '@/composables/useOnlineStatus';
import { useShoppingListState } from '@/composables/useShoppingListState';
import { formatBRL } from '@/utils/currency';
import { formatShoppingQuantity } from '@/utils/shoppingParse';
import type { AddItemInput, ItemPatch, ShoppingItem } from '@/composables/useShopping';

const ASK_PRICE_KEY = 'domus.shopping.askPrice';

const route = useRoute();
const toast = useToast();
const { user } = useAuth();
const { isOnline } = useOnlineStatus();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const workspaceId = computed(() => currentWorkspace.value?.id ?? null);
const listId = computed(() => (route.params.id as string) || null);

const market = ref(true);
const state = useShoppingListState(listId, { market });
const { list, items, sections, loading, others, checked, groups, totals, estimates, pendingSync } = state;
const { nameOf } = state;

const editorOpen = ref(false);
const scanner = ref(false);

// ---- Preferência: perguntar preço ao marcar (por aparelho) --------------------
const readPref = () => {
  try { return localStorage.getItem(ASK_PRICE_KEY) !== '0'; } catch { return true; }
};
const askPrice = ref(readPref());
const toggleAskPrice = () => {
  askPrice.value = !askPrice.value;
  try { localStorage.setItem(ASK_PRICE_KEY, askPrice.value ? '1' : '0'); } catch { /* sem armazenamento */ }
};

// ---- Marcar ------------------------------------------------------------------
const priceItem = ref<ShoppingItem | null>(null);

const onToggle = (item: ShoppingItem, value: boolean) => {
  void state.saveItem(item, { checked: value });
  if (value && askPrice.value) priceItem.value = items.value.find((i) => i.id === item.id) ?? item;
};

const savePrice = (patch: ItemPatch, dontAsk: boolean) => {
  const item = priceItem.value;
  priceItem.value = null;
  if (dontAsk && askPrice.value) toggleAskPrice();
  if (item) void state.saveItem(item, patch);
};
const skipPrice = (dontAsk?: boolean) => {
  priceItem.value = null;
  if (dontAsk && askPrice.value) toggleAskPrice();
};

const recentlyByOther = (i: ShoppingItem) =>
  i.checked && !!i.checked_by && i.checked_by !== user.value?.id && !!i.checked_at && Date.now() - new Date(i.checked_at).getTime() < 5 * 60000;

// ---- Adicionar ---------------------------------------------------------------
const addFromEditor = async (input: AddItemInput) => {
  try {
    const r = await state.add(input);
    editorOpen.value = false;
    if (r?.merged) toast.info(`${r.name} já estava na lista — somei.`, 2500);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível adicionar (precisa de internet).');
  }
};

const addAndCheck = async (input: { name: string; estoque_item_id: string | null; category_id: string | null }) => {
  try {
    const r = await state.add({ ...input, source: 'scanner' });
    const item = r && items.value.find((i) => i.id === r.id);
    if (item) onToggle(item, true);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível adicionar.');
  }
};

// ---- Tela acesa (Screen Wake Lock) -------------------------------------------
type WakeLockSentinelLike = { release: () => Promise<void>; addEventListener: (e: string, cb: () => void) => void };
let wakeLock: WakeLockSentinelLike | null = null;
const wakeLockOn = ref(false);

const requestWakeLock = async () => {
  const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } };
  if (!nav.wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await nav.wakeLock.request('screen');
    wakeLockOn.value = true;
    wakeLock.addEventListener('release', () => { wakeLockOn.value = false; });
  } catch {
    wakeLockOn.value = false;
  }
};
const onVisibility = () => { if (document.visibilityState === 'visible') void requestWakeLock(); };

onMounted(() => {
  void requestWakeLock();
  document.addEventListener('visibilitychange', onVisibility);
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  void wakeLock?.release().catch(() => {});
});
</script>
