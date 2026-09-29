<template>
  <!-- Navegação entre faturas (‹ Fatura Outubro 2026 ›) + atalho "Atual".
       Usado no extrato do cartão e na lista de Cartões. -->
  <div class="flex h-11 min-w-0 flex-1 items-center rounded-[10px] border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900 sm:h-10 sm:flex-none">
    <button type="button" aria-label="Fatura anterior" class="flex h-full w-11 shrink-0 items-center justify-center rounded-l-[10px] text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800 sm:w-9" @click="$emit('prev')">
      <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clip-rule="evenodd" /></svg>
    </button>
    <span class="flex h-full min-w-0 flex-1 items-center justify-center gap-1.5 px-2 text-[15px] font-semibold text-gray-900 dark:text-white sm:min-w-[180px] sm:text-sm">
      <span class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ prefix ?? 'Fatura' }}</span>
      <span class="truncate">{{ label || 'Sem fatura' }}</span>
    </span>
    <button type="button" aria-label="Próxima fatura" class="flex h-full w-11 shrink-0 items-center justify-center rounded-r-[10px] text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800 sm:w-9" @click="$emit('next')">
      <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" /></svg>
    </button>
  </div>
  <button
    v-if="showCurrent"
    type="button"
    class="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] border border-brand-500/40 bg-brand-500/10 px-3 text-sm font-semibold text-brand-600 hover:bg-brand-500/15 dark:text-brand-400 sm:h-10"
    title="Voltar pra fatura atual"
    @click="$emit('current')"
  >
    <ActionIcon name="today" size="sm" />
    Atual
  </button>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';

defineProps<{
  label: string | null;
  showCurrent?: boolean;
  // "Fatura" (padrão) ou "Mês" (cartão de benefício: mês do calendário).
  prefix?: string;
}>();

defineEmits<{ prev: []; next: []; current: [] }>();
</script>
