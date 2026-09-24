<template>
  <div class="flex gap-2">
    <div class="flex-1 min-w-0">
      <DateInput :model-value="datePart" :disabled="disabled" @update:model-value="onDate" />
    </div>
    <div class="relative w-28 shrink-0">
      <input
        type="time"
        :value="timePart"
        :disabled="disabled"
        :aria-label="timeLabel"
        class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:[color-scheme:dark]"
        @change="onTime(($event.target as HTMLInputElement).value)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
// Data + hora em dois campos (dia no DateInput padrão, hh:mm num input
// nativo). v-model é um ISO completo (timestamptz) — usado pela Data de
// Lançamento (transactions.created_at). Datas/horas são lidas e montadas no
// fuso local do navegador.
import { computed } from 'vue';
import DateInput from '@/components/ui/DateInput.vue';

const props = withDefaults(
  defineProps<{
    modelValue: string | null | undefined;
    disabled?: boolean;
    timeLabel?: string;
  }>(),
  { disabled: false, timeLabel: 'Hora' },
);

const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const pad = (n: number) => String(n).padStart(2, '0');

const current = computed(() => {
  const parsed = props.modelValue ? new Date(props.modelValue) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
});

const datePart = computed(() => {
  const d = current.value;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
});

const timePart = computed(() => `${pad(current.value.getHours())}:${pad(current.value.getMinutes())}`);

// Monta no fuso local e devolve em ISO (UTC) — mesmo formato que o banco grava.
const compose = (date: string, time: string): string | null => {
  const composed = new Date(`${date}T${time || '00:00'}`);
  return Number.isNaN(composed.getTime()) ? null : composed.toISOString();
};

const onDate = (date: string) => {
  if (!date) return;
  const iso = compose(date, timePart.value);
  if (iso) emit('update:modelValue', iso);
};

const onTime = (time: string) => {
  if (!time) return;
  const iso = compose(datePart.value, time);
  if (iso) emit('update:modelValue', iso);
};
</script>
