<template>
  <Teleport to="body">
    <div
      v-if="show"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-[100002]"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        @click="$emit('close')"
      ></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-[420px] max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ title }}</h3>
          <button @click="$emit('close')" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="flex items-center gap-3 mb-5 p-3 bg-gray-50 dark:bg-gray-800/60 rounded-lg">
          <div class="w-10 h-10 rounded-lg bg-brand-500/10 flex items-center justify-center text-brand-500 shrink-0">
            <VIcon name="fa-balance-scale" class="w-5 h-5" />
          </div>
          <div class="min-w-0">
            <p class="font-medium text-gray-900 dark:text-white truncate">{{ entityName }}</p>
            <p v-if="entitySubtitle" class="text-xs text-gray-500 dark:text-gray-400">{{ entitySubtitle }}</p>
          </div>
        </div>

        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{{ balanceLabel }}</label>
        <div class="relative mb-2">
          <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 text-sm">R$</span>
          <input
            v-model.number="newBalance"
            type="number"
            step="0.01"
            class="w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-lg text-lg font-semibold focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          />
        </div>

        <div class="flex items-center justify-between px-1 py-2 mb-4 text-sm">
          <span class="text-gray-500 dark:text-gray-400">Diferença</span>
          <span
            class="font-semibold"
            :class="diff > 0 ? 'text-green-500' : diff < 0 ? 'text-red-500' : 'text-gray-500 dark:text-gray-400'"
          >
            {{ diff > 0 ? '+ ' : diff < 0 ? '− ' : '' }}{{ formatCurrency(Math.abs(diff)) }}
          </span>
        </div>

        <div class="bg-gray-50 dark:bg-gray-800/60 rounded-lg p-3 mb-4">
          <p class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">O que você prefere?</p>
          <div class="space-y-2">
            <label v-for="opt in options" :key="opt.value" class="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                :value="opt.value"
                v-model="option"
                class="text-brand-500 focus:ring-brand-500"
              />
              <span class="text-sm text-gray-700 dark:text-gray-300">{{ opt.label }}</span>
            </label>
          </div>
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-2">{{ helpText }}</p>
        </div>

        <div class="flex justify-end gap-3">
          <button
            @click="$emit('close')"
            class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancelar
          </button>
          <button
            @click="handleSave"
            :disabled="loading || isUnchanged"
            :title="isUnchanged ? 'Informe um saldo diferente do atual pra habilitar' : undefined"
            class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg v-if="!loading" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
            </svg>
            <svg v-else class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            {{ loading ? 'Salvando...' : 'Salvar' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';

export type BalanceAdjustmentOption = 'auto' | 'manual' | 'transfer' | 'initial';

export interface BalanceAdjustmentPayload {
  option: BalanceAdjustmentOption;
  newBalance: number;
  diff: number;
}

const props = withDefaults(defineProps<{
  show: boolean;
  title?: string;
  entityName: string;
  entitySubtitle?: string;
  currentBalance: number;
  loading?: boolean;
  balanceLabel?: string;
  initialOptionLabel?: string;
  initialHelpText?: string;
  showTransferOption?: boolean;
  showInitialOption?: boolean;
}>(), {
  title: 'Reajustar Saldo',
  entitySubtitle: '',
  loading: false,
  balanceLabel: 'Saldo atual',
  initialOptionLabel: 'Alterar o saldo inicial',
  initialHelpText: 'O saldo inicial será recalculado pra bater com o valor informado, sem criar transação nova.',
  showTransferOption: true,
  showInitialOption: true,
});

const emit = defineEmits<{
  close: [];
  save: [payload: BalanceAdjustmentPayload];
}>();

const newBalance = ref(props.currentBalance);
const option = ref<BalanceAdjustmentOption>('auto');

// Cada abertura do modal reinicia o valor sugerido pro saldo atual da
// entidade e volta pra opção padrão — evita herdar estado de uma conta/cartão
// anterior quando o modal é reaberto pra outro item.
watch(() => props.show, (isShown) => {
  if (isShown) {
    newBalance.value = props.currentBalance;
    option.value = 'auto';
  }
});

const diff = computed(() => (newBalance.value || 0) - props.currentBalance);
const isUnchanged = computed(() => Math.abs(diff.value) < 0.005);

const options = computed(() => [
  { value: 'auto' as const, label: 'O app vai criar uma transação' },
  { value: 'manual' as const, label: 'Eu mesmo quero criar' },
  ...(props.showTransferOption ? [{ value: 'transfer' as const, label: 'Vou criar uma transferência' }] : []),
  ...(props.showInitialOption ? [{ value: 'initial' as const, label: props.initialOptionLabel }] : []),
]);

const helpText = computed(() => {
  switch (option.value) {
    case 'auto':
      return 'Uma transação será criada no mês atual para que o saldo atual seja ajustado.';
    case 'manual':
      return 'O modal de nova transação vai abrir com a conta já selecionada — você define os detalhes.';
    case 'transfer':
      return 'O modal de nova transferência vai abrir com esta conta já selecionada como origem.';
    case 'initial':
      return props.initialHelpText;
    default:
      return '';
  }
});

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

const handleSave = () => {
  emit('save', { option: option.value, newBalance: newBalance.value, diff: diff.value });
};
</script>
