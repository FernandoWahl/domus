<template>
  <div class="relative">
    <span class="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3.5 py-3 text-gray-500 dark:border-gray-800 dark:text-gray-400">R$</span>
    <input
      ref="inputRef"
      type="text"
      :value="formatted"
      @input="handleInput"
      :placeholder="placeholder"
      :required="required"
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
  }>(),
  {
    placeholder: "0,00",
    required: false,
  }
);

const emit = defineEmits<{ "update:modelValue": [value: number] }>();

const showCalculator = ref(false);

const formatted = computed(() =>
  props.modelValue ? new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2 }).format(props.modelValue) : ""
);

const handleInput = (e: Event) => {
  const input = e.target as HTMLInputElement;
  const numbers = input.value.replace(/\D/g, "");
  emit("update:modelValue", numbers ? parseInt(numbers, 10) / 100 : 0);
};

const onConfirm = (value: number) => {
  emit("update:modelValue", value);
  showCalculator.value = false;
};

const inputRef = ref<HTMLInputElement | null>(null);
defineExpose({ focus: () => inputRef.value?.focus() });
</script>
