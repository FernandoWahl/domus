<template>
  <div class="rounded-xl border border-gray-100 dark:border-gray-800 p-4">
    <h4 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">{{ title }}</h4>
    <LoadingSpinner v-if="loading" size="md" />
    <EmptyState v-else-if="empty" :title="emptyMessage" />
    <slot v-else />
  </div>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';

withDefaults(
  defineProps<{
    title: string;
    loading?: boolean;
    empty?: boolean;
    emptyMessage?: string;
  }>(),
  { loading: false, empty: false, emptyMessage: 'Sem dados nesse período.' }
);
</script>
