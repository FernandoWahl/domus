<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="series?.merchant_name || 'Série de transações'" />
    <PageCard bare>
      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="!series"
        title="Série não encontrada"
        description="Ela pode ter sido excluída por completo."
      />

      <div v-else class="space-y-5">
        <!-- Cabeçalho da série -->
        <div class="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900 lg:flex-row lg:items-center">
          <div class="flex min-w-0 flex-1 items-center gap-4">
            <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-500/15 text-brand-500">
              <VIcon name="fa-sync-alt" class="h-5 w-5" />
            </span>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="truncate text-xl font-semibold text-gray-900 dark:text-white">{{ series.merchant_name || 'Sem descrição' }}</h1>
                <span v-if="series.kind === 'fixed' && !series.active" class="rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                  Encerrada {{ series.ended_at ? `em ${formatDateBR(series.ended_at)}` : '' }}
                </span>
              </div>
              <p class="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{{ headerLine }}</p>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-5">
            <div>
              <p class="text-xs text-gray-500 dark:text-gray-400">Lançado</p>
              <p class="text-base font-semibold text-gray-900 dark:text-white">{{ formatBRL(totals.all) }}</p>
            </div>
            <div>
              <p class="text-xs text-gray-500 dark:text-gray-400">Efetivado</p>
              <p class="text-base font-semibold text-emerald-600 dark:text-emerald-400">{{ formatBRL(totals.done) }}</p>
            </div>
            <div>
              <p class="text-xs text-gray-500 dark:text-gray-400">Pendente</p>
              <p class="text-base font-semibold text-gray-900 dark:text-white">{{ formatBRL(totals.pending) }}</p>
            </div>
          </div>
          <Button
            v-if="series.kind === 'fixed' && series.active"
            variant="outline"
            size="sm"
            :on-click="() => (confirmEnd = true)" icon="stop">
            Encerrar recorrência
          </Button>
        </div>

        <!-- Fim de semana / feriado (só série de conta) -->
        <div
          v-if="!series.credit_card_id"
          class="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="min-w-0">
            <p class="text-sm font-medium text-gray-900 dark:text-white">Se cair em fim de semana ou feriado</p>
            <p class="text-xs text-gray-500 dark:text-gray-400">Vale para as ocorrências pendentes e as próximas. Feriados nacionais.</p>
          </div>
          <div v-role="'finance'" role="radiogroup" aria-label="Se cair em fim de semana ou feriado" class="grid grid-cols-3 gap-1.5">
            <button
              v-for="option in BUSINESS_DAY_OPTIONS"
              :key="option.value"
              type="button"
              role="radio"
              :aria-checked="series.business_day_rule === option.value"
              :disabled="savingRule"
              class="h-9 rounded-lg border px-3 text-xs transition-colors disabled:opacity-50 sm:text-sm"
              :class="series.business_day_rule === option.value
                ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-600 dark:text-brand-400'
                : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'"
              @click="changeBusinessDayRule(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>

        <!-- Barra de seleção -->
        <div
          v-if="selectedIds.length"
          class="flex flex-col gap-3 rounded-xl border border-brand-500/35 bg-brand-500/10 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <span class="text-sm font-medium text-gray-900 dark:text-white">
            {{ selectedIds.length }} {{ selectedIds.length === 1 ? 'selecionada' : 'selecionadas' }} · {{ formatBRL(selectedTotal) }}
          </span>
          <div class="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" :on-click="clearSelection" icon="cancel">Limpar</Button>
            <Button v-role="'finance'" variant="outline" size="sm" :disabled="!selectedPending.length || working" :on-click="markSelectedDone" icon="save">
              Marcar como efetivadas
            </Button>
            <button v-role="'finance'"
              type="button"
              class="inline-flex items-center gap-2 h-9 rounded-lg bg-red-600 px-3 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 justify-center"
              :disabled="working"
              @click="confirmDelete = true"
            ><ActionIcon name="delete" size="sm" />
              Excluir selecionadas
            </button>
          </div>
        </div>
        <p v-else class="text-sm text-gray-500 dark:text-gray-400">
          {{ rows.length }} {{ rows.length === 1 ? 'transação vinculada' : 'transações vinculadas' }} · marque para excluir ou efetivar várias de uma vez.
          <span v-if="closedCount">Parcelas com <VIcon name="fa-lock" class="mx-0.5 h-3 w-3" /> estão em fatura fechada ou paga: exclua uma a uma pelo detalhe.</span>
        </p>

        <!-- Tabela -->
        <div class="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <div class="hidden grid-cols-[3rem_5rem_1fr_9rem_9rem_7rem] items-center gap-3 border-b border-gray-200 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:border-gray-800 dark:text-gray-400 md:grid">
            <input
              type="checkbox"
              class="h-4 w-4 accent-brand-500"
              aria-label="Selecionar todas"
              :checked="allSelected"
              :disabled="!selectableRows.length"
              @change="toggleAll"
            />
            <span>{{ series.kind === 'fixed' ? 'Nº' : 'Parcela' }}</span>
            <span>Data</span>
            <span>{{ series.credit_card_id ? 'Fatura' : 'Conta' }}</span>
            <span>Status</span>
            <span class="text-right">Valor</span>
          </div>
          <label
            v-for="row in rows"
            :key="row.id"
            class="grid grid-cols-[2rem_1fr_auto] items-center gap-x-3 gap-y-1 border-b border-gray-100 px-4 py-3 text-sm last:border-b-0 dark:border-gray-800 md:grid-cols-[3rem_5rem_1fr_9rem_9rem_7rem]"
            :class="[
              isClosed(row) ? 'cursor-default' : 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50',
              selected[row.id] ? 'bg-brand-500/5' : '',
            ]"
          >
            <span class="row-span-2 flex items-center md:row-span-1">
              <VIcon v-if="isClosed(row)" name="fa-lock" class="h-3.5 w-3.5 text-amber-500" :title="`Fatura ${row.invoices?.status === 'paid' ? 'paga' : 'fechada'}`" />
              <input
                v-else
                v-model="selected[row.id]"
                type="checkbox"
                class="h-4 w-4 accent-brand-500"
                :aria-label="`Selecionar ${occurrenceLabel(row.installment_number, row.installment_total)}`"
              />
            </span>
            <span class="font-semibold text-brand-600 dark:text-brand-400">{{ occurrenceLabel(row.installment_number, row.installment_total) }}</span>
            <span class="text-gray-700 dark:text-gray-300 md:order-none">{{ formatDateBR(row.due_date || row.date) }}</span>
            <span class="hidden text-gray-600 dark:text-gray-400 md:block">{{ placeLabel(row) }}</span>
            <span class="hidden md:block">
              <span
                class="rounded-full px-2.5 py-0.5 text-xs"
                :class="row.done ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'"
              >
                {{ row.done ? 'Efetivada' : 'Pendente' }}
              </span>
            </span>
            <span class="text-right font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(Math.abs(Number(row.amount))) }}</span>
          </label>
          <p v-if="!rows.length" class="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">Nenhuma transação restante nesta série.</p>
        </div>

        <p v-if="series.kind === 'installment' && series.start_number > 1" class="text-sm text-gray-500 dark:text-gray-400">
          Parcelas 1 a {{ series.start_number - 1 }} foram pagas antes de usar o Domus e não aparecem aqui.
        </p>
      </div>
    </PageCard>

    <ConfirmModal
      :show="confirmDelete"
      title="Excluir transações selecionadas?"
      :message="deleteMessage"
      :confirm-label="`Excluir ${selectedIds.length}`"
      confirming-label="Excluindo..."
      :loading="working"
      variant="danger"
      @confirm="deleteSelected"
      @cancel="confirmDelete = false"
    />
    <ConfirmModal
      :show="confirmEnd"
      title="Encerrar recorrência?"
      message="Os próximos meses deixam de ser lançados. As transações que já existem continuam — exclua as pendentes se não quiser mais elas."
      confirm-label="Encerrar"
      confirming-label="Encerrando..."
      :loading="working"
      @confirm="endSeries"
      @cancel="confirmEnd = false"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Série de transações vinculadas (recurrences): visão geral, seleção múltipla
// para excluir/efetivar e "Encerrar recorrência" na fixa mensal. Parcelas em
// fatura fechada/paga não entram em lote (o banco também pula): só uma a uma.
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import { BUSINESS_DAY_OPTIONS, formatDateBR, occurrenceLabel, periodDescription, type BusinessDayRule, type RecurrencePeriod } from '@/utils/recurrence';

interface Series {
  id: string;
  kind: 'fixed' | 'installment';
  type: 'income' | 'expense' | 'transfer';
  merchant_name: string | null;
  period: RecurrencePeriod;
  interval_days: number | null;
  start_number: number;
  total_count: number | null;
  active: boolean;
  ended_at: string | null;
  credit_card_id: string | null;
  business_day_rule: BusinessDayRule;
  accounts: { name: string } | null;
  destination: { name: string } | null;
  credit_cards: { name: string } | null;
  categories: { name: string } | null;
}

interface Row {
  id: string;
  installment_number: number;
  installment_total: number | null;
  date: string;
  due_date: string | null;
  done: boolean;
  amount: number;
  type: string;
  invoice_id: string | null;
  invoices: { status: string; month: number; year: number } | null;
  accounts: { name: string } | null;
}

const route = useRoute();
const { success, error: showError } = useToast();

const loading = ref(true);
const working = ref(false);
const series = ref<Series | null>(null);
const rows = ref<Row[]>([]);
const selected = ref<Record<string, boolean>>({});
const confirmDelete = ref(false);
const confirmEnd = ref(false);

const TYPE_LABELS: Record<string, string> = { income: 'Receita', expense: 'Despesa', transfer: 'Transferência' };
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const load = async () => {
  const id = String(route.params.id || '');
  if (!id) return;
  loading.value = true;
  selected.value = {};
  try {
    const [{ data: info, error: infoError }, { data: txs, error: txError }] = await Promise.all([
      supabase
        .from('recurrences')
        .select('id, kind, type, merchant_name, period, interval_days, start_number, total_count, active, ended_at, credit_card_id, business_day_rule, accounts!recurrences_account_id_fkey(name), destination:accounts!recurrences_destination_account_id_fkey(name), credit_cards(name), categories:category_resolved(name)')
        .eq('id', id)
        .maybeSingle(),
      supabase
        .from('transactions')
        .select('id, installment_number, installment_total, date, due_date, done, amount, type, invoice_id, invoices(status, month, year), accounts!transactions_account_id_fkey(name)')
        .eq('recurrence_id', id)
        .order('installment_number', { ascending: true }),
    ]);
    if (infoError) throw infoError;
    if (txError) throw txError;
    series.value = (info as unknown as Series) ?? null;
    // Transferência: 1 linha por ocorrência (perna de origem).
    rows.value = ((txs || []) as unknown as Row[]).filter((r) => !(r.type === 'transfer' && Number(r.amount) > 0));
  } catch (err) {
    console.error('Erro ao carregar a série:', err);
    showError('Não foi possível carregar a série.');
  } finally {
    loading.value = false;
  }
};

watch(() => route.params.id, load, { immediate: true });

// Fim de semana/feriado: trocar a regra remarca as ocorrências pendentes
// (set_recurrence_business_day_rule). Cartão não tem essa opção.
const savingRule = ref(false);
const changeBusinessDayRule = async (rule: BusinessDayRule) => {
  const s = series.value;
  if (!s || s.credit_card_id || rule === s.business_day_rule) return;
  savingRule.value = true;
  try {
    const { data, error } = await supabase.rpc('set_recurrence_business_day_rule', { p_recurrence_id: s.id, p_rule: rule });
    if (error) throw error;
    const moved = Number(data) || 0;
    success(moved ? `Regra salva · ${moved} ${moved === 1 ? 'data pendente ajustada' : 'datas pendentes ajustadas'}.` : 'Regra salva.');
    await load();
  } catch (err) {
    console.error('Erro ao salvar a regra de dia útil:', err);
    showError('Não foi possível salvar a regra de dia útil.');
  } finally {
    savingRule.value = false;
  }
};

const isClosed = (row: Row) => !!row.invoices && row.invoices.status !== 'open';

const placeLabel = (row: Row) => {
  if (row.invoices) return `${MONTHS[row.invoices.month - 1]}/${row.invoices.year}`;
  return row.accounts?.name ?? '—';
};

const headerLine = computed(() => {
  const s = series.value;
  if (!s) return '';
  const kind = s.kind === 'fixed'
    ? 'Fixa mensal'
    : `Parcelada · ${periodDescription(s.period, s.interval_days ?? 1)} · parcelas ${s.start_number} a ${s.total_count} de ${s.total_count}`;
  const place = s.type === 'transfer'
    ? `${s.accounts?.name ?? '?'} → ${s.destination?.name ?? '?'}`
    : (s.credit_cards?.name ?? s.accounts?.name ?? '');
  return [TYPE_LABELS[s.type], kind, place, s.categories?.name].filter(Boolean).join(' · ');
});

const sum = (list: Row[]) => list.reduce((total, r) => total + Math.abs(Number(r.amount)), 0);
const totals = computed(() => ({
  all: sum(rows.value),
  done: sum(rows.value.filter((r) => r.done)),
  pending: sum(rows.value.filter((r) => !r.done)),
}));

const selectableRows = computed(() => rows.value.filter((r) => !isClosed(r)));
const closedCount = computed(() => rows.value.length - selectableRows.value.length);
const selectedIds = computed(() => selectableRows.value.filter((r) => selected.value[r.id]).map((r) => r.id));
const selectedRows = computed(() => rows.value.filter((r) => selectedIds.value.includes(r.id)));
const selectedPending = computed(() => selectedRows.value.filter((r) => !r.done));
const selectedTotal = computed(() => sum(selectedRows.value));
const allSelected = computed(() => selectableRows.value.length > 0 && selectedIds.value.length === selectableRows.value.length);

const toggleAll = () => {
  const next = !allSelected.value;
  const map: Record<string, boolean> = {};
  if (next) selectableRows.value.forEach((r) => { map[r.id] = true; });
  selected.value = map;
};
const clearSelection = () => { selected.value = {}; };

const deleteMessage = computed(() => {
  const doneCount = selectedRows.value.filter((r) => r.done).length;
  const base = `${selectedIds.value.length} ${selectedIds.value.length === 1 ? 'transação será excluída' : 'transações serão excluídas'} (${formatBRL(selectedTotal.value)}). Não dá para desfazer.`;
  return doneCount
    ? `${base} ${doneCount} já ${doneCount === 1 ? 'está efetivada' : 'estão efetivadas'}: saldos e relatórios desses meses mudam.`
    : base;
});

const deleteSelected = async () => {
  working.value = true;
  try {
    const { data, error } = await supabase.rpc('delete_transactions_bulk', { p_ids: selectedIds.value });
    if (error) throw error;
    const deleted = Number(data?.deleted ?? 0);
    const skipped = Number(data?.skipped_closed ?? 0);
    success(`${deleted} ${deleted === 1 ? 'transação excluída' : 'transações excluídas'}${skipped ? ` · ${skipped} em fatura fechada mantida(s)` : ''}.`);
    confirmDelete.value = false;
    await load();
  } catch (err) {
    console.error('Erro ao excluir selecionadas:', err);
    showError('Erro ao excluir: ' + (err instanceof Error ? err.message : String(err)));
  } finally {
    working.value = false;
  }
};

// Efetiva na data de vencimento (mesma regra do cron effectuate_due_transactions).
const markSelectedDone = async () => {
  working.value = true;
  try {
    for (const row of selectedPending.value) {
      const { error } = await supabase
        .from('transactions')
        .update({ done: true, date: row.due_date || row.date.slice(0, 10) })
        .eq('id', row.id);
      if (error) throw error;
    }
    success(`${selectedPending.value.length} marcada(s) como efetivada(s).`);
    await load();
  } catch (err) {
    console.error('Erro ao efetivar selecionadas:', err);
    showError('Erro ao efetivar: ' + (err instanceof Error ? err.message : String(err)));
  } finally {
    working.value = false;
  }
};

const endSeries = async () => {
  if (!series.value) return;
  working.value = true;
  try {
    const { error } = await supabase.rpc('end_recurrence', { p_recurrence_id: series.value.id });
    if (error) throw error;
    success('Recorrência encerrada. Os próximos meses não serão mais lançados.');
    confirmEnd.value = false;
    await load();
  } catch (err) {
    console.error('Erro ao encerrar recorrência:', err);
    showError('Erro ao encerrar: ' + (err instanceof Error ? err.message : String(err)));
  } finally {
    working.value = false;
  }
};
</script>
