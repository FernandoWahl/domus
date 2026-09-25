<template>
  <div class="space-y-2.5">
    <div class="flex items-center justify-between">
      <button type="button" aria-label="Ano anterior" :class="yearButtonClass" @click="$emit('prev-year')">
        <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clip-rule="evenodd" /></svg>
      </button>
      <span class="font-semibold text-gray-900 dark:text-white" :class="compact ? 'text-sm' : 'text-base'">{{ viewYear }}</span>
      <button type="button" aria-label="Próximo ano" :class="yearButtonClass" @click="$emit('next-year')">
        <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" /></svg>
      </button>
    </div>
    <div class="grid grid-cols-3 gap-1.5">
      <button
        v-for="(name, index) in MONTHS"
        :key="name"
        type="button"
        :aria-pressed="isSelected(index)"
        :aria-current="isToday(index) ? 'date' : undefined"
        class="rounded-lg border text-sm transition-colors"
        :class="[
          compact ? 'h-9' : 'h-12 text-[15px]',
          isSelected(index)
            ? 'border-brand-500 bg-brand-500 font-bold text-gray-900'
            : isToday(index)
              ? 'border-brand-500/50 bg-gray-100 text-gray-800 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700'
              : 'border-transparent bg-gray-100 text-gray-800 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700',
        ]"
        @click="$emit('pick', index)"
      >
        {{ name }}
      </button>
    </div>
    <button
      type="button"
      class="inline-flex items-center gap-2 w-full rounded-lg bg-brand-500/10 text-sm font-semibold text-brand-600 hover:bg-brand-500/15 dark:text-brand-400 justify-center"
      :class="compact ? 'h-9' : 'h-12 text-[15px]'"
      @click="$emit('today')"
    ><ActionIcon name="today" size="sm" />
      Ir para o mês atual
    </button>
  </div>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Grade de 12 meses + troca de ano, usada pelo seletor de mês (MonthCarousel).
import { computed } from 'vue';

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const props = defineProps<{
  viewYear: number;
  selected: { year: number; month: number };
  today: { year: number; month: number };
  compact?: boolean;
}>();
defineEmits<{ 'prev-year': []; 'next-year': []; pick: [month: number]; today: [] }>();

const isSelected = (month: number) => props.selected.year === props.viewYear && props.selected.month === month;
const isToday = (month: number) => props.today.year === props.viewYear && props.today.month === month;

const yearButtonClass = computed(() => [
  'flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white',
  props.compact ? 'h-8 w-8' : 'h-11 w-11',
]);
</script>
