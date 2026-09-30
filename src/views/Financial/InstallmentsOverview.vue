<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Parcelas" />
    <PageCard bare>
      <div class="space-y-5">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">Parcelas em faturas ainda não pagas, e quando cada compra termina.</p>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="chip in cardChips"
              :key="chip.id"
              type="button"
              class="h-9 rounded-full border px-3.5 text-sm transition-colors"
              :class="cardFilter === chip.id
                ? 'border-brand-500 bg-brand-500 font-semibold text-gray-900'
                : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'"
              @click="cardFilter = chip.id"
            >
              {{ chip.name }}
            </button>
            <button
              v-if="hasReimbursable"
              type="button"
              role="switch"
              :aria-checked="hideReimbursable"
              class="h-9 rounded-full border px-3.5 text-sm transition-colors"
              :class="hideReimbursable
                ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-600 dark:text-brand-400'
                : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'"
              @click="hideReimbursable = !hideReimbursable"
            >
              Sem reembolsáveis
            </button>
          </div>
        </div>

        <LoadingSpinner v-if="loading" />

        <EmptyState
          v-else-if="!invoiceBars.length"
          title="Nenhuma parcela em aberto"
          description="Compras parceladas no cartão aparecem aqui até a última parcela."
        />

        <template v-else>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Fatura de {{ invoiceBars[0].label }}</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(invoiceBars[0].value) }}</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">em parcelas</p>
            </div>
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Em {{ laterBar.label }}</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{{ formatBRL(laterBar.value) }}</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                <template v-if="invoiceBars[0].value - laterBar.value > 0.005">libera {{ formatBRL(invoiceBars[0].value - laterBar.value) }} por mês</template>
                <template v-else>sem mudança até lá</template>
              </p>
            </div>
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Ainda a pagar</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(totalRemaining) }}</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">em {{ invoiceBars.length }} {{ invoiceBars.length === 1 ? 'fatura' : 'faturas' }}, até {{ invoiceBars[invoiceBars.length - 1].label }}</p>
            </div>
          </div>

          <section aria-label="Parcelas por fatura" class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <h2 class="mb-3 text-sm font-semibold text-gray-900 dark:text-white">Parcelas por fatura</h2>
            <div class="flex h-48 items-end gap-1.5 overflow-x-auto pb-1 sm:gap-2">
              <div
                v-for="bar in invoiceBars"
                :key="bar.key"
                class="flex min-w-[2.25rem] flex-1 flex-col items-center gap-1"
                :title="`${bar.label}: ${formatBRL(bar.value)}`"
              >
                <span class="text-[10px] tabular-nums text-gray-500 dark:text-gray-400">{{ shortMoney(bar.value) }}</span>
                <div class="w-full rounded-t-md bg-brand-500" :style="{ height: `${Math.max(3, (bar.value / maxBar) * 140)}px`, opacity: 0.45 + 0.55 * (bar.value / maxBar) }"></div>
                <span class="text-[11px] text-gray-500 dark:text-gray-400">{{ bar.short }}</span>
              </div>
            </div>
          </section>

          <section aria-label="Compras parceladas" class="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <div class="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)] gap-3 border-b border-gray-200 px-4 py-2.5 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400 sm:grid">
              <span>Compra</span><span>Próxima parcela</span><span class="text-right">Valor</span><span>Última</span><span class="text-right">Libera</span>
            </div>
            <router-link
              v-for="s in seriesRows"
              :key="s.key"
              :to="s.recurrenceId ? `/transactions/series/${s.recurrenceId}` : '/credit-cards'"
              class="grid grid-cols-2 gap-x-3 gap-y-1 border-b border-gray-100 px-4 py-3 text-sm last:border-b-0 hover:bg-gray-50 dark:border-gray-800/60 dark:hover:bg-white/[0.03] sm:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)] sm:gap-3"
            >
              <span class="col-span-2 min-w-0 sm:col-span-1">
                <span class="block truncate font-medium text-gray-900 dark:text-white">
                  {{ s.name }}
                  <span v-if="s.reimbursable" class="ml-1.5 rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">reembolsável</span>
                </span>
                <span class="block truncate text-xs text-gray-500 dark:text-gray-400">{{ s.subtitle }}</span>
              </span>
              <span class="text-gray-600 dark:text-gray-300">{{ s.nextNumber }} de {{ s.total }}</span>
              <span class="text-right tabular-nums text-gray-900 dark:text-white">{{ formatBRL(s.parcel) }}</span>
              <span class="text-gray-600 dark:text-gray-300">{{ s.lastLabel }}</span>
              <span class="text-right text-emerald-600 dark:text-emerald-400">
                <template v-if="s.reimbursable">devolvido</template>
                <template v-else>+{{ formatBRL(s.parcel) }} em {{ s.freeLabel }}</template>
              </span>
            </router-link>
          </section>
        </template>
      </div>
    </PageCard>
  </AdminLayout>
</template>

<script setup lang="ts">
// Parcelas do cartão em faturas ainda não pagas: quanto cada fatura já tem
// comprometido e quando cada compra parcelada termina (libera o valor no mês
// seguinte à última parcela). Só leitura; a série abre em /transactions/series.
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';

interface ParcelRow {
  id: string;
  amount: number;
  installment_number: number;
  installment_total: number;
  merchant_name: string | null;
  notes: string | null;
  recurrence_id: string | null;
  credit_card_id: string;
  invoices: { month: number; year: number; status: string };
  credit_cards: { name: string } | null;
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const periodKey = (year: number, month: number) => year * 12 + (month - 1);
const shortLabel = (key: number) => MONTHS[key % 12];
const longLabel = (key: number) => `${MONTHS[key % 12]}/${String(Math.floor(key / 12)).slice(2)}`;

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { error: showError } = useToast();

const loading = ref(true);
const parcels = ref<ParcelRow[]>([]);
const reimbursableIds = ref<Set<string>>(new Set());
const cardFilter = ref<string>('all');
const hideReimbursable = ref(false);

const load = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('transactions')
      .select('id, amount, installment_number, installment_total, merchant_name, notes, recurrence_id, credit_card_id, invoices!inner(month, year, status), credit_cards(name)')
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('type', 'expense')
      .not('credit_card_id', 'is', null)
      .gt('installment_total', 1)
      .neq('invoices.status', 'paid');
    if (error) throw error;
    parcels.value = (data ?? []) as unknown as ParcelRow[];

    // Séries marcadas como "a receber" (reembolsáveis). Sem a tabela ainda
    // (migration não aplicada), a tela funciona sem a marcação.
    const { data: rec, error: recError } = await supabase
      .from('receivables')
      .select('recurrence_id')
      .eq('workspace_id', currentWorkspace.value.id)
      .not('recurrence_id', 'is', null);
    if (recError) console.warn('A receber indisponível:', recError.message);
    reimbursableIds.value = new Set((rec ?? []).map((r) => r.recurrence_id as string));
  } catch (err) {
    console.error('Erro ao carregar parcelas:', err);
    showError('Não foi possível carregar as parcelas.');
  } finally {
    loading.value = false;
  }
};
watch(currentWorkspace, load, { immediate: true });

const cardChips = computed(() => {
  const cards = new Map<string, string>();
  parcels.value.forEach((p) => cards.set(p.credit_card_id, p.credit_cards?.name ?? 'Cartão'));
  return [{ id: 'all', name: 'Todos os cartões' }, ...[...cards].map(([id, name]) => ({ id, name }))];
});

const hasReimbursable = computed(() => parcels.value.some((p) => p.recurrence_id && reimbursableIds.value.has(p.recurrence_id)));

const visible = computed(() => parcels.value.filter((p) =>
  (cardFilter.value === 'all' || p.credit_card_id === cardFilter.value)
  && !(hideReimbursable.value && p.recurrence_id && reimbursableIds.value.has(p.recurrence_id))));

const invoiceBars = computed(() => {
  const totals = new Map<number, number>();
  visible.value.forEach((p) => {
    const key = periodKey(p.invoices.year, p.invoices.month);
    totals.set(key, (totals.get(key) ?? 0) + Number(p.amount));
  });
  return [...totals.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([key, value]) => ({ key, value: Math.round(value * 100) / 100, short: shortLabel(key), label: longLabel(key) }));
});

const maxBar = computed(() => Math.max(1, ...invoiceBars.value.map((b) => b.value)));
const totalRemaining = computed(() => invoiceBars.value.reduce((sum, b) => sum + b.value, 0));
// "Em 6 meses": a sétima fatura (ou a última, se houver menos).
const laterBar = computed(() => invoiceBars.value[Math.min(6, invoiceBars.value.length - 1)]);

// Observação do usuário na parcela (sem os trechos automáticos da importação).
const userNote = (notes: string | null) => (notes ?? '')
  .split(' · ')
  .map((part) => part.trim())
  .filter((part) => part && !/^(Importado|final \d|compra em|parcela \d)/i.test(part))
  .join(' · ');

const seriesRows = computed(() => {
  const groups = new Map<string, ParcelRow[]>();
  visible.value.forEach((p) => {
    const key = p.recurrence_id ?? `${p.credit_card_id}|${p.merchant_name}|${p.installment_total}`;
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  });
  return [...groups.entries()]
    .map(([key, list]) => {
      const sorted = [...list].sort((a, b) => a.installment_number - b.installment_number);
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const lastKey = periodKey(last.invoices.year, last.invoices.month);
      const note = userNote(last.notes);
      return {
        key,
        recurrenceId: first.recurrence_id,
        name: note || first.merchant_name || 'Compra parcelada',
        subtitle: [note ? first.merchant_name : null, first.credit_cards?.name].filter(Boolean).join(' · '),
        nextNumber: first.installment_number,
        total: first.installment_total,
        parcel: Number(last.amount),
        lastKey,
        lastLabel: longLabel(lastKey),
        freeLabel: longLabel(lastKey + 1),
        reimbursable: !!first.recurrence_id && reimbursableIds.value.has(first.recurrence_id),
      };
    })
    .sort((a, b) => a.lastKey - b.lastKey || b.parcel - a.parcel);
});

const shortMoney = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(value)));
</script>
