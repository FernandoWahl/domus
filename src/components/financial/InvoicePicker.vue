<template>
  <div ref="rootEl" class="relative">
    <!-- Campo fechado -->
    <button
      type="button"
      :disabled="disabled"
      :aria-expanded="open"
      aria-haspopup="listbox"
      class="flex h-11 w-full items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-left text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-1 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-white/90"
      @click="toggle"
    >
      <template v-if="selected">
        <span class="font-semibold">{{ monthLabel(selected) }}</span>
        <span class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold" :class="statusClass(selected)">{{ statusLabel(selected) }}</span>
        <span class="min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">{{ selectedMeta }}</span>
      </template>
      <span v-else class="text-gray-400 dark:text-gray-500">{{ placeholder }}</span>
      <svg class="ml-auto h-4 w-4 shrink-0 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m6 9 6 6 6-6" /></svg>
    </button>

    <!-- Sugestão pela data da compra -->
    <p v-if="suggested && suggested.key !== modelValue" class="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-500 dark:text-gray-400">
      Pela data da compra, a fatura seria <strong class="text-gray-700 dark:text-gray-200">{{ monthLabel(suggested) }}</strong>.
      <button type="button" class="font-semibold text-brand-600 hover:underline dark:text-brand-400" @click="pick(suggested)">Usar essa</button>
    </p>

    <!-- Painel -->
    <div
      v-if="open"
      class="absolute z-50 mt-1 w-full min-w-[280px] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800"
      @keydown.esc.stop.prevent="close"
    >
      <div class="space-y-2 border-b border-gray-100 p-2 dark:border-gray-700">
        <label class="relative block">
          <span class="sr-only">Buscar fatura</span>
          <svg class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input
            ref="searchEl"
            v-model="query"
            type="text"
            autocomplete="off"
            placeholder="Mês, ano, 10/2026, fechada…"
            class="h-10 w-full rounded-lg border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            @keydown.enter.prevent="pickFirst"
          />
        </label>
        <div class="flex gap-1.5" role="group" aria-label="Filtrar faturas">
          <button
            v-for="f in FILTERS"
            :key="f.value"
            type="button"
            :aria-pressed="filter === f.value"
            class="h-8 rounded-full px-3 text-xs font-medium transition-colors"
            :class="filter === f.value ? 'bg-brand-500 text-gray-900' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-white/5 dark:text-gray-300 dark:hover:bg-white/10'"
            @click="filter = f.value"
          >{{ f.label }}</button>
        </div>
      </div>

      <div class="max-h-72 overflow-y-auto py-1" role="listbox" :aria-label="'Faturas'">
        <template v-for="group in groups" :key="group.id">
          <p class="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">{{ group.label }}</p>
          <button
            v-for="o in group.options"
            :key="o.key"
            type="button"
            role="option"
            :aria-selected="o.key === modelValue"
            class="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
            :class="[o.key === modelValue ? 'bg-brand-500/10' : '', isDimmed(o) ? 'opacity-60' : '']"
            @click="pick(o)"
          >
            <span class="min-w-0 flex-1">
              <span class="flex flex-wrap items-center gap-1.5">
                <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ monthLabel(o) }}</span>
                <span class="rounded-full px-1.5 py-0.5 text-[10px] font-semibold" :class="statusClass(o)">{{ statusLabel(o) }}</span>
                <span v-if="o.key === suggestedKey" class="rounded-full bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">desta compra</span>
              </span>
              <span class="block truncate text-xs text-gray-500 dark:text-gray-400">{{ periodLabel(o) || (o.id ? '' : 'será criada ao salvar') }}</span>
            </span>
            <span v-if="o.id" class="shrink-0 text-right">
              <span class="block text-sm font-medium tabular-nums text-gray-800 dark:text-gray-100">{{ amount(o.total_amount) }}</span>
              <span class="block text-[11px] text-gray-500 dark:text-gray-400">{{ o.count }} {{ o.count === 1 ? 'lançamento' : 'lançamentos' }}</span>
            </span>
            <svg v-if="o.key === modelValue" class="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7" /></svg>
          </button>
        </template>
        <p v-if="!groups.length" class="px-3 py-4 text-center text-sm text-gray-500 dark:text-gray-400">Nenhuma fatura encontrada</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Seletor de fatura do lançamento de cartão (CardTransactionModal): busca,
// atalhos (atual/próximas/anteriores), grupos, período de fechamento e
// vencimento, total e quantidade de lançamentos, e a sugestão da fatura que
// corresponde à data da compra. Lógica pura em utils/invoicePicker.ts.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import {
  groupInvoiceOptions,
  monthLabel,
  periodLabel,
  statusLabel,
  type InvoiceFilter,
  type InvoicePickerOption,
} from '@/utils/invoicePicker';

const props = withDefaults(defineProps<{
  modelValue: string;
  options: InvoicePickerOption[];
  currentKey?: string | null;
  suggestedKey?: string | null;
  disabled?: boolean;
  placeholder?: string;
}>(), {
  currentKey: null,
  suggestedKey: null,
  disabled: false,
  placeholder: 'Selecione a fatura',
});

const emit = defineEmits<{ 'update:modelValue': [key: string] }>();

const FILTERS: { value: InvoiceFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'current', label: 'Atual' },
  { value: 'next', label: 'Próximas' },
  { value: 'past', label: 'Anteriores' },
];

const { showBalances } = useBalanceVisibility();
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const amount = (value: number | null) => (showBalances.value ? BRL.format(Number(value) || 0) : '••••••');

const open = ref(false);
const query = ref('');
const filter = ref<InvoiceFilter>('all');
const rootEl = ref<HTMLElement | null>(null);
const searchEl = ref<HTMLInputElement | null>(null);

const selected = computed(() => props.options.find((o) => o.key === props.modelValue) ?? null);
const suggested = computed(() => (props.suggestedKey ? props.options.find((o) => o.key === props.suggestedKey) ?? null : null));
const groups = computed(() => groupInvoiceOptions(props.options, props.currentKey, filter.value, query.value));

const selectedMeta = computed(() => {
  const o = selected.value;
  if (!o) return '';
  const parts = [o.due_date ? `vence ${o.due_date.slice(8, 10)}/${o.due_date.slice(5, 7)}` : '', o.id ? amount(o.total_amount) : 'será criada'];
  return parts.filter(Boolean).join(' · ');
});

const statusClass = (o: InvoicePickerOption) => {
  if (!o.id) return 'bg-blue-500/15 text-blue-700 dark:text-blue-300';
  if (o.status === 'closed') return 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
  if (o.status === 'paid') return 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300';
  return 'bg-success-500/15 text-success-700 dark:text-success-400';
};
const isDimmed = (o: InvoicePickerOption) => !!o.id && (o.status === 'closed' || o.status === 'paid');

const onDocumentPointer = (e: PointerEvent) => {
  if (rootEl.value && !rootEl.value.contains(e.target as Node)) close();
};

async function toggle() {
  if (open.value) return close();
  open.value = true;
  query.value = '';
  filter.value = 'all';
  document.addEventListener('pointerdown', onDocumentPointer);
  await nextTick();
  searchEl.value?.focus();
}

function close() {
  open.value = false;
  document.removeEventListener('pointerdown', onDocumentPointer);
}

function pick(o: InvoicePickerOption) {
  emit('update:modelValue', o.key);
  close();
}

function pickFirst() {
  const first = groups.value[0]?.options[0];
  if (first) pick(first);
}

watch(() => props.disabled, (d) => { if (d) close(); });
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointer));
</script>
