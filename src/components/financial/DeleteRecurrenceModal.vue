<template>
  <BaseModal
    :show="show"
    size="md"
    :title="step === 'confirm' ? 'Excluir a série inteira?' : 'Excluir transação recorrente'"
    :full-screen-on-mobile="false"
    :footer-close="false"
    z-index-class="z-[100020]"
    @close="close"
  >
    <div v-if="loading" class="flex justify-center py-8 text-gray-400">
      <VIcon name="fa-spinner" class="h-5 w-5 animate-spin" />
    </div>

    <!-- Passo 1: escopo -->
    <div v-else-if="step === 'choose'" class="space-y-3">
      <p class="text-sm text-gray-500 dark:text-gray-400">{{ subtitle }}</p>
      <div role="radiogroup" aria-label="O que excluir" class="space-y-2">
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          role="radio"
          :aria-checked="scope === option.value"
          class="flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors"
          :class="optionClass(option)"
          @click="scope = option.value"
        >
          <span
            class="mt-0.5 h-4 w-4 shrink-0 rounded-full border-2"
            :class="scope === option.value ? (option.danger ? 'border-[5px] border-red-500' : 'border-[5px] border-brand-500') : 'border-gray-400 dark:border-gray-500'"
          ></span>
          <span class="min-w-0">
            <span class="block text-sm font-semibold" :class="option.danger ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'">{{ option.title }}</span>
            <span class="mt-0.5 block text-sm leading-snug text-gray-500 dark:text-gray-400">{{ option.description }}</span>
          </span>
        </button>
      </div>
      <p v-if="currentIsClosed && scope === 'one'" class="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
        Esta parcela está em uma fatura {{ currentStatusLabel }}. O total da fatura vai mudar.
      </p>
    </div>

    <!-- Passo 2: definitivamente -->
    <div v-else class="space-y-4">
      <div class="flex items-start gap-3">
        <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-500">
          <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3z" /><path d="M12 10v4M12 17h.01" /></svg>
        </span>
        <p class="text-sm leading-relaxed text-gray-700 dark:text-gray-300">
          Vai apagar <strong class="text-gray-900 dark:text-white">{{ counts.allDeletable }} {{ counts.allDeletable === 1 ? 'transação' : 'transações' }} ({{ formatCurrency(counts.allDeletableAmount) }})</strong>
          da série "{{ seriesName }}", inclusive de meses que já passaram.
          <strong class="text-red-600 dark:text-red-400">Não dá para desfazer.</strong>
        </p>
      </div>

      <div class="space-y-2.5 rounded-xl border border-red-500/30 bg-red-500/[0.07] p-4 text-sm leading-snug text-gray-700 dark:text-gray-200">
        <p class="text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">O que muda no passado</p>
        <p v-if="counts.allDone > 0">• <strong>{{ counts.allDone }} {{ counts.allDone === 1 ? 'transação já efetivada some' : 'transações já efetivadas somem' }}</strong>: os saldos das contas mudam desde {{ formatDateBR(counts.firstDoneDate) }}.</p>
        <p>• Meses já fechados mudam: <strong>relatórios, orçamentos e metas</strong> deixam de contar esses valores.</p>
        <p v-if="isCardSeries">• Faturas abertas são recalculadas.</p>
        <p>• Comprovantes anexados a essas transações também são apagados.</p>
      </div>

      <p v-if="counts.allSkipped > 0" class="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
        <VIcon name="fa-lock" class="mr-1 h-3 w-3" />
        {{ counts.allSkipped }} {{ counts.allSkipped === 1 ? 'parcela está em fatura fechada ou paga e fica' : 'parcelas estão em faturas fechadas ou pagas e ficam' }}.
        Para tirar, exclua uma a uma.
      </p>

      <p class="text-sm text-gray-500 dark:text-gray-400">
        Só quer parar daqui para frente?
        <button type="button" class="inline-flex items-center gap-1.5 font-medium text-brand-600 hover:underline dark:text-brand-400" @click="backToForward"><ActionIcon name="delete" size="sm" />Excluir esta e as próximas</button>
        — o passado fica como está.
      </p>

      <label class="flex cursor-pointer items-start gap-2.5 text-sm text-gray-800 dark:text-gray-200">
        <input v-model="acknowledged" type="checkbox" class="mt-0.5 h-4 w-4 accent-red-600" />
        Entendo que meses anteriores, saldos e faturas vão mudar.
      </label>
    </div>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="step === 'confirm' ? () => (step = 'choose') : close">
          {{ step === 'confirm' ? 'Voltar' : 'Cancelar' }}
        </Button>
        <button
          type="button"
          class="flex h-9 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:bg-gray-400 dark:disabled:bg-gray-700 dark:disabled:text-gray-400"
          :class="'bg-red-600 hover:bg-red-700'"
          :disabled="loading || deleting || !canConfirm"
          @click="onConfirm"
        >
          <span v-if="deleting" class="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"></span>
          {{ confirmLabel }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Exclusão de transação que faz parte de uma recorrência: só esta, esta e as
// próximas, ou a série inteira (com aviso do impacto no passado). Exclusões em
// lote nunca apagam parcela de fatura fechada/paga — o banco pula e devolve
// quantas ficaram (delete_recurrence_transactions).
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { formatDateBR, occurrenceLabel } from '@/utils/recurrence';

type Scope = 'one' | 'forward' | 'all';

interface SeriesTransaction {
  id: string;
  recurrence_id: string;
  installment_number: number | null;
  installment_total: number | null;
  merchant_name?: string | null;
  date: string;
  amount: number;
}

interface SeriesRow {
  id: string;
  installment_number: number;
  done: boolean;
  date: string;
  amount: number;
  type: string;
  invoice_id: string | null;
  invoices: { status: string } | null;
}

const props = defineProps<{ show: boolean; transaction: SeriesTransaction | null }>();
const emit = defineEmits<{ close: []; deleted: [] }>();

const { success, error: showError } = useToast();

const step = ref<'choose' | 'confirm'>('choose');
const scope = ref<Scope>('one');
const acknowledged = ref(false);
const loading = ref(false);
const deleting = ref(false);
const rows = ref<SeriesRow[]>([]);
const kind = ref<'fixed' | 'installment'>('installment');

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

const isClosed = (row: SeriesRow) => !!row.invoices && row.invoices.status !== 'open';

const load = async () => {
  const tx = props.transaction;
  if (!tx?.recurrence_id) return;
  loading.value = true;
  try {
    const [{ data: series }, { data: recurrence }] = await Promise.all([
      supabase
        .from('transactions')
        .select('id, installment_number, done, date, amount, type, invoice_id, invoices(status)')
        .eq('recurrence_id', tx.recurrence_id)
        .order('installment_number', { ascending: true }),
      supabase.from('recurrences').select('kind').eq('id', tx.recurrence_id).maybeSingle(),
    ]);
    // Transferência: 1 linha por ocorrência (perna de origem).
    rows.value = ((series || []) as unknown as SeriesRow[]).filter((r) => !(r.type === 'transfer' && r.amount > 0));
    kind.value = (recurrence?.kind as 'fixed' | 'installment') || 'installment';
  } catch (err) {
    console.error('Erro ao carregar a série:', err);
  } finally {
    loading.value = false;
  }
};

watch(() => [props.show, props.transaction?.id], () => {
  if (!props.show) return;
  step.value = 'choose';
  scope.value = 'one';
  acknowledged.value = false;
  rows.value = [];
  void load();
}, { immediate: true });

const currentNumber = computed(() => props.transaction?.installment_number ?? 0);
const currentRow = computed(() => rows.value.find((r) => r.id === props.transaction?.id));
const currentIsClosed = computed(() => !!currentRow.value && isClosed(currentRow.value));
const currentStatusLabel = computed(() => (currentRow.value?.invoices?.status === 'paid' ? 'paga' : 'fechada'));
const isCardSeries = computed(() => rows.value.some((r) => r.invoice_id));
const seriesName = computed(() => props.transaction?.merchant_name || 'sem descrição');

const counts = computed(() => {
  const forward = rows.value.filter((r) => r.installment_number >= currentNumber.value);
  const forwardDeletable = forward.filter((r) => !isClosed(r));
  const allDeletable = rows.value.filter((r) => !isClosed(r));
  const done = allDeletable.filter((r) => r.done).sort((a, b) => a.date.localeCompare(b.date));
  return {
    forwardDeletable: forwardDeletable.length,
    forwardSkipped: forward.length - forwardDeletable.length,
    allDeletable: allDeletable.length,
    allDeletableAmount: allDeletable.reduce((sum, r) => sum + Math.abs(Number(r.amount)), 0),
    allSkipped: rows.value.length - allDeletable.length,
    allDone: done.length,
    firstDoneDate: done[0]?.date ?? null,
  };
});

const subtitle = computed(() => {
  const tx = props.transaction;
  if (!tx) return '';
  const label = occurrenceLabel(tx.installment_number, tx.installment_total);
  return `${seriesName.value}${label ? ` · ${kind.value === 'fixed' ? label : `parcela ${label}`}` : ''} · ${formatDateBR(tx.date)} · ${formatCurrency(Math.abs(tx.amount))}`;
});

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const options = computed(() => {
  const skippedForward = counts.value.forwardSkipped
    ? ` ${plural(counts.value.forwardSkipped, 'parcela em fatura fechada fica', 'parcelas em faturas fechadas ficam')}.`
    : '';
  const fixedNote = kind.value === 'fixed' ? ' Também para os lançamentos automáticos dos próximos meses.' : '';
  return [
    { value: 'one' as Scope, title: 'Excluir apenas esta', description: 'Só esta ocorrência. As outras continuam na série.', danger: false },
    {
      value: 'forward' as Scope,
      title: 'Excluir esta e as próximas',
      description: `${plural(counts.value.forwardDeletable, 'transação', 'transações')} a partir desta. As anteriores ficam.${fixedNote}${skippedForward}`,
      danger: false,
    },
    {
      value: 'all' as Scope,
      title: 'Excluir definitivamente',
      description: 'Apaga esta e todas as vinculadas, inclusive as já efetivadas de meses anteriores.',
      danger: true,
    },
  ];
});

const optionClass = (option: { value: Scope; danger: boolean }) => {
  if (scope.value !== option.value) return 'border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700/60';
  return option.danger ? 'border-red-500 bg-red-500/10' : 'border-brand-500 bg-brand-500/10';
};

const canConfirm = computed(() => {
  if (step.value === 'confirm') return acknowledged.value && counts.value.allDeletable > 0;
  if (scope.value === 'forward') return counts.value.forwardDeletable > 0;
  return true;
});

const confirmLabel = computed(() => {
  if (step.value === 'confirm') return `Excluir ${plural(counts.value.allDeletable, 'transação', 'transações')}`;
  if (scope.value === 'all') return 'Continuar';
  if (scope.value === 'forward') return `Excluir ${plural(counts.value.forwardDeletable, 'transação', 'transações')}`;
  return 'Excluir 1 transação';
});

const backToForward = () => {
  scope.value = 'forward';
  step.value = 'choose';
};

const close = () => emit('close');

const onConfirm = async () => {
  if (step.value === 'choose' && scope.value === 'all') {
    step.value = 'confirm';
    return;
  }
  if (!props.transaction) return;
  deleting.value = true;
  try {
    const { data, error } = await supabase.rpc('delete_recurrence_transactions', {
      p_transaction_id: props.transaction.id,
      p_scope: scope.value,
    });
    if (error) throw error;
    const deleted = Number(data?.deleted ?? 0);
    const skipped = Number(data?.skipped_closed ?? 0);
    const kept = skipped ? ` ${plural(skipped, 'parcela em fatura fechada foi mantida', 'parcelas em faturas fechadas foram mantidas')}.` : '';
    success(`${plural(deleted, 'transação excluída', 'transações excluídas')}.${kept}`);
    emit('deleted');
    emit('close');
  } catch (err) {
    console.error('Erro ao excluir recorrência:', err);
    showError('Erro ao excluir: ' + (err instanceof Error ? err.message : String(err)));
  } finally {
    deleting.value = false;
  }
};
</script>
