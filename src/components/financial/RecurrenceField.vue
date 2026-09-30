<template>
  <div class="space-y-2">
    <span class="block text-sm font-medium text-gray-700 dark:text-gray-300">Recorrência</span>
    <div role="radiogroup" aria-label="Recorrência" class="grid grid-cols-1 gap-2" :class="options.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'">
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        role="radio"
        :aria-checked="modelValue.kind === option.value"
        class="flex min-h-[3.25rem] flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors"
        :class="modelValue.kind === option.value
          ? 'border-brand-500 bg-brand-500/10'
          : 'border-gray-300 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:hover:bg-gray-700/60'"
        @click="pick(option.value)"
      >
        <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ option.label }}</span>
        <span class="text-xs text-gray-500 dark:text-gray-400">{{ option.hint }}</span>
      </button>
    </div>

    <!-- Parcelar ou repetir -->
    <div v-if="modelValue.kind === 'installment'" class="space-y-3 rounded-xl border border-brand-500/35 bg-brand-500/[0.06] p-3.5">
      <div class="flex items-center gap-3">
        <VIcon name="fa-sync-alt" class="h-4 w-4 shrink-0 text-brand-500" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-gray-900 dark:text-white">{{ headline }}</p>
          <p class="text-xs text-gray-600 dark:text-gray-300">{{ subline }}</p>
        </div>
        <button
          type="button"
          class="inline-flex items-center gap-2 h-9 shrink-0 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-white dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800 justify-center"
          @click="configOpen = true"
        ><ActionIcon name="settings" size="sm" />
          Configurar
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span class="text-xs text-gray-600 dark:text-gray-400">O valor informado é</span>
        <div class="flex gap-1 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-950">
          <button
            v-for="mode in valueModes"
            :key="mode.value"
            type="button"
            class="h-7 rounded-md px-3 text-xs transition-colors"
            :class="modelValue.valueMode === mode.value ? 'bg-brand-500 font-semibold text-gray-900' : 'text-gray-600 dark:text-gray-400'"
            @click="update({ valueMode: mode.value })"
          >
            {{ mode.label }}
          </button>
        </div>
      </div>

      <div v-if="planned.length" class="space-y-1 border-t border-brand-500/20 pt-2">
        <p class="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Serão lançadas agora</p>
        <div v-for="row in previewRows" :key="row.number" class="grid grid-cols-[3.5rem_1fr_auto] text-sm text-gray-700 dark:text-gray-200">
          <span class="font-semibold text-brand-600 dark:text-brand-400">{{ row.number }}/{{ row.total }}</span>
          <span>{{ formatDateBR(row.date) }}</span>
          <span class="tabular-nums">{{ formatCurrency(row.amount) }}</span>
        </div>
        <p v-if="hiddenCount > 0" class="text-xs text-gray-500 dark:text-gray-400">
          … mais {{ hiddenCount }} até {{ formatDateBR(planned[planned.length - 1].date) }}
        </p>
      </div>
      <p v-if="isCard" class="text-xs text-gray-500 dark:text-gray-400">Cada parcela entra na fatura do mês da sua data.</p>
    </div>

    <!-- Fixa mensal -->
    <div v-else-if="modelValue.kind === 'fixed'" class="rounded-xl border border-brand-500/35 bg-brand-500/[0.06] p-3.5">
      <p class="text-sm font-semibold text-gray-900 dark:text-white">Todo dia {{ dayOfMonth }}, sem data de fim</p>
      <p class="mt-0.5 text-xs text-gray-600 dark:text-gray-300">
        {{ fixedLine }} Dias 29, 30 e 31 caem no último dia dos meses mais curtos. Para parar, use "Encerrar recorrência" na série.
      </p>
    </div>

    <!-- Fim de semana / feriado (conta; cartão segue a data da compra) -->
    <div v-if="!isCard && modelValue.kind !== 'none'" class="space-y-2">
      <p class="text-xs font-medium text-gray-700 dark:text-gray-300">Se cair em fim de semana ou feriado</p>
      <div role="radiogroup" aria-label="Se cair em fim de semana ou feriado" class="grid grid-cols-3 gap-1.5">
        <button
          v-for="option in BUSINESS_DAY_OPTIONS"
          :key="option.value"
          type="button"
          role="radio"
          :aria-checked="(modelValue.businessDayRule ?? 'none') === option.value"
          class="h-9 rounded-lg border text-xs transition-colors sm:text-sm"
          :class="(modelValue.businessDayRule ?? 'none') === option.value
            ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-600 dark:text-brand-400'
            : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'"
          @click="update({ businessDayRule: option.value })"
        >
          {{ option.label }}
        </button>
      </div>
      <p class="text-xs text-gray-500 dark:text-gray-400">Receita (salário): dia útil anterior. Conta a pagar: próximo dia útil. Considera feriados nacionais.</p>
    </div>

    <RecurrenceConfigModal
      :show="configOpen"
      :model-value="modelValue"
      :first-date="firstDate"
      @update:model-value="(v) => emit('update:modelValue', v)"
      @close="configOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Campo "Recorrência" do formulário de transação (conta, cartão e
// transferência): Não recorrente / Fixa mensal / Parcelar ou repetir, com
// prévia das ocorrências que o Salvar vai lançar.
import { computed, ref } from 'vue';
import RecurrenceConfigModal from '@/components/financial/RecurrenceConfigModal.vue';
import {
  BUSINESS_DAY_OPTIONS,
  formatDateBR,
  periodDescription,
  plannedOccurrences,
  type RecurrenceKind,
  type RecurrenceValue,
  type RecurrenceValueMode,
} from '@/utils/recurrence';
import { useHolidays } from '@/composables/useHolidays';

const props = defineProps<{
  modelValue: RecurrenceValue;
  amount: number;
  firstDate: string;
  isCard?: boolean;
  /** Cartão de benefício: sem "Parcelar ou repetir". */
  noInstallment?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: RecurrenceValue] }>();

const configOpen = ref(false);

type RecurrenceOption = { value: RecurrenceKind; label: string; hint: string };
const options = computed<RecurrenceOption[]>(() => {
  const all: RecurrenceOption[] = [
    { value: 'none', label: 'Não recorrente', hint: props.isCard ? 'À vista' : 'Lançamento único' },
    { value: 'fixed', label: 'Fixa mensal', hint: 'Todo mês, no mesmo dia' },
    { value: 'installment', label: 'Parcelar ou repetir', hint: 'Nº definido de vezes' },
  ];
  return props.noInstallment ? all.filter((o) => o.value !== 'installment') : all;
});

const valueModes: { value: RecurrenceValueMode; label: string }[] = [
  { value: 'total', label: 'Valor total' },
  { value: 'parcel', label: 'Valor da parcela' },
];

const update = (patch: Partial<RecurrenceValue>) => emit('update:modelValue', { ...props.modelValue, ...patch });

const pick = (kind: RecurrenceKind) => {
  update({ kind });
  // Parcelar sempre passa pela configuração na 1ª vez (quantidade etc.).
  if (kind === 'installment' && props.modelValue.kind !== 'installment') configOpen.value = true;
};

const today = () => new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-');

const { holidays } = useHolidays();

// Cartão ignora a regra de dia útil (a data da compra decide a fatura).
const planned = computed(() => plannedOccurrences(
  props.isCard ? { ...props.modelValue, businessDayRule: 'none' } : props.modelValue,
  props.amount,
  props.firstDate,
  today(),
  holidays.value,
));

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

const PREVIEW_LIMIT = 6;
const previewRows = computed(() => planned.value.slice(0, PREVIEW_LIMIT));
const hiddenCount = computed(() => Math.max(0, planned.value.length - PREVIEW_LIMIT));

const headline = computed(() => {
  const { startNumber, totalCount, period, intervalDays } = props.modelValue;
  const periodText = periodDescription(period, intervalDays);
  return `Parcelas ${startNumber} a ${totalCount} de ${totalCount} · ${periodText.charAt(0).toUpperCase()}${periodText.slice(1)}`;
});

const subline = computed(() => {
  const count = planned.value.length;
  if (!count) return 'Informe valor e data para ver as parcelas.';
  const each = planned.value[planned.value.length - 1].amount;
  const purchaseTotal = each * props.modelValue.totalCount;
  const outside = props.modelValue.startNumber > 1 ? ` · ${props.modelValue.startNumber - 1} fora do Domus` : '';
  return `${count} ${count === 1 ? 'lançamento' : 'lançamentos'} de ${formatCurrency(each)} · total da compra ${formatCurrency(purchaseTotal)}${outside}`;
});

const dayOfMonth = computed(() => Number(props.firstDate?.slice(8, 10)) || '—');

const fixedLine = computed(() => {
  if (!planned.value.length) return 'Informe valor e data.';
  const dates = planned.value.map((p) => formatDateBR(p.date));
  return `Lançadas agora: ${dates.join(', ')}. As próximas são criadas sozinhas, 1 mês antes, pendentes.`;
});
</script>
