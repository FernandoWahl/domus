<template>
  <BaseModal :show="show" size="sm" title="Configurar repetição" :footer-close="false" z-index-class="z-[100020]" @close="$emit('close')">
    <p class="-mt-1 mb-3 text-sm text-gray-500 dark:text-gray-400">Todas as parcelas são lançadas agora e ficam vinculadas.</p>

    <div class="divide-y divide-gray-100 dark:divide-gray-800">
      <!-- Parcela inicial -->
      <div class="flex items-center gap-3 py-3">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-gray-800 dark:text-white/90">Parcela inicial</p>
          <p class="text-xs text-gray-500 dark:text-gray-400">Para começar de uma parcela já em andamento</p>
        </div>
        <div class="flex items-center gap-1">
          <button type="button" :class="stepperClass" aria-label="Diminuir parcela inicial" :disabled="draft.startNumber <= 1" @click="draft.startNumber--">−</button>
          <span class="w-10 text-center text-base font-semibold text-gray-900 dark:text-white">{{ draft.startNumber }}</span>
          <button type="button" :class="stepperClass" aria-label="Aumentar parcela inicial" :disabled="draft.startNumber >= draft.totalCount" @click="draft.startNumber++">+</button>
        </div>
      </div>

      <!-- Quantidade -->
      <div class="flex items-center gap-3 py-3">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-gray-800 dark:text-white/90">Quantidade</p>
          <p class="text-xs text-gray-500 dark:text-gray-400">Total de parcelas (mínimo 2)</p>
        </div>
        <div class="flex items-center gap-1">
          <button type="button" :class="stepperClass" aria-label="Diminuir quantidade" :disabled="draft.totalCount <= 2" @click="decreaseTotal">−</button>
          <input
            v-model.number="draft.totalCount"
            type="number"
            inputmode="numeric"
            min="2"
            :max="MAX_OCCURRENCES"
            aria-label="Quantidade"
            class="h-9 w-12 rounded-lg border border-gray-300 bg-transparent text-center text-base font-semibold text-gray-900 focus:border-brand-500 focus:outline-hidden dark:border-gray-700 dark:text-white"
            @blur="clampTotal"
          />
          <button type="button" :class="stepperClass" aria-label="Aumentar quantidade" :disabled="draft.totalCount >= MAX_OCCURRENCES" @click="draft.totalCount++">+</button>
        </div>
      </div>

      <!-- Periodicidade -->
      <div class="space-y-2.5 py-3">
        <p class="text-sm font-medium text-gray-800 dark:text-white/90">Periodicidade</p>
        <div class="grid grid-cols-3 gap-1.5">
          <button
            v-for="option in PERIOD_OPTIONS"
            :key="option.value"
            type="button"
            class="h-9 rounded-lg border text-sm transition-colors"
            :class="draft.period === option.value
              ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-600 dark:text-brand-400'
              : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'"
            @click="draft.period = option.value"
          >
            {{ option.label }}
          </button>
        </div>
        <div v-if="draft.period === 'custom'" class="flex items-center gap-3 rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800/60">
          <label for="recurrence-interval" class="flex-1 text-sm text-gray-700 dark:text-gray-300">Repetir a cada</label>
          <input
            id="recurrence-interval"
            v-model.number="draft.intervalDays"
            type="number"
            inputmode="numeric"
            min="1"
            class="h-9 w-16 rounded-lg border border-gray-300 bg-white text-center text-sm text-gray-900 focus:border-brand-500 focus:outline-hidden dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
          <span class="text-sm text-gray-500 dark:text-gray-400">dias</span>
        </div>
      </div>
    </div>

    <div class="mt-2 rounded-xl border border-brand-500/30 bg-brand-500/10 px-3 py-2.5">
      <p class="text-sm font-semibold text-gray-900 dark:text-white">{{ summary }}</p>
      <p class="mt-0.5 text-xs text-gray-600 dark:text-gray-400">{{ datesPreview }}</p>
    </div>
    <p v-if="validationError" class="mt-2 text-sm text-red-600 dark:text-red-400">{{ validationError }}</p>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" :disabled="!!validationError" :on-click="confirm">Concluído</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Mini modal "Configurar repetição" da Recorrência → Parcelar ou repetir.
// Edita uma cópia; só devolve ao clicar em Concluído.
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import {
  MAX_OCCURRENCES,
  PERIOD_OPTIONS,
  occurrenceDate,
  periodDescription,
  formatDateBR,
  recurrenceIsValid,
  type RecurrenceValue,
} from '@/utils/recurrence';

const props = defineProps<{
  show: boolean;
  modelValue: RecurrenceValue;
  firstDate: string;
}>();
const emit = defineEmits<{ close: []; 'update:modelValue': [value: RecurrenceValue] }>();

const stepperClass = 'flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-lg text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800';

const draft = ref<RecurrenceValue>({ ...props.modelValue });

watch(() => props.show, (isShown) => {
  if (isShown) draft.value = { ...props.modelValue, kind: 'installment' };
});

const clampTotal = () => {
  const total = Math.round(Number(draft.value.totalCount) || 2);
  draft.value.totalCount = Math.min(MAX_OCCURRENCES, Math.max(2, total));
  if (draft.value.startNumber > draft.value.totalCount) draft.value.startNumber = draft.value.totalCount;
};

const decreaseTotal = () => {
  draft.value.totalCount--;
  clampTotal();
};

const validationError = computed(() => recurrenceIsValid(draft.value));

const launchCount = computed(() => Math.max(0, draft.value.totalCount - draft.value.startNumber + 1));

const summary = computed(() => {
  const { startNumber, totalCount, period, intervalDays } = draft.value;
  const count = launchCount.value;
  return `Parcelas ${startNumber} a ${totalCount} de ${totalCount} · ${count} ${count === 1 ? 'lançamento' : 'lançamentos'} · ${periodDescription(period, intervalDays)}`;
});

const datesPreview = computed(() => {
  if (!props.firstDate || validationError.value) return '';
  const { period, intervalDays } = draft.value;
  const shown = Math.min(3, launchCount.value);
  const dates = Array.from({ length: shown }, (_, k) => formatDateBR(occurrenceDate(props.firstDate, period, intervalDays, k)));
  return `Datas: ${dates.join(', ')}${launchCount.value > shown ? '…' : ''}`;
});

const confirm = () => {
  clampTotal();
  if (validationError.value) return;
  emit('update:modelValue', { ...draft.value, kind: 'installment' });
  emit('close');
};
</script>
