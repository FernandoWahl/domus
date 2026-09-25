<template>
  <button
    type="button"
    class="flex w-full items-center gap-2.5 rounded-md py-1.5 text-left transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:bg-white/[0.03]"
    @click="$emit('open', occurrence)"
  >
    <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: color }" aria-hidden="true"></span>
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm text-gray-800 dark:text-gray-100">{{ occurrence.event.title }}</span>
      <span class="truncate text-xs text-gray-400 dark:text-gray-500">{{ meta }}</span>
    </span>
    <span v-if="occurrence.event.transaction_id" class="shrink-0 rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500 dark:bg-white/[0.06] dark:text-gray-400">com custo</span>
  </button>
</template>

<script setup lang="ts">
// Linha de evento (Agenda, painel do dia, Semana no celular): bolinha na cor
// da agenda, título, hora · agenda · local.
import { computed } from 'vue';
import { timeLabel, type EventOccurrence } from '@/utils/calendarEvents';

const props = defineProps<{
  occurrence: EventOccurrence;
  color: string;
  calendarName: string;
}>();

defineEmits<{ open: [occurrence: EventOccurrence] }>();

const meta = computed(() => {
  const e = props.occurrence.event;
  const parts = [timeLabel(e), props.calendarName, e.location];
  if (e.repeat !== 'none') parts.push('repete');
  return parts.filter(Boolean).join(' · ');
});
</script>
