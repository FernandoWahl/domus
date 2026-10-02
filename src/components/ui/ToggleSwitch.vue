<template>
  <label class="inline-flex cursor-pointer select-none items-center gap-2.5" :class="{ 'cursor-not-allowed opacity-50': disabled }">
    <button
      type="button"
      role="switch"
      :aria-checked="modelValue"
      :aria-label="label"
      :disabled="disabled"
      class="relative h-6 w-11 shrink-0 rounded-full transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500/40"
      :class="modelValue ? 'bg-brand-500' : 'bg-gray-200 dark:bg-gray-700'"
      @click="emit('update:modelValue', !modelValue)"
    >
      <span
        class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform"
        :class="modelValue ? 'translate-x-5' : 'translate-x-0'"
      ></span>
    </button>
    <span class="text-sm text-gray-700 dark:text-gray-300">{{ label }}</span>
  </label>
</template>

<script setup lang="ts">
defineProps<{ modelValue: boolean; label: string; disabled?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
</script>
