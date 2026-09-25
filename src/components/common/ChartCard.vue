<template>
  <div class="rounded-xl border border-gray-100 dark:border-gray-800 p-4">
    <div class="mb-3 flex items-baseline justify-between gap-3">
      <h4 class="text-sm font-semibold text-gray-700 dark:text-gray-200">{{ title }}</h4>
      <span v-if="subtitle" class="shrink-0 text-xs text-gray-500 dark:text-gray-400">{{ subtitle }}</span>
    </div>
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
    // Leitura principal do gráfico (ex.: saldo do mês), à direita do título.
    subtitle?: string;
    loading?: boolean;
    empty?: boolean;
    emptyMessage?: string;
  }>(),
  { loading: false, empty: false, emptyMessage: 'Sem dados nesse período.' }
);
</script>
