<template>
  <div class="flex flex-col">
    <!-- Atrasadas (só quando o período inclui hoje) -->
    <section v-if="overdue.length > 0" class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 border-b border-gray-100 py-2.5 dark:border-white/[0.06]">
      <span class="pt-1.5 text-[13px] font-semibold text-red-600 dark:text-red-400">Atrasadas</span>
      <div class="flex min-w-0 flex-col">
        <CalendarItemRow v-for="item in overdue" :key="item.key" :item="item" :color="layerColors[item.layer]" :visible="visible" :busy="busyId === item.txId" @mark-done="$emit('mark-done', $event)" />
      </div>
    </section>

    <section
      v-for="day in shownDays"
      :key="day"
      class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 border-b border-gray-100 py-2.5 dark:border-white/[0.06]"
      :aria-label="dayMonthLong(day)"
    >
      <button type="button" class="flex flex-col items-start gap-0.5 self-start text-left" @click="$emit('select', day)">
        <span class="text-[15px] font-semibold" :class="day === today ? 'text-brand-600 dark:text-brand-400' : 'text-gray-900 dark:text-white'">
          {{ day === today ? 'Hoje' : Number(day.slice(8, 10)) }}
        </span>
        <span class="text-xs capitalize text-gray-400 dark:text-gray-500">{{ weekdayShort(day) }}{{ day === today ? ` ${Number(day.slice(8, 10))}` : '' }}</span>
      </button>
      <div class="flex min-w-0 flex-col">
        <CalendarEventItem
          v-for="occurrence in eventsByDay[day] || []"
          :key="occurrence.key"
          :occurrence="occurrence"
          :color="calendarsById[occurrence.event.calendar_id]?.color || '#a1a1aa'"
          :calendar-name="calendarsById[occurrence.event.calendar_id]?.name || ''"
          @open="$emit('open-event', $event)"
        />
        <CalendarItemRow v-for="item in itemsByDay[day] || []" :key="item.key" :item="item" :color="layerColors[item.layer]" :visible="visible" :busy="busyId === item.txId" @mark-done="$emit('mark-done', $event)" />
        <span v-if="isEmpty(day)" class="py-1.5 text-xs text-gray-400 dark:text-gray-500">Nada</span>
        <span
          v-if="balances[day] !== undefined && balances[day] !== null && (itemsByDay[day] || []).length"
          class="pt-1 text-right text-[11px] tabular-nums"
          :class="[balances[day]! < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-400 dark:text-gray-500', day > today ? 'italic' : '']"
        >saldo {{ visible ? formatBRL(balances[day]!) : '••••••' }}</span>
      </div>
    </section>

    <p v-if="shownDays.length === 0 && overdue.length === 0" class="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
      Nada no período.
    </p>
  </div>
</template>

<script setup lang="ts">
// Lista por dia (Agenda; Semana no celular): eventos por hora, depois
// dinheiro, e o saldo do dia (real até hoje, previsto em itálico).
import { computed } from 'vue';
import CalendarItemRow from '@/components/calendar/CalendarItemRow.vue';
import CalendarEventItem from '@/components/calendar/CalendarEventItem.vue';
import { weekdayShort, dayMonthLong } from '@/utils/calendarDates';
import { formatBRL } from '@/utils/transactionDisplay';
import type { TimelineItem, TimelineLayer } from '@/composables/useFinanceTimeline';
import type { CalendarRow, EventOccurrence } from '@/utils/calendarEvents';

const props = withDefaults(defineProps<{
  days: string[];
  itemsByDay: Record<string, TimelineItem[]>;
  eventsByDay: Record<string, EventOccurrence[]>;
  calendarsById: Record<string, CalendarRow>;
  layerColors: Record<TimelineLayer, string>;
  balances: Record<string, number | null>;
  today: string;
  visible: boolean;
  overdue?: TimelineItem[];
  /** Mostra também os dias sem nada (Semana). */
  showEmpty?: boolean;
  busyId?: string | null;
}>(), {
  overdue: () => [],
  showEmpty: false,
  busyId: null,
});

defineEmits<{ 'mark-done': [item: TimelineItem]; select: [day: string]; 'open-event': [occurrence: EventOccurrence] }>();

const isEmpty = (day: string) => !(props.itemsByDay[day] || []).length && !(props.eventsByDay[day] || []).length;
const shownDays = computed(() => (props.showEmpty ? props.days : props.days.filter((d) => !isEmpty(d))));
</script>
