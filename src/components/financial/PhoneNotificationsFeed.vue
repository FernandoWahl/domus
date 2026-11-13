<template>
  <PageCard bare>
    <div class="mb-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div class="no-scrollbar min-w-0 max-w-full overflow-x-auto">
        <FilterPillSelector v-model="filter" sheet-title="Mostrar" :options="filterOptions" />
      </div>
      <button
        v-if="filter === 'pending' && entries.length > 0"
        v-role="'finance'"
        type="button"
        class="h-9 shrink-0 self-start rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/5 sm:self-auto"
        :disabled="busyId !== null"
        @click="askIgnoreAll"
      >
        Ignorar todas ({{ entries.length }})
      </button>
    </div>

    <LoadingSpinner v-if="loading" />

    <EmptyState
      v-else-if="!entries.length"
      icon="fa-check-circle"
      :title="emptyTitle"
      :description="filter === 'pending' ? 'Ative \'Ler notificações do celular\' no menu do app Android. Compras e Pix que aparecerem nas notificações chegam aqui pra você decidir.' : undefined"
    />

    <div v-else class="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800">
      <template v-for="group in groups" :key="group.day">
        <div class="flex items-center gap-3 bg-gray-50 px-4 py-2 text-xs font-semibold text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
          <span class="flex-1">{{ group.label }}</span>
          <span>{{ group.entries.length }}</span>
        </div>
        <div
          v-for="n in group.entries"
          :key="n.id"
          class="flex min-w-0 flex-col gap-2 overflow-hidden border-t border-gray-100 px-4 py-3 dark:border-gray-800 xl:flex-row xl:items-center xl:gap-3"
        >
          <div class="flex min-w-0 flex-1 items-center gap-3">
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold text-gray-800 dark:text-white/90" :title="n.raw_text ?? ''">{{ notificationTitle(n) }}</p>
              <p class="truncate text-xs text-gray-500 dark:text-gray-400">
                {{ n.app_label || n.package_name }} · {{ kindLabel(n) }} · chegou às {{ formatTime(n.posted_at) }}
              </p>
              <p v-if="n.raw_text" class="mt-0.5 line-clamp-2 text-xs text-gray-400 dark:text-gray-500">{{ n.raw_text }}</p>
            </div>
            <span :class="['shrink-0 whitespace-nowrap text-sm font-semibold', n.direction === 'in' ? 'text-green-600 dark:text-green-400' : 'text-red-500']">
              {{ n.direction === 'in' ? '+' : '−' }} {{ formatCurrency(n.amount) }}
            </span>
          </div>

          <div class="flex min-w-0 flex-wrap items-center gap-1.5 xl:w-[44%] xl:shrink-0 xl:justify-end">
            <span v-if="suggestionName(n)" class="max-w-[12rem] truncate rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-200" :title="suggestionName(n) ?? ''">
              Sugestão: {{ suggestionName(n) }}
            </span>
            <template v-if="n.status === 'pending'">
              <button v-role="'finance'" type="button" class="h-9 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-gray-950 hover:bg-brand-600" @click="launch(n, 'account')">Lançar na conta</button>
              <button v-role="'finance'" type="button" class="h-9 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/5" @click="launch(n, 'card')">No cartão</button>
              <button v-role="'finance'" type="button" class="h-9 rounded-lg px-3 text-sm font-medium text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5" :disabled="busyId === n.id" @click="askIgnore(n, 'notification')">Ignorar</button>
              <button v-role="'finance'" type="button" class="h-9 rounded-lg px-2 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200" :disabled="busyId === n.id" :title="`Nunca mais capturar notificações de ${n.app_label || n.package_name}`" @click="askIgnore(n, 'app')">Ignorar app</button>
            </template>
            <button v-else-if="n.status === 'ignored'" v-role="'finance'" type="button" class="h-9 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 dark:border-gray-600 dark:text-gray-200" :disabled="busyId === n.id" @click="restore(n)">Voltar para a fila</button>
            <span v-else class="rounded-full bg-green-500/10 px-2 py-0.5 text-xs font-semibold text-green-600 dark:text-green-300">Lançado</span>
          </div>
        </div>
      </template>
    </div>

    <p class="mt-4 text-xs text-gray-500 dark:text-gray-400">
      Vem das notificações do celular com valor em R$. Nada é lançado sozinho: ao lançar, o formulário abre com o valor e a data em que a notificação chegou.
    </p>
  </PageCard>

  <Teleport to="body">
    <TransactionModal
      :is-open="launching?.target === 'account'"
      :initial-type="launchPrefill?.type ?? 'expense'"
      :initial-amount="launchPrefill?.amount"
      :initial-description="launchPrefill?.description"
      :initial-date="launchPrefill?.date"
      :initial-created-at="launchPrefill?.createdAt"
      :suggested-account-id="launching?.n.suggested_account_id ?? undefined"
      :allowed-methods="['account']"
      @close="closeLaunch"
      @save="onSaved"
    />
    <CardTransactionModal
      :is-open="launching?.target === 'card'"
      :initial-type="launchPrefill?.type ?? 'expense'"
      :initial-amount="launchPrefill?.amount"
      :initial-description="launchPrefill?.description"
      :initial-date="launchPrefill?.date"
      :initial-created-at="launchPrefill?.createdAt"
      :suggested-credit-card-id="launching?.n.suggested_credit_card_id ?? undefined"
      @close="closeLaunch"
      @save="onSaved"
    />
    <ConfirmModal
      :show="pendingIgnore !== null"
      :title="ignoreConfirmTitle"
      :message="ignoreConfirmMessage"
      :confirm-label="ignoreConfirmButtonLabel"
      confirming-label="Ignorando..."
      :variant="pendingIgnore?.scope === 'app' ? 'danger' : 'default'"
      :loading="pendingIgnore !== null && (pendingIgnore.scope === 'all' ? busyId === 'all' : busyId === pendingIgnore.n.id)"
      @cancel="cancelIgnore"
      @confirm="confirmIgnore"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import FilterPillSelector from '@/components/ui/FilterPillSelector.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useNotification } from '@/composables/useNotification';
import { useAuth } from '@/composables/useAuth';
import {
  blockNotificationApp, fetchBankNotifications, ignoreAllBankNotifications, ignoreBankNotification, markBankNotificationImported, restoreBankNotification,
} from '@/composables/useBankNotifications';
import { KIND_LABEL, localDay, notificationTitle, prefillFor, type BankNotification, type BankNotificationStatus } from '@/lib/bankNotifications';

const emit = defineEmits<{ changed: [] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: notifyError } = useNotification();
const { user } = useAuth();

const filter = ref<BankNotificationStatus>('pending');
const entries = ref<BankNotification[]>([]);
const loading = ref(true);
const busyId = ref<string | null>(null);
const accountNames = ref(new Map<string, string>());
const cardNames = ref(new Map<string, string>());

const launching = ref<{ n: BankNotification; target: 'account' | 'card' } | null>(null);
const launchPrefill = computed(() => (launching.value ? prefillFor(launching.value.n) : null));

const filterOptions = [
  { value: 'pending', label: 'A conferir' },
  { value: 'imported', label: 'Lançadas' },
  { value: 'ignored', label: 'Ignoradas' },
];
const emptyTitle = computed(() => ({
  pending: 'Nenhuma notificação pendente',
  imported: 'Nada lançado ainda',
  ignored: 'Nada ignorado',
}[filter.value]));

const formatCurrency = (v: number | string) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const formatTime = (v: string) => new Date(v).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const kindLabel = (n: BankNotification) => (n.kind ? KIND_LABEL[n.kind] : KIND_LABEL.other);
const suggestionName = (n: BankNotification) =>
  (n.suggested_credit_card_id && cardNames.value.get(n.suggested_credit_card_id))
  || (n.suggested_account_id && accountNames.value.get(n.suggested_account_id))
  || null;

const dayLabel = (day: string) => {
  const today = localDay(new Date().toISOString());
  const yesterday = localDay(new Date(Date.now() - 86_400_000).toISOString());
  if (day === today) return 'Hoje';
  if (day === yesterday) return 'Ontem';
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
};

const groups = computed(() => {
  const map = new Map<string, BankNotification[]>();
  for (const n of entries.value) {
    const day = localDay(n.posted_at);
    if (!map.has(day)) map.set(day, []);
    map.get(day)!.push(n);
  }
  return [...map.entries()].map(([day, list]) => ({ day, label: dayLabel(day), entries: list }));
});

const loadNames = async (workspaceId: string) => {
  const [accounts, cards] = await Promise.all([
    supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId),
    supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId),
  ]);
  accountNames.value = new Map((accounts.data ?? []).map((a: { id: string; name: string }) => [a.id, a.name]));
  cardNames.value = new Map((cards.data ?? []).map((c: { id: string; name: string }) => [c.id, c.name]));
};

const load = async () => {
  const workspaceId = currentWorkspace.value?.id;
  if (!workspaceId) return;
  loading.value = true;
  try {
    await loadNames(workspaceId);
    entries.value = await fetchBankNotifications(workspaceId, filter.value);
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar as notificações.');
  } finally {
    loading.value = false;
  }
};

const launch = (n: BankNotification, target: 'account' | 'card') => {
  launching.value = { n, target };
};
const closeLaunch = () => {
  launching.value = null;
};

// Salvar o lançamento fecha a pendência; fechar sem salvar mantém na fila.
const onSaved = async (transactionId: string | null) => {
  const n = launching.value?.n;
  launching.value = null;
  if (!n) return;
  try {
    await markBankNotificationImported(n.id, transactionId ?? null);
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'O lançamento foi criado, mas não consegui marcar a notificação como lançada.');
  }
  await load();
  emit('changed');
};

const run = async (n: BankNotification, action: () => Promise<void>, okMessage: string) => {
  busyId.value = n.id;
  try {
    await action();
    success('Pronto', okMessage);
    await load();
    emit('changed');
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível concluir.');
  } finally {
    busyId.value = null;
  }
};

const ignore = (n: BankNotification) => run(n, () => ignoreBankNotification(n.id), 'Notificação ignorada.');
const restore = (n: BankNotification) => run(n, () => restoreBankNotification(n.id), 'Voltou para a fila.');
const ignoreApp = (n: BankNotification) => {
  const userId = user.value?.id;
  const workspaceId = currentWorkspace.value?.id;
  if (!userId || !workspaceId) return;
  return run(n, () => blockNotificationApp(userId, n.package_name, n.app_label, workspaceId), `${n.app_label || n.package_name} não será mais capturado.`);
};

// Os botões de "Ignorar" pedem confirmação pra um toque sem querer não tirar
// a notificação (ou o app inteiro, ou todas as pendentes) da fila.
type IgnoreScope = 'notification' | 'app';
type PendingIgnore =
  | { scope: IgnoreScope; n: BankNotification }
  | { scope: 'all' };
const pendingIgnore = ref<PendingIgnore | null>(null);

const ignoreAll = async () => {
  const workspaceId = currentWorkspace.value?.id;
  if (!workspaceId) return;
  busyId.value = 'all';
  try {
    await ignoreAllBankNotifications(workspaceId);
    success('Pronto', 'Todas as notificações pendentes foram ignoradas.');
    await load();
    emit('changed');
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível ignorar as notificações.');
  } finally {
    busyId.value = null;
  }
};

const ignoreConfirmTitle = computed(() => {
  const pending = pendingIgnore.value;
  if (!pending) return '';
  if (pending.scope === 'all') return 'Ignorar todas as notificações';
  return pending.scope === 'app' ? 'Ignorar app' : 'Ignorar notificação';
});

const ignoreConfirmButtonLabel = computed(() => {
  const pending = pendingIgnore.value;
  if (!pending) return 'Ignorar';
  if (pending.scope === 'all') return 'Ignorar todas';
  return pending.scope === 'app' ? 'Ignorar app' : 'Ignorar';
});

const ignoreConfirmMessage = computed(() => {
  const pending = pendingIgnore.value;
  if (!pending) return '';
  if (pending.scope === 'all') {
    const count = entries.value.length;
    return `Tirar ${count === 1 ? 'a notificação pendente' : `todas as ${count} notificações pendentes`} da fila? Elas ficam em Ignoradas e podem voltar para a fila.`;
  }
  const app = pending.n.app_label || pending.n.package_name;
  return pending.scope === 'app'
    ? `Nunca mais capturar notificações de ${app}? As pendentes dele saem da fila, e ainda não há tela pra desfazer isso.`
    : `Tirar "${notificationTitle(pending.n)}" da fila? Ela fica em Ignoradas e pode voltar para a fila.`;
});

const askIgnore = (n: BankNotification, scope: IgnoreScope) => {
  pendingIgnore.value = { n, scope };
};
const askIgnoreAll = () => {
  pendingIgnore.value = { scope: 'all' };
};
const cancelIgnore = () => {
  if (!pendingIgnore.value) return;
  if (pendingIgnore.value.scope === 'all' && busyId.value === 'all') return;
  if (pendingIgnore.value.scope !== 'all' && busyId.value === pendingIgnore.value.n.id) return;
  pendingIgnore.value = null;
};
const confirmIgnore = async () => {
  const pending = pendingIgnore.value;
  if (!pending) return;
  if (pending.scope === 'all') {
    if (busyId.value === 'all') return;
    await ignoreAll();
    pendingIgnore.value = null;
    return;
  }
  if (busyId.value === pending.n.id) return;
  await (pending.scope === 'app' ? ignoreApp(pending.n) : ignore(pending.n));
  pendingIgnore.value = null;
};

watch([currentWorkspace, filter], load);
onMounted(load);
</script>
