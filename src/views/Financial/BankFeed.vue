<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <template #actions>
        <button
          v-if="pluggyEnabled && items.length"
          type="button"
          class="inline-flex h-11 items-center gap-2 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
          :disabled="fetchingBank"
          @click="fetchFromBank"
        >
          <VIcon name="fa-sync-alt" :class="['size-3.5', fetchingBank ? 'animate-spin' : '']" />
          <span class="hidden sm:inline">{{ fetchingBank ? 'Buscando…' : 'Buscar no banco agora' }}</span>
        </button>
      </template>
    </PageBreadcrumb>

    <div v-if="pluggyEnabled" class="mb-4 flex gap-2" role="tablist" aria-label="Origem dos lançamentos a conferir">
      <button
        v-for="tab in sourceTabs"
        :key="tab.value"
        type="button"
        role="tab"
        :aria-selected="source === tab.value"
        :class="['inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors', source === tab.value ? 'bg-brand-500 text-gray-950' : 'border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5']"
        @click="source = tab.value"
      >
        {{ tab.label }}
        <span v-if="tab.count" :class="['rounded-full px-1.5 text-xs font-semibold', source === tab.value ? 'bg-gray-950/15' : 'bg-brand-500/15 text-brand-600 dark:text-brand-400']">{{ tab.count }}</span>
      </button>
    </div>

    <PhoneNotificationsFeed v-if="!pluggyEnabled || source === 'phone'" @changed="refreshPhoneCount(currentWorkspace?.id)" />

    <PageCard v-else bare>
      <!-- Filtros e seletor de conta só dividem a linha em tela larga (xl):
           abaixo disso o seletor desce, senão era empurrado pra fora. -->
      <div class="mb-4 flex min-w-0 flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div class="no-scrollbar min-w-0 max-w-full overflow-x-auto">
          <FilterPillSelector v-model="filter" sheet-title="Mostrar" :options="filterOptions" />
        </div>
        <select
          v-if="bankAccounts.length > 1"
          v-model="accountFilter"
          class="h-10 w-full min-w-0 rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 sm:w-auto sm:max-w-xs"
          aria-label="Conta do banco"
        >
          <option :value="null">Todas as contas do banco</option>
          <option v-for="a in bankAccounts" :key="a.id" :value="a.id">{{ a.label }}</option>
        </select>
      </div>

      <!-- Lote -->
      <div
        v-if="selected.size && filter !== 'changed' && filter !== 'decided'"
        class="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
      >
        <strong class="text-gray-800 dark:text-white/90">{{ selected.size }} selecionado{{ selected.size > 1 ? 's' : '' }}</strong>
        <span class="text-gray-500 dark:text-gray-400">· {{ formatCurrency(selectedTotal) }}</span>
        <span class="flex-1"></span>
        <button v-role="'finance'" v-if="filter === 'ignored'" type="button" class="h-9 rounded-lg border border-gray-300 px-3 font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200" :disabled="bulkBusy" @click="restoreSelected">Voltar pra a conferir</button>
        <template v-else>
          <button v-role="'finance'" type="button" class="h-9 rounded-lg border border-gray-300 px-3 font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200" :disabled="bulkBusy" @click="runBulk('ignore')">Ignorar</button>
          <button v-role="'finance'" type="button" class="h-9 rounded-lg bg-brand-500 px-3 font-semibold text-gray-950 disabled:opacity-50" :disabled="bulkBusy" @click="runBulk('import_suggested')">
            Importar com as sugestões
          </button>
        </template>
      </div>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="!items.length"
        icon="md-accountbalance"
        title="Nenhum banco conectado"
        description="Conecte um banco em Configurações › Open Finance. O que chegar do banco aparece aqui pra você decidir."
        action-label="Abrir Open Finance"
        :on-action="() => router.push('/settings/pluggy')"
      />

      <EmptyState
        v-else-if="!entries.length"
        icon="fa-check-circle"
        :title="emptyTitle"
        :description="filter === 'pending' ? 'Quando o banco mandar lançamentos novos, eles aparecem aqui.' : undefined"
      />

      <div v-else class="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800">
        <div v-if="selectable" class="flex items-center gap-3 px-4 py-2.5">
          <label class="flex flex-1 cursor-pointer items-center gap-3 text-sm font-medium text-gray-700 dark:text-gray-200">
            <input
              type="checkbox"
              class="size-4 shrink-0 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800"
              :checked="allSelected"
              :indeterminate.prop="selected.size > 0 && !allSelected"
              @change="toggleAll"
            />
            {{ allSelected ? 'Desmarcar todos' : `Selecionar todos (${entries.length})` }}
          </label>
          <button
            v-if="canIgnoreAll"
            v-role="'finance'"
            type="button"
            class="h-9 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/5"
            :disabled="bulkBusy"
            @click="ignoreAll"
          >
            Ignorar todos
          </button>
        </div>
        <template v-for="group in groups" :key="group.day">
          <div class="flex items-center gap-3 bg-gray-50 px-4 py-2 text-xs font-semibold text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
            <input
              v-if="selectable"
              type="checkbox"
              class="size-4 shrink-0 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800"
              :checked="groupSelected(group.entries)"
              :indeterminate.prop="groupPartial(group.entries)"
              :aria-label="`Selecionar ${group.label}`"
              @change="toggleGroup(group.entries)"
            />
            <span class="flex-1">{{ group.label }}</span>
            <span>{{ group.entries.length }}</span>
          </div>
          <!-- Até xl: nome e valor numa linha, etiquetas e botões embaixo.
               xl+: tudo numa linha só (xl:contents solta o bloco de baixo). -->
          <div
            v-for="e in group.entries"
            :key="e.id"
            class="flex min-w-0 flex-col gap-2 overflow-hidden border-t border-gray-100 px-4 py-3 dark:border-gray-800 xl:flex-row xl:items-center xl:gap-3"
          >
            <div class="flex min-w-0 flex-1 items-center gap-3">
              <input
                v-if="selectable"
                type="checkbox"
                class="size-4 shrink-0 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800"
                :checked="selected.has(e.id)"
                :aria-label="`Selecionar ${entryTitle(e)}`"
                @change="toggle(e.id)"
              />
              <BankLogo :entry="e" />
              <button type="button" class="min-w-0 flex-1 text-left" @click="open(e)">
                <p class="truncate text-sm font-semibold text-gray-800 dark:text-white/90" :title="fullDescription(e)">{{ entryTitle(e) }}</p>
                <p class="truncate text-xs text-gray-500 dark:text-gray-400" :title="bankAccountName(e)">
                  {{ bankAccountName(e) }} · {{ formatTime(e.date) }}
                  <template v-if="e.bank_status === 'PENDING'"> · pendente</template>
                </p>
                <p v-if="e.installment_total" class="truncate text-xs font-medium text-brand-600 dark:text-brand-400" :title="installmentLabel(e) ?? ''">{{ installmentLabel(e) }}</p>
              </button>
              <span :class="['shrink-0 whitespace-nowrap text-sm font-semibold xl:hidden', e.direction === 'in' ? 'text-green-600 dark:text-green-400' : 'text-red-500']">
                {{ e.direction === 'in' ? '+' : '−' }} {{ formatCurrency(e.amount) }}
              </span>
            </div>

            <div class="flex min-w-0 flex-wrap items-center justify-between gap-2 xl:contents">
              <div class="flex min-w-0 flex-wrap items-center gap-1.5 xl:w-[32%] xl:shrink-0">
                <template v-if="filter === 'changed' || e.bank_change">
                  <span class="rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-semibold text-red-600 dark:text-red-300">
                    {{ e.bank_change === 'deleted' ? 'Sumiu do banco' : 'Mudou no banco' }}
                  </span>
                </template>
                <template v-else-if="e.status === 'pending'">
                  <span class="max-w-[12rem] truncate rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-200" :title="destinationName(e)">{{ destinationName(e) }}</span>
                  <span
                    :title="categoryName(e.suggested_category_id) ?? 'Sem categoria'"
                    :class="['max-w-[12rem] truncate rounded-md border border-dashed px-2 py-0.5 text-xs', e.suggested_category_id ? 'border-gray-400 text-gray-700 dark:text-gray-300' : 'border-brand-500 text-brand-600 dark:text-brand-400']"
                  >{{ categoryName(e.suggested_category_id) ?? 'Sem categoria' }}</span>
                  <span v-if="e.suggested_match_id" class="rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-semibold text-blue-600 dark:text-blue-300">Possível duplicado</span>
                </template>
                <template v-else>
                  <span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">{{ STATUS_LABEL[e.status] }}</span>
                </template>
              </div>

              <span :class="['hidden w-28 shrink-0 whitespace-nowrap text-right text-sm font-semibold xl:block', e.direction === 'in' ? 'text-green-600 dark:text-green-400' : 'text-red-500']">
                {{ e.direction === 'in' ? '+' : '−' }} {{ formatCurrency(e.amount) }}
              </span>

              <div class="flex shrink-0 justify-end gap-1.5 xl:w-44">
                <template v-if="filter === 'changed'">
                  <button v-role="'finance'" type="button" class="h-8 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/5" @click="act(e, 'dismiss_change')">Manter</button>
                  <button v-role="'finance'" v-if="e.bank_change === 'updated'" type="button" class="h-8 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-gray-950" @click="act(e, 'apply_change')">Atualizar</button>
                </template>
                <template v-else-if="e.status === 'pending'">
                  <button type="button" class="h-8 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/5" @click="open(e)">Abrir</button>
                  <button v-role="'finance'" v-if="!e.suggested_match_id && canQuickImport(e)" type="button" class="h-8 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-gray-950" @click="quickImport(e)">Importar</button>
                </template>
                <template v-else-if="e.status === 'ignored'">
                  <button v-role="'finance'" type="button" class="h-8 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/5" @click="act(e, 'restore')">Voltar</button>
                </template>
              </div>
            </div>
          </div>
        </template>
      </div>
      <p v-if="filter === 'pending' && entries.length" class="mt-3 text-xs text-gray-500 dark:text-gray-400">
        Categoria tracejada é sugestão (regra); vira definitiva ao importar. "Importar com as sugestões" pula quem está sem categoria, sem conta vinculada ou com possível duplicado.
      </p>
    </PageCard>

    <BankFeedDecisionModal
      :entry="current"
      :position="currentIndex + 1"
      :total="filter === 'pending' || filter === 'duplicates' ? entries.length : 0"
      :accounts="accountsList"
      :cards="cardsList"
      :categories="categoriesList"
      :tags="tagsList"
      @close="current = null"
      @skip="openNext(current?.id)"
      @decided="onDecided"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import FilterPillSelector from '@/components/ui/FilterPillSelector.vue';
import BankFeedDecisionModal from '@/components/financial/BankFeedDecisionModal.vue';
import PhoneNotificationsFeed from '@/components/financial/PhoneNotificationsFeed.vue';
import { usePendingBankNotificationCount } from '@/composables/useBankNotifications';
import { usePluggyEnabled } from '@/composables/usePluggyEnabled';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useNotification } from '@/composables/useNotification';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import {
  bulkEntries, entryTitle, fetchBankFeed, importEntry, installmentLabel, setEntryStatus, useBankFeedCounts,
  type BankFeedEntry, type BankFeedFilter,
} from '@/composables/useBankFeed';

/* eslint-disable @typescript-eslint/no-explicit-any */
const currentPageTitle = 'A conferir';
const router = useRouter();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: notifyError } = useNotification();
const { counts, refresh: refreshCounts } = useBankFeedCounts();

const STATUS_LABEL: Record<string, string> = { imported: 'Importado', linked: 'Vinculado', ignored: 'Ignorado', pending: 'A conferir' };

// Duas origens na mesma tela: o banco (Open Finance) e as notificações do celular (Android).
// Com o Open Finance desligado para o espaço (app_feature_flags) só sobra a do celular.
const { pluggyEnabled } = usePluggyEnabled();
const source = ref<'bank' | 'phone'>('bank');
const { pending: phonePending, refresh: refreshPhoneCount } = usePendingBankNotificationCount();
const sourceTabs = computed(() => [
  { value: 'bank' as const, label: 'Banco', count: counts.value.pending },
  { value: 'phone' as const, label: 'Notificações do celular', count: phonePending.value },
]);

const filter = ref<BankFeedFilter>('pending');
const accountFilter = ref<string | null>(null);
const entries = ref<BankFeedEntry[]>([]);
const loading = ref(true);
const fetchingBank = ref(false);
const bulkBusy = ref(false);
const selected = ref(new Set<string>());
const current = ref<BankFeedEntry | null>(null);

const items = ref<any[]>([]);
const bankAccounts = ref<{ id: string; label: string }[]>([]);
const accountsList = ref<any[]>([]);
const cardsList = ref<any[]>([]);
const categoriesList = ref<any[]>([]);
const tagsList = ref<any[]>([]);

const filterOptions = computed(() => [
  { value: 'pending', label: 'A conferir', count: counts.value.pending },
  { value: 'duplicates', label: 'Possível duplicado', count: counts.value.duplicates },
  { value: 'changed', label: 'Mudou no banco', count: counts.value.changed },
  { value: 'decided', label: 'Decididos' },
  { value: 'ignored', label: 'Ignorados' },
]);
const emptyTitle = computed(() => ({
  pending: 'Tudo conferido',
  duplicates: 'Nenhum possível duplicado',
  changed: 'Nada mudou no banco',
  decided: 'Nada decidido ainda',
  ignored: 'Nada ignorado',
}[filter.value]));
const selectable = computed(() => ['pending', 'duplicates', 'ignored'].includes(filter.value));
const currentIndex = computed(() => Math.max(0, entries.value.findIndex((e) => e.id === current.value?.id)));
const selectedTotal = computed(() => entries.value.filter((e) => selected.value.has(e.id)).reduce((s, e) => s + Number(e.amount), 0));

const groups = computed(() => {
  const map = new Map<string, BankFeedEntry[]>();
  for (const e of entries.value) {
    const day = new Date(e.date).toLocaleDateString('sv-SE');
    if (!map.has(day)) map.set(day, []);
    map.get(day)!.push(e);
  }
  return [...map.entries()].map(([day, list]) => ({ day, label: dayLabel(day), entries: list }));
});

const loadLists = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  const [its, pas, accs, cards, cats, tags] = await Promise.all([
    supabase.from('pluggy_items').select('id, pluggy_item_id, connector_name').eq('workspace_id', ws),
    supabase.from('pluggy_accounts').select('id, name, number, kind, enabled, pluggy_items(connector_name)').eq('workspace_id', ws),
    supabase.from('accounts').select('id, name, archived, institutions(logo_base64)').eq('workspace_id', ws).order('name'),
    supabase.from('credit_cards').select('id, name, brand, last_4_digits, archived').eq('workspace_id', ws).order('name'),
    supabase.from('categories_resolved').select('*').eq('workspace_id', ws).order('name'),
    supabase.from('tags').select('id, name, color').eq('workspace_id', ws).order('name'),
  ]);
  items.value = its.data ?? [];
  bankAccounts.value = (pas.data ?? []).map((a: any) => ({
    id: a.id,
    label: [a.pluggy_items?.connector_name, a.name].filter(Boolean).join(' · '),
  }));
  accountsList.value = accs.data ?? [];
  cardsList.value = cards.data ?? [];
  categoriesList.value = cats.data ?? [];
  tagsList.value = tags.data ?? [];
};

const loadEntries = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  loading.value = true;
  try {
    entries.value = await fetchBankFeed(ws, filter.value, accountFilter.value);
    selected.value = new Set();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar A conferir.');
  } finally {
    loading.value = false;
  }
};

const reload = async () => {
  await Promise.all([loadEntries(), refreshCounts(currentWorkspace.value?.id, true)]);
};

const fetchFromBank = async () => {
  fetchingBank.value = true;
  let inserted = 0;
  let refreshRequested = false;
  try {
    for (const it of items.value) {
      const r = await callEdgeFunction<{ inserted: number; refreshRequested?: boolean }>('pluggy-sync', {
        itemId: it.pluggy_item_id,
        workspaceId: currentWorkspace.value?.id,
        refresh: true,
      });
      inserted += r.inserted ?? 0;
      refreshRequested = refreshRequested || !!r.refreshRequested;
    }
    const found = inserted ? `${inserted} lançamento(s) novo(s) do banco.` : 'Nada novo por enquanto.';
    success('Pronto', refreshRequested ? `${found} Pedimos dados novos ao banco — o que chegar aparece aqui em alguns minutos.` : found);
    await reload();
  } catch (err: unknown) {
    notifyError('Erro ao buscar no banco', err instanceof Error ? err.message : 'Tente de novo.');
  } finally {
    fetchingBank.value = false;
  }
};

const allSelected = computed(() => entries.value.length > 0 && entries.value.every((e) => selected.value.has(e.id)));
const toggleAll = () => {
  selected.value = allSelected.value ? new Set() : new Set(entries.value.map((e) => e.id));
};
const groupSelected = (list: BankFeedEntry[]) => list.every((e) => selected.value.has(e.id));
const groupPartial = (list: BankFeedEntry[]) => !groupSelected(list) && list.some((e) => selected.value.has(e.id));
const toggleGroup = (list: BankFeedEntry[]) => {
  const next = new Set(selected.value);
  const on = !groupSelected(list);
  list.forEach((e) => (on ? next.add(e.id) : next.delete(e.id)));
  selected.value = next;
};

const toggle = (id: string) => {
  const next = new Set(selected.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selected.value = next;
};

const runBulk = async (action: 'import_suggested' | 'ignore') => {
  bulkBusy.value = true;
  try {
    const r = await bulkEntries([...selected.value], action);
    const verb = action === 'ignore' ? 'ignorado(s)' : 'importado(s)';
    success('Pronto', `${r.done} ${verb}${r.skipped ? ` · ${r.skipped} pulado(s) — abra pra decidir` : ''}.`);
    await reload();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível concluir.');
  } finally {
    bulkBusy.value = false;
  }
};

const canIgnoreAll = computed(() => ['pending', 'duplicates'].includes(filter.value) && entries.value.length > 0);

// Ignora tudo que a lista mostra (respeita filtro e conta). Reversível em "Ignorados".
const ignoreAll = async () => {
  const ids = entries.value.map((e) => e.id);
  if (!ids.length) return;
  if (!window.confirm(`Ignorar ${ids.length} lançamento(s)? Dá pra desfazer em "Ignorados".`)) return;
  bulkBusy.value = true;
  try {
    const r = await bulkEntries(ids, 'ignore');
    success('Pronto', `${r.done} ignorado(s)${r.skipped ? ` · ${r.skipped} pulado(s)` : ''}.`);
    await reload();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível concluir.');
  } finally {
    bulkBusy.value = false;
  }
};

const restoreSelected = async () => {
  bulkBusy.value = true;
  try {
    for (const id of selected.value) await setEntryStatus(id, 'restore');
    await reload();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível concluir.');
  } finally {
    bulkBusy.value = false;
  }
};

const act = async (e: BankFeedEntry, action: 'restore' | 'dismiss_change' | 'apply_change') => {
  try {
    await setEntryStatus(e.id, action);
    await reload();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível concluir.');
  }
};

const canQuickImport = (e: BankFeedEntry) =>
  !!e.suggested_category_id && !!(e.pluggy_accounts?.account_id || e.pluggy_accounts?.credit_card_id);

const quickImport = async (e: BankFeedEntry) => {
  try {
    await importEntry(e.id, {});
    entries.value = entries.value.filter((x) => x.id !== e.id);
    refreshCounts(currentWorkspace.value?.id, true);
  } catch (err: unknown) {
    notifyError('Erro ao importar', err instanceof Error ? err.message : 'Tente de novo.');
  }
};

const open = (e: BankFeedEntry) => {
  current.value = e;
};

const openNext = (fromId?: string) => {
  const idx = entries.value.findIndex((e) => e.id === fromId);
  const rest = entries.value.filter((e) => e.id !== fromId);
  current.value = rest.length ? rest[Math.min(Math.max(idx, 0), rest.length - 1)] : null;
};

const onDecided = (entryId: string) => {
  const idx = entries.value.findIndex((e) => e.id === entryId);
  entries.value = entries.value.filter((e) => e.id !== entryId);
  refreshCounts(currentWorkspace.value?.id, true);
  const stay = filter.value === 'pending' || filter.value === 'duplicates';
  current.value = stay && entries.value.length ? entries.value[Math.min(Math.max(idx, 0), entries.value.length - 1)] : null;
};

const categoryName = (id: string | null) => (id ? categoriesList.value.find((c) => c.id === id)?.name ?? null : null);
const destinationName = (e: BankFeedEntry) => {
  const pa = e.pluggy_accounts;
  if (pa?.credit_card_id) return cardsList.value.find((c) => c.id === pa.credit_card_id)?.name ?? 'Cartão';
  if (pa?.account_id) return accountsList.value.find((a) => a.id === pa.account_id)?.name ?? 'Conta';
  return 'Escolher conta';
};
// Tooltip: nome mostrado + texto original do banco, quando diferentes.
const fullDescription = (e: BankFeedEntry) => {
  const title = entryTitle(e);
  return e.description && e.description !== title ? `${title} — ${e.description}` : title;
};
const bankAccountName = (e: BankFeedEntry) => e.pluggy_accounts?.name || e.pluggy_accounts?.pluggy_items?.connector_name || 'Banco';

const formatCurrency = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const formatTime = (v: string) => new Date(v).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dayLabel = (day: string) => {
  const today = new Date().toLocaleDateString('sv-SE');
  const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE');
  const d = new Date(`${day}T12:00:00`);
  const base = d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
  if (day === today) return `Hoje, ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
  if (day === yesterday) return `Ontem, ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
  return base.charAt(0).toUpperCase() + base.slice(1);
};

const BankLogo = defineComponent({
  props: { entry: { type: Object as () => BankFeedEntry, required: true } },
  setup(p) {
    return () => {
      const item = p.entry.pluggy_accounts?.pluggy_items;
      if (item?.connector_image_url) {
        return h('img', { src: item.connector_image_url, alt: '', class: 'size-9 shrink-0 rounded-lg bg-white object-contain p-1' });
      }
      return h('span', { class: 'flex size-9 shrink-0 items-center justify-center rounded-lg bg-gray-200 text-xs font-bold text-gray-700 dark:bg-gray-700 dark:text-gray-200' }, (item?.connector_name ?? 'Bc').slice(0, 2));
    };
  },
});

watch([filter, accountFilter], loadEntries);
watch(currentWorkspace, async () => {
  await loadLists();
  await reload();
});

onMounted(async () => {
  await loadLists();
  await reload();
  await refreshPhoneCount(currentWorkspace.value?.id);
  // Sem banco conectado, a tela útil é a das notificações do celular.
  if (!items.value.length && phonePending.value > 0) source.value = 'phone';
});
</script>
