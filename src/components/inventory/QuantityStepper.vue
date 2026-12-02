<template>
  <div class="flex items-center gap-2">
    <button
      type="button"
      @click="step(-1)"
      :disabled="disabled || modelValue <= 0"
      class="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
    >
      <VIcon name="fa-minus" class="w-3.5 h-3.5" />
    </button>
    <div class="flex-1 flex items-center justify-center gap-1 h-11 rounded-lg border border-gray-300 dark:border-gray-600 dark:bg-gray-800 px-2">
      <input
        aria-label="Quantidade"
        type="number" min="0" step="0.01"
        :value="modelValue"
        @input="onInput"
        :disabled="disabled"
        class="w-full bg-transparent text-center font-semibold text-gray-900 dark:text-white focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      <span v-if="unit" class="text-sm text-gray-400 shrink-0">{{ unit }}</span>
    </div>
    <button
      type="button"
      @click="step(1)"
      :disabled="disabled"
      class="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
    >
      <VIcon name="fa-plus" class="w-3.5 h-3.5" />
    </button>
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{ modelValue: number; unit?: string | null; disabled?: boolean }>(),
  { disabled: false }
);
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();

// Botões nudgeiam de 1 em 1 — cobre o caso comum (unidades inteiras); pra
// quantidade fracionária (kg/l) o número no meio continua digitável direto.
const step = (delta: number) => {
  const next = Math.max(0, Number((props.modelValue + delta).toFixed(2)));
  emit('update:modelValue', next);
};

const onInput = (e: Event) => {
  const value = Number((e.target as HTMLInputElement).value);
  emit('update:modelValue', Number.isFinite(value) ? Math.max(0, value) : 0);
};
</script>
