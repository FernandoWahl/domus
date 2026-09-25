<template>
  <!-- Lateral: caixa quadrada na cor da camada -->
  <button
    v-if="variant === 'row'"
    type="button"
    role="checkbox"
    :aria-checked="modelValue"
    class="flex items-center gap-2 rounded py-0.5 text-left text-sm text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-gray-300"
    @click="$emit('update:modelValue', !modelValue)"
  >
    <span
      class="flex h-4 w-4 shrink-0 items-center justify-center rounded border-2"
      :style="{ borderColor: color, background: modelValue ? color : 'transparent' }"
      aria-hidden="true"
    >
      <svg v-if="modelValue" class="h-3 w-3 text-white" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-8 8a1 1 0 01-1.4 0l-4-4a1 1 0 011.4-1.4L8 12.6l7.3-7.3a1 1 0 011.4 0z" clip-rule="evenodd" /></svg>
    </span>
    <span class="truncate" :class="modelValue ? '' : 'text-gray-400 dark:text-gray-500'">{{ label }}</span>
  </button>

  <!-- Celular: pílula com bolinha na cor -->
  <button
    v-else
    type="button"
    :aria-pressed="modelValue"
    class="flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors"
    :class="modelValue ? 'bg-white text-gray-800 dark:bg-white/[0.06] dark:text-gray-100' : 'border-dashed border-gray-300 text-gray-400 dark:border-white/[0.12] dark:text-gray-500'"
    :style="modelValue ? { borderColor: color } : undefined"
    @click="$emit('update:modelValue', !modelValue)"
  >
    <span class="h-2 w-2 rounded-full" :style="{ background: modelValue ? color : 'transparent', border: `1.5px solid ${color}` }" aria-hidden="true"></span>
    {{ label }}
  </button>
</template>

<script setup lang="ts">
// Liga/desliga uma camada do calendário (agenda ou Financeiro) mostrando a
// cor dela: caixa na lateral, pílula no celular.
withDefaults(defineProps<{
  modelValue: boolean;
  label: string;
  color: string;
  variant?: 'row' | 'pill';
}>(), {
  variant: 'row',
});

defineEmits<{ 'update:modelValue': [value: boolean] }>();
</script>
