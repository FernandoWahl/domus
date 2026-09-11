<template>
  <div class="w-full lg:w-80 shrink-0 bg-white dark:bg-gray-800 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-gray-700 flex flex-col gap-4">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-sm font-semibold text-gray-800 dark:text-white/90">
        Transações do dia {{ formattedDate }}
      </h3>
    </div>

    <div class="flex gap-2">
      <button
        @click="goToAdd"
        class="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 transition-colors"
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
        </svg>
        Adicionar
      </button>
      <button
        v-if="hasTransactions"
        @click="goToView"
        class="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700 transition-colors"
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        Visualizar
      </button>
    </div>

    <div v-if="loading" class="py-6 text-center text-xs text-gray-400">Carregando...</div>

    <div v-else class="space-y-2.5">
      <div v-for="row in rows" :key="row.label" class="flex items-center gap-2">
        <div class="w-7 h-7 rounded-full flex items-center justify-center shrink-0" :class="row.iconBg">
          <svg class="w-4 h-4" :class="row.iconColor" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="row.icon" />
          </svg>
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-[11px] font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider truncate">{{ row.label }}</p>
          <p class="text-sm font-bold" :class="row.valueColor">{{ formatCurrency(row.value) }}</p>
        </div>
      </div>
    </div>

    <div v-if="maxExpense > minExpense" class="border-t border-gray-100 dark:border-gray-700 pt-3">
      <p class="text-[11px] font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1.5">
        Mapa de calor de gastos
      </p>
      <div class="h-2 w-full rounded-full" style="background: linear-gradient(to right, rgb(253, 164, 175), rgb(190, 18, 60));"></div>
      <div class="flex justify-between mt-1 text-[11px] text-gray-500 dark:text-gray-400">
        <span>{{ formatCurrency(minExpense) }}</span>
        <span>{{ formatCurrency(maxExpense) }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';

interface DaySummary {
  receitas: number;
  despesas: number;
  cartoes: number;
  balanco: number;
  transferencias: number;
}

const props = defineProps<{
  date: Date;
  summary: DaySummary;
  hasTransactions: boolean;
  loading: boolean;
  minExpense: number;
  maxExpense: number;
}>();

const router = useRouter();

const isoDate = computed(() => {
  const d = props.date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
});

const formattedDate = computed(() => props.date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }));

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

const goToAdd = () => router.push(`/transactions/expense?date=${isoDate.value}`);
const goToView = () => router.push(`/transactions/statement?date=${isoDate.value}`);

const rows = computed(() => [
  {
    label: 'Receitas',
    value: props.summary.receitas,
    iconBg: 'bg-emerald-100 dark:bg-emerald-500/20',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    valueColor: 'text-emerald-600 dark:text-emerald-400',
    icon: 'M12 4v16m0 0l-6-6m6 6l6-6',
  },
  {
    label: 'Despesas',
    value: props.summary.despesas,
    iconBg: 'bg-red-100 dark:bg-red-500/20',
    iconColor: 'text-red-600 dark:text-red-400',
    valueColor: 'text-red-600 dark:text-red-400',
    icon: 'M12 20V4m0 0l-6 6m6-6l6 6',
  },
  {
    label: 'Cartões de crédito',
    value: props.summary.cartoes,
    iconBg: 'bg-blue-100 dark:bg-blue-500/20',
    iconColor: 'text-blue-600 dark:text-blue-400',
    valueColor: 'text-blue-600 dark:text-blue-400',
    icon: 'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z',
  },
  {
    label: 'Balanço',
    value: props.summary.balanco,
    iconBg: props.summary.balanco >= 0 ? 'bg-emerald-100 dark:bg-emerald-500/20' : 'bg-red-100 dark:bg-red-500/20',
    iconColor: props.summary.balanco >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
    valueColor: props.summary.balanco >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
    icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  },
  {
    label: 'Transferências',
    value: props.summary.transferencias,
    iconBg: 'bg-gray-100 dark:bg-gray-500/20',
    iconColor: 'text-gray-600 dark:text-gray-400',
    valueColor: 'text-gray-800 dark:text-white',
    icon: 'M8 7h12m0 0l-4-4m4 4l-4 4M16 17H4m0 0l4 4m-4-4l4-4',
  },
]);
</script>
