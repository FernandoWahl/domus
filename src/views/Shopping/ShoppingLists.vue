<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Listas de compras">
      <template #actions>
        <PageAddButton label="Nova lista" @click="openNew()" />
      </template>
    </PageBreadcrumb>

    <div class="space-y-6">
      <LoadingSpinner v-if="loading" size="md" />

      <template v-else>
        <!-- Ativas -->
        <section class="space-y-3">
          <div v-if="!active.length" class="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-gray-300 p-6 dark:border-gray-700">
            <p class="text-base font-semibold text-gray-800 dark:text-white/90">Nenhuma lista aberta</p>
            <p class="text-sm text-gray-500 dark:text-gray-400">Crie uma aqui, peça pelo Telegram ("põe leite na lista") ou peça ao Cato pra montar uma.</p>
            <Button variant="primary" size="sm" icon="plus" :on-click="() => openNew()">Nova lista</Button>
          </div>
          <div v-else class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <router-link
              v-for="l in active"
              :key="l.id"
              :to="`/shopping/${l.id}`"
              class="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 transition-colors hover:border-brand-500/60 dark:border-gray-800 dark:bg-white/[0.03]"
            >
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-500">
                  <VIcon name="md-shoppingcart" class="h-5 w-5" />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-[15px] font-semibold text-gray-800 dark:text-white/90">{{ l.name }}</p>
                  <p class="truncate text-xs text-gray-500 dark:text-gray-400">{{ l.store?.name ?? 'Sem loja' }} · desde {{ fmtDate(l.created_at) }}</p>
                </div>
                <span v-if="recentActivity(l)" class="shrink-0 rounded-full bg-success-500/15 px-2 py-0.5 text-[11px] font-semibold text-success-700 dark:text-success-400">{{ recentActivity(l) }}</span>
              </div>
              <div class="h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                <span class="block h-full rounded-full bg-brand-500" :style="{ width: `${l.total ? Math.round((l.checked / l.total) * 100) : 0}%` }" />
              </div>
              <p class="flex items-center text-sm text-gray-500 dark:text-gray-400">
                <span><strong class="text-gray-800 dark:text-white">{{ l.checked }}</strong> de {{ l.total }} itens</span>
                <span class="flex-1" />
                <span v-if="forecasts[l.id] != null">previsto <strong class="text-gray-800 dark:text-white">{{ formatBRL(forecasts[l.id]) }}</strong></span>
              </p>
            </router-link>
          </div>
        </section>

        <div class="grid gap-4 lg:grid-cols-[1fr_1.9fr]">
          <!-- Modelos -->
          <PageCard bare>
            <div class="space-y-3">
              <div class="flex items-baseline gap-2">
                <h2 class="text-base font-semibold text-gray-800 dark:text-white/90">Modelos</h2>
                <span class="text-xs text-gray-500 dark:text-gray-400">listas prontas pra repetir</span>
              </div>
              <p v-if="!templates.length" class="text-sm text-gray-500 dark:text-gray-400">Nenhum ainda. Ao concluir uma compra, marque “Salvar como modelo”.</p>
              <div v-for="t in templates" :key="t.id" class="flex items-center gap-3 rounded-xl bg-gray-50 p-3 dark:bg-white/[0.03]">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-semibold text-gray-800 dark:text-white/90">{{ t.name }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">{{ t.total }} itens{{ t.store ? ` · ${t.store.name}` : '' }}</p>
                </div>
                <router-link :to="`/shopping/${t.id}`" class="h-9 rounded-lg px-3 text-sm leading-9 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5">Editar</router-link>
                <button type="button" class="h-9 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-white dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5" @click="openNew({ template: t.id })">Usar</button>
              </div>
            </div>
          </PageCard>

          <!-- Concluídas -->
          <PageCard bare>
            <div class="space-y-3">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-base font-semibold text-gray-800 dark:text-white/90">Concluídas</h2>
                <span class="text-xs text-gray-500 dark:text-gray-400">histórico por loja</span>
                <span class="flex-1" />
                <label class="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  Loja
                  <select v-model="storeFilter" class="h-9 rounded-lg border border-gray-300 bg-transparent px-2 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
                    <option :value="null">Todas</option>
                    <option v-for="s in stores" :key="s.id" :value="s.id">{{ s.name }}</option>
                  </select>
                </label>
              </div>
              <p v-if="!completed.length" class="text-sm text-gray-500 dark:text-gray-400">Nenhuma compra concluída{{ storeFilter ? ' nessa loja' : '' }}.</p>
              <ul v-else class="divide-y divide-gray-100 dark:divide-gray-800">
                <li v-for="c in completed" :key="c.id" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 sm:grid-cols-[minmax(0,1.6fr)_80px_1fr_110px_90px]">
                  <router-link :to="`/shopping/${c.id}`" class="min-w-0">
                    <p class="truncate text-sm font-semibold text-gray-800 dark:text-white/90">{{ c.name }}</p>
                    <p class="truncate text-xs text-gray-500 dark:text-gray-400">{{ c.store?.name ?? 'Sem loja' }}<span class="sm:hidden"> · {{ fmtDate(c.completed_at) }}</span></p>
                  </router-link>
                  <span class="hidden text-sm text-gray-600 dark:text-gray-300 sm:block">{{ fmtDate(c.completed_at) }}</span>
                  <span class="hidden text-sm text-gray-600 dark:text-gray-300 sm:block">{{ c.checked }} de {{ c.total }}<span v-if="c.total > c.checked" class="text-gray-400"> · {{ c.total - c.checked }} ficaram</span></span>
                  <span class="text-right text-sm font-semibold text-gray-800 dark:text-white">{{ c.total_paid != null ? formatBRL(c.total_paid) : '—' }}</span>
                  <button type="button" class="hidden h-9 justify-self-end rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5 sm:block" @click="openNew({ repeat: c.id })">Repetir</button>
                </li>
              </ul>
            </div>
          </PageCard>
        </div>
      </template>
    </div>

    <NewListModal
      :show="newModal.show"
      :workspace-id="currentWorkspace?.id ?? null"
      :preset-template-id="newModal.template"
      :preset-repeat-id="newModal.repeat"
      @close="newModal.show = false"
      @created="load"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Casa › Compras: listas ativas, modelos e histórico de compras por loja.
import { ref, watch } from 'vue';
import { useQuickCreate } from '@/composables/useQuickCreate';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import PageCard from '@/components/ui/PageCard.vue';
import Button from '@/components/ui/Button.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import NewListModal from '@/components/shopping/NewListModal.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import {
  listShoppingLists, listStores, memberNames, priceEstimates, listItems,
  type ShoppingListWithCounts, type ShoppingStore,
} from '@/composables/useShopping';

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { user } = useAuth();
const toast = useToast();

const loading = ref(true);
const active = ref<ShoppingListWithCounts[]>([]);
const templates = ref<ShoppingListWithCounts[]>([]);
const completed = ref<ShoppingListWithCounts[]>([]);
const stores = ref<ShoppingStore[]>([]);
const names = ref<Record<string, string>>({});
const forecasts = ref<Record<string, number>>({});
const storeFilter = ref<string | null>(null);
const newModal = ref({ show: false, template: null as string | null, repeat: null as string | null });

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');

// "Ana marcou há 3 min": marcação de outra pessoa nos últimos 30 minutos.
const recentActivity = (l: ShoppingListWithCounts) => {
  if (!l.last_checked_at || !l.last_checked_by || l.last_checked_by === user.value?.id) return '';
  const minutes = Math.round((Date.now() - new Date(l.last_checked_at).getTime()) / 60000);
  if (minutes > 30) return '';
  return `${names.value[l.last_checked_by] ?? 'Alguém'} marcou ${minutes <= 1 ? 'agora' : `há ${minutes} min`}`;
};

// Previsto de cada lista ativa = preço conhecido × quantidade.
const loadForecasts = async (lists: ShoppingListWithCounts[]) => {
  const entries = await Promise.all(lists.map(async (l) => {
    try {
      const [its, est] = await Promise.all([listItems(l.id), priceEstimates(l.id)]);
      let total = 0;
      let any = false;
      its.forEach((i) => {
        const unit = i.unit_price ?? est[i.id]?.unit_price;
        if (unit != null) { total += unit * Number(i.bought_quantity ?? i.quantity ?? 1); any = true; }
      });
      return [l.id, any ? Math.round(total * 100) / 100 : null] as const;
    } catch {
      return [l.id, null] as const;
    }
  }));
  forecasts.value = Object.fromEntries(entries.filter(([, v]) => v != null)) as Record<string, number>;
};

const loadCompleted = async () => {
  if (!currentWorkspace.value) return;
  completed.value = await listShoppingLists(currentWorkspace.value.id, 'completed', storeFilter.value);
};

const load = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  loading.value = true;
  try {
    const [a, t, s, n] = await Promise.all([
      listShoppingLists(ws, 'active'), listShoppingLists(ws, 'templates'), listStores(ws), memberNames(ws),
    ]);
    active.value = a;
    templates.value = t;
    stores.value = s;
    names.value = n;
    await loadCompleted();
    void loadForecasts(a);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível carregar as listas.');
  } finally {
    loading.value = false;
  }
};

const openNew = (preset: { template?: string; repeat?: string } = {}) => {
  newModal.value = { show: true, template: preset.template ?? null, repeat: preset.repeat ?? null };
};

watch(storeFilter, () => void loadCompleted());
watch(() => currentWorkspace.value?.id, load, { immediate: true });

// "+" do menu (Nova lista de compras).
useQuickCreate(() => openNew());
</script>
