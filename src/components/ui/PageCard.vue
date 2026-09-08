<template>
  <div :class="['rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]', bare ? 'p-5 lg:p-6' : '']">
    <template v-if="!bare && (title || $slots.header)">
      <div class="px-6 py-5">
        <slot name="header">
          <h3 class="text-base font-medium text-gray-800 dark:text-white/90">{{ title }}</h3>
          <p v-if="desc" class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ desc }}</p>
        </slot>
      </div>
      <div class="p-4 border-t border-gray-100 dark:border-gray-800 sm:p-6">
        <slot></slot>
      </div>
    </template>
    <slot v-else></slot>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title?: string;
    desc?: string;
    bare?: boolean;
  }>(),
  {
    bare: false,
  }
);
</script>
