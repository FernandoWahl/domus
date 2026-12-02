<template>
  <!-- hero: valor grande em destaque (topo do formulário de transação) -->
  <div v-if="variant === 'hero'" class="relative flex items-end gap-2 border-b-2" :class="accentBorderClass">
    <span class="pb-2 text-lg font-semibold" :class="accentTextClass">R$</span>
    <input
      ref="inputRef"
      type="text"
      inputmode="numeric"
      :value="formatted"
      @input="handleInput"
      :placeholder="placeholder"
      :required="required"
      :aria-label="ariaLabel"
      class="h-12 min-w-0 flex-1 border-0 bg-transparent p-0 font-outfit text-3xl font-semibold tabular-nums placeholder:text-gray-400/60 focus:outline-hidden focus:ring-0 sm:text-4xl"
      :class="accentTextClass"
    />
    <button
      type="button"
      aria-label="Calculadora"
      @click="showCalculator = true"
      class="mb-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-black/5 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-200"
    >
      <VIcon name="fa-calculator" class="w-4 h-4" />
    </button>
  </div>
  <div v-else class="relative">
    <span class="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3.5 py-3 text-gray-500 dark:border-gray-800 dark:text-gray-400">R$</span>
    <input
      ref="inputRef"
      type="text"
      :value="formatted"
      @input="handleInput"
      :placeholder="placeholder"
      :required="required"
      :aria-label="ariaLabel"
      class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] pr-[50px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
    />
    <button
      type="button"
      @click="showCalculator = true"
      class="absolute right-0 top-1/2 -translate-y-1/2 border-l border-gray-200 px-3.5 py-3 text-gray-500 hover:text-gray-700 dark:border-gray-800 dark:text-gray-400 dark:hover:text-gray-300"
    >
      <VIcon name="fa-calculator" class="w-4 h-4" />
    </button>
  </div>
  <Calculator :show="showCalculator" :initial-value="modelValue" @close="showCalculator = false" @confirm="onConfirm" />
</template>

<script setup lang="ts">
import { ref, computed } from "vue";
import Calculator from "../common/Calculator.vue";

const props = withDefaults(
  defineProps<{
    modelValue: number;
    placeholder?: string;
    required?: boolean;
    variant?: "default" | "hero";
    // Só na variante hero: classes de cor do texto/linha (cor do tipo de transação).
    accentTextClass?: string;
    accentBorderClass?: string;
    ariaLabel?: string;
    // Saldos podem ficar negativos (cheque especial): aceita "-" no campo.
    allowNegative?: boolean;
  }>(),
  {
    placeholder: "0,00",
    required: false,
    variant: "default",
    accentTextClass: "text-gray-900 dark:text-white",
    accentBorderClass: "border-gray-300 dark:border-gray-600",
    ariaLabel: "Valor",
    allowNegative: false,
  }
);

const emit = defineEmits<{ "update:modelValue": [value: number] }>();

const showCalculator = ref(false);

// "-" digitado antes de qualquer dígito: o valor ainda é 0, mas o campo
// precisa continuar mostrando o sinal.
const negativePending = ref(false);

const formatted = computed(() => {
  if (props.modelValue) return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2 }).format(props.modelValue);
  return negativePending.value ? "-" : "";
});

const handleInput = (e: Event) => {
  const input = e.target as HTMLInputElement;
  const numbers = input.value.replace(/\D/g, "");
  const negative = props.allowNegative && input.value.includes("-");
  negativePending.value = negative && !numbers;
  const value = numbers ? Number.parseInt(numbers, 10) / 100 : 0;
  emit("update:modelValue", negative ? -value : value);
  // Sem dígitos o valor segue 0 e o :value não muda — força o campo a refletir.
  if (input.value !== formatted.value) input.value = formatted.value;
};

const onConfirm = (value: number) => {
  negativePending.value = false;
  emit("update:modelValue", value);
  showCalculator.value = false;
};

const inputRef = ref<HTMLInputElement | null>(null);
defineExpose({ focus: () => inputRef.value?.focus() });
</script>
