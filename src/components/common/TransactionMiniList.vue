<template>
  <LoadingSpinner v-if="loading" size="md" />

  <div v-else-if="transactions.length === 0" class="text-center py-10 text-sm text-gray-400">
    {{ emptyMessage }}
  </div>

  <div v-else class="space-y-2">
    <div
      v-for="tx in transactions"
      :key="tx.id"
      @click="$emit('select', tx.id)"
      class="flex items-start justify-between gap-3 px-3 py-2.5 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
    >
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium text-gray-900 dark:text-white truncate">{{ tx.merchant_name || 'Sem descrição' }}</p>
        <div v-if="tx.categories || tx.transaction_tags?.length" class="flex items-center flex-wrap gap-1 mt-1">
          <span
            v-if="tx.categories"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium text-white"
            :style="{ backgroundColor: tx.categories.color || '#6b7280' }"
          >
            <VIcon :name="tx.categories.icon_slug || 'md-category'" class="w-2.5 h-2.5" />
            {{ tx.categories.name }}
          </span>
          <span
            v-for="tt in tx.transaction_tags"
            :key="tt.tags.id"
            class="px-1.5 py-0.5 rounded text-[10px] font-medium text-white"
            :style="{ backgroundColor: tt.tags.color || '#64748b' }"
          >
            #{{ tt.tags.name }}
          </span>
        </div>
        <p class="text-xs text-gray-400 mt-1">
          {{ formatShortDate(tx.date) }} · {{ tx.accounts?.name || tx.credit_cards?.name || 'Não definido' }}
        </p>
      </div>
      <span class="text-sm font-semibold shrink-0" :class="tx.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
        {{ formatCurrency(tx.amount) }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';

withDefaults(
  defineProps<{
    transactions: any[];
    loading?: boolean;
    emptyMessage?: string;
  }>(),
  { loading: false, emptyMessage: 'Nenhum lançamento encontrado.' }
);

defineEmits<{ select: [id: string] }>();

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
const formatShortDate = (dateStr: string) => {
  const d = new Date(dateStr);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
</script>
