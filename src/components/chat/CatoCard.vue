<template>
  <div class="max-w-xs sm:max-w-sm bg-white dark:bg-gray-800 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-gray-700">
    <p class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">{{ title }}</p>
    <p v-if="subtitle" class="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{{ subtitle }}</p>

    <div class="mt-3 space-y-2">
      <div v-for="(item, i) in items" :key="i" class="flex items-center justify-between gap-3">
        <span class="text-sm text-gray-600 dark:text-gray-300 truncate">{{ item.label }}</span>
        <span class="text-sm font-semibold shrink-0" :class="colorClasses[item.color || 'neutral']">{{ item.value }}</span>
      </div>
    </div>

    <p v-if="footer" class="text-xs text-gray-400 dark:text-gray-500 mt-3 pt-2 border-t border-gray-100 dark:border-gray-700">{{ footer }}</p>
  </div>
</template>

<script setup lang="ts">
interface CardItem {
  label: string;
  value: string;
  color?: 'positive' | 'negative' | 'neutral' | 'warning';
}

defineProps<{
  title: string;
  subtitle?: string | null;
  items: CardItem[];
  footer?: string | null;
}>();

const colorClasses: Record<string, string> = {
  positive: 'text-emerald-600 dark:text-emerald-400',
  negative: 'text-red-600 dark:text-red-400',
  warning: 'text-amber-600 dark:text-amber-400',
  neutral: 'text-gray-800 dark:text-gray-100',
};
</script>
