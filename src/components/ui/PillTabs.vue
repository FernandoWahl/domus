<template>
  <div :class="['flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl', fullWidth ? 'w-full' : 'w-fit']">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      @click="$emit('update:modelValue', option.value)"
      :class="[
        'px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200',
        fullWidth ? 'flex-1' : '',
        modelValue === option.value
          ? `bg-white dark:bg-gray-700 shadow-sm ${option.activeColor || 'text-brand-600 dark:text-brand-400'}`
          : 'text-gray-500 hover:text-gray-700 dark:text-gray-400',
      ]"
    >
      <VIcon v-if="option.icon" :name="option.icon" class="w-3.5 h-3.5 mr-1.5 inline-block align-[-2px]" />
      {{ option.label }}
      <span v-if="option.count !== undefined" class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-600 rounded-full">{{ option.count }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
interface PillOption {
  value: string;
  label: string;
  activeColor?: string;
  count?: number;
  icon?: string;
}

withDefaults(
  defineProps<{
    modelValue: string;
    options: PillOption[];
    fullWidth?: boolean;
  }>(),
  {
    fullWidth: false,
  }
);

defineEmits<{ "update:modelValue": [value: string] }>();
</script>
