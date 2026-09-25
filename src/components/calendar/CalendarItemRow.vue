<template>
  <div class="flex items-center gap-2.5 py-1.5" :class="{ 'opacity-60': item.done && dimDone }">
    <span class="h-2.5 w-2.5 shrink-0 rounded-[3px]" :style="markStyle" aria-hidden="true"></span>
    <router-link :to="item.to" class="flex min-w-0 flex-1 flex-col rounded-md hover:underline focus-visible:underline focus-visible:outline-none">
      <span class="truncate text-sm text-gray-800 dark:text-gray-100">{{ item.name }}</span>
      <span v-if="item.meta" class="truncate text-xs text-gray-400 dark:text-gray-500">{{ item.meta }}</span>
    </router-link>
    <span class="shrink-0 text-sm font-semibold tabular-nums" :class="valueClass">
      {{ visible ? formatSigned(item.value) : '••••••' }}
    </span>
    <button
      v-if="item.canMarkDone"
      type="button"
      class="h-8 shrink-0 rounded-lg border border-gray-300 px-2.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50 dark:border-white/[0.1] dark:text-gray-200 dark:hover:bg-white/[0.04]"
      :disabled="busy"
      @click="$emit('mark-done', item)"
    >
      {{ item.value > 0 ? 'Recebi' : 'Paguei' }}
    </button>
  </div>
</template>

<script setup lang="ts">
// Linha de lançamento/fatura do Calendário: marcador na cor da camada
// (cheio = efetivado, tracejado = pendente), nome que abre o detalhe, valor e
// efetivar.
import { computed } from 'vue';
import { formatSigned } from '@/utils/transactionDisplay';
import type { TimelineItem } from '@/composables/useFinanceTimeline';

const props = withDefaults(defineProps<{
  item: TimelineItem;
  /** Cor da camada (Contas, Cartão, Faturas). */
  color: string;
  visible: boolean;
  busy?: boolean;
  dimDone?: boolean;
}>(), {
  busy: false,
  dimDone: false,
});

defineEmits<{ 'mark-done': [item: TimelineItem] }>();

const markStyle = computed(() => (props.item.done ? { background: props.color } : { border: `2px dashed ${props.color}` }));

const valueClass = computed(() => {
  if (props.item.overdue) return 'text-red-600 dark:text-red-400';
  if (props.item.value > 0) return 'text-emerald-600 dark:text-emerald-400';
  return 'text-gray-900 dark:text-white';
});
</script>
