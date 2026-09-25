<template>
  <div class="flex flex-col">
    <!-- Cabeçalho dos dias -->
    <div class="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-gray-200 dark:border-white/[0.07]">
      <span></span>
      <button
        v-for="day in days"
        :key="day"
        type="button"
        class="flex flex-col items-center gap-0.5 border-l border-gray-200 py-2 dark:border-white/[0.07]"
        @click="$emit('select', day)"
      >
        <span class="text-xs capitalize text-gray-500 dark:text-gray-400">{{ weekdayShort(day) }}</span>
        <span
          class="flex h-7 min-w-7 items-center justify-center rounded-full text-base font-semibold"
          :class="day === today ? 'bg-brand-500 px-1 text-gray-900' : 'text-gray-900 dark:text-white'"
        >{{ Number(day.slice(8, 10)) }}</span>
      </button>
    </div>

    <!-- Dia todo + dinheiro -->
    <div class="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-gray-300 dark:border-white/[0.12]">
      <span class="pr-1.5 pt-2 text-right text-[11px] text-gray-400 dark:text-gray-500">dia</span>
      <div v-for="day in days" :key="day" class="flex min-h-16 min-w-0 flex-col gap-1 border-l border-gray-200 p-1.5 dark:border-white/[0.07]">
        <button
          v-for="o in allDayEvents(day)"
          :key="o.key"
          type="button"
          class="truncate rounded px-1.5 py-0.5 text-left text-[11px] text-gray-800 dark:text-gray-100"
          :style="{ background: `${colorOf(o)}33` }"
          @click="$emit('open-event', o)"
        >{{ o.event.title }}</button>
        <router-link
          v-for="item in itemsByDay[day] || []"
          :key="item.key"
          :to="item.to"
          class="block rounded px-1.5 py-0.5 text-[11px] leading-tight hover:underline"
          :style="item.done
            ? { background: `${layerColors[item.layer]}29` }
            : { background: `${layerColors[item.layer]}14`, outline: `1px dashed ${layerColors[item.layer]}80`, outlineOffset: '-1px' }"
        >
          <span class="block truncate" :class="item.overdue ? 'text-red-700 dark:text-red-300' : 'text-gray-700 dark:text-gray-200'">{{ item.name }}</span>
          <span class="block tabular-nums" :class="item.value > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'">{{ visible ? formatSigned(item.value) : '•••' }}</span>
        </router-link>
        <span
          v-if="balances[day] !== undefined && balances[day] !== null"
          class="mt-auto text-[11px] tabular-nums"
          :class="[balances[day]! < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-400 dark:text-gray-500', day > today ? 'italic' : '']"
        >saldo {{ visible ? compactBRL(balances[day]!) : '•••' }}</span>
      </div>
    </div>

    <!-- Grade de horas -->
    <div ref="scroller" class="relative max-h-[34rem] overflow-y-auto">
      <div class="relative grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]" :style="{ height: `${24 * HOUR}px` }">
        <div class="relative">
          <span v-for="h in 24" :key="h" class="absolute right-1.5 -translate-y-1/2 text-[11px] text-gray-400 dark:text-gray-500" :style="{ top: `${(h - 1) * HOUR}px` }">{{ h > 1 ? `${String(h - 1).padStart(2, '0')}:00` : '' }}</span>
        </div>
        <div
          v-for="day in days"
          :key="day"
          class="relative border-l border-gray-200 dark:border-white/[0.07]"
          :style="{ backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR - 1}px, ${gridLine} ${HOUR - 1}px ${HOUR}px)` }"
          @click.self="createAt(day, $event)"
        >
          <button
            v-for="block in timedBlocks(day)"
            :key="block.o.key"
            type="button"
            class="absolute overflow-hidden rounded-md border-t-2 px-1.5 py-1 text-left text-gray-900 dark:text-gray-50"
            :style="block.style"
            @click="$emit('open-event', block.o)"
          >
            <span class="block truncate text-xs font-semibold">{{ block.o.event.title }}</span>
            <span class="block truncate text-[11px] opacity-80">{{ timeLabel(block.o.event) }}</span>
          </button>
        </div>
        <span v-if="nowTop !== null" class="pointer-events-none absolute left-12 right-0 h-0.5 bg-brand-500" :style="{ top: `${nowTop}px` }" aria-hidden="true"></span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Semana (desktop): faixa do dia (eventos de dia todo, dinheiro e saldo) e
// grade de horas com os eventos. Eventos que se sobrepõem dividem a coluna.
// Clicar num horário vazio cria evento naquela hora.
import { ref, computed, onMounted } from 'vue';
import { weekdayShort } from '@/utils/calendarDates';
import { formatSigned } from '@/utils/transactionDisplay';
import { timeLabel, type CalendarRow, type EventOccurrence } from '@/utils/calendarEvents';
import type { TimelineItem, TimelineLayer } from '@/composables/useFinanceTimeline';

const HOUR = 44;
const gridLine = 'rgba(128,128,128,0.14)';

const props = defineProps<{
  days: string[];
  itemsByDay: Record<string, TimelineItem[]>;
  eventsByDay: Record<string, EventOccurrence[]>;
  calendarsById: Record<string, CalendarRow>;
  layerColors: Record<TimelineLayer, string>;
  balances: Record<string, number | null>;
  today: string;
  visible: boolean;
}>();

const emit = defineEmits<{ select: [day: string]; 'open-event': [o: EventOccurrence]; create: [day: string, time: string] }>();

const scroller = ref<HTMLElement | null>(null);
onMounted(() => {
  if (scroller.value) scroller.value.scrollTop = 7 * HOUR;
});

const colorOf = (o: EventOccurrence) => props.calendarsById[o.event.calendar_id]?.color || '#a1a1aa';
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const allDayEvents = (day: string) => (props.eventsByDay[day] || []).filter((o) => !o.event.start_time);

// Distribui eventos sobrepostos em faixas lado a lado.
const timedBlocks = (day: string) => {
  const list = (props.eventsByDay[day] || [])
    .filter((o) => o.event.start_time)
    .map((o) => {
      const start = minutes(o.event.start_time!);
      const end = o.event.end_time ? Math.max(minutes(o.event.end_time), start + 15) : start + 60;
      return { o, start, end, lane: 0 };
    })
    .sort((a, b) => a.start - b.start);
  const laneEnds: number[] = [];
  list.forEach((b) => {
    let lane = laneEnds.findIndex((end) => end <= b.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = b.end;
    b.lane = lane;
  });
  const lanes = Math.max(1, laneEnds.length);
  return list.map((b) => {
    const color = colorOf(b.o);
    return {
      o: b.o,
      style: {
        top: `${(b.start / 60) * HOUR}px`,
        height: `${Math.max(22, ((b.end - b.start) / 60) * HOUR - 2)}px`,
        left: `calc(${(b.lane / lanes) * 100}% + 2px)`,
        width: `calc(${100 / lanes}% - 4px)`,
        background: `${color}33`,
        borderColor: color,
      },
    };
  });
};

const nowTop = computed(() => {
  if (!props.days.includes(props.today)) return null;
  const now = new Date();
  return ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR;
});

const createAt = (day: string, event: MouseEvent) => {
  const hour = Math.min(23, Math.max(0, Math.floor(event.offsetY / HOUR)));
  emit('create', day, `${String(hour).padStart(2, '0')}:00`);
};

const compactBRL = (value: number) => {
  const abs = Math.abs(value);
  const text = abs >= 1000 ? `${(abs / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : abs.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  return `${value < 0 ? '−' : ''}R$ ${text}`;
};
</script>
