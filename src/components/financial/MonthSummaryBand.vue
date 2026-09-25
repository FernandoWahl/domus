<template>
  <section
    :aria-label="`Resumo de ${monthLabel}`"
    class="border-y border-gray-200 dark:border-white/[0.07]"
  >
    <!-- Celular: 2 linhas; toque abre a divisão -->
    <button
      type="button"
      class="flex w-full flex-col gap-2.5 py-3 text-left sm:hidden"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <span class="flex w-full items-end justify-between gap-3">
        <span class="min-w-0">
          <span class="block text-xs text-gray-500 dark:text-gray-400">{{ totalLabel }}</span>
          <span class="block text-[22px] font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(summary.total) }}</span>
        </span>
        <span class="flex shrink-0 flex-col items-end gap-0.5 text-xs text-gray-500 dark:text-gray-400">
          <span v-if="delta !== null"><span class="font-semibold" :class="deltaClass">{{ deltaText }}</span> vs {{ previousMonthLabel }}</span>
          <span v-if="summary.pending > 0">{{ pendingLabel }} <strong class="text-amber-600 dark:text-amber-400">{{ formatBRL(summary.pending) }}</strong> {{ expanded ? '▴' : '▾' }}</span>
        </span>
      </span>
      <ProgressSplit :done="summary.done" :total="summary.total" class="h-1.5 w-full" />
    </button>
    <div v-if="expanded" class="pb-3 sm:hidden">
      <SliceList :slices="summary.slices" :selected="selected" :title="slicesTitle" :filterable="filterable" @toggle="(k) => emit('toggle-slice', k)" />
    </div>

    <!-- Desktop: três leituras lado a lado -->
    <div class="hidden grid-cols-[1fr_1fr_1.6fr] sm:grid">
      <div class="flex flex-col gap-1.5 py-4 pr-6">
        <span class="text-sm text-gray-500 dark:text-gray-400">{{ totalLabel }}</span>
        <span class="text-2xl font-semibold tabular-nums tracking-tight text-gray-900 dark:text-white">{{ formatBRL(summary.total) }}</span>
        <span v-if="delta !== null" class="text-xs text-gray-500 dark:text-gray-400">
          <span class="font-semibold" :class="deltaClass">{{ deltaText }}</span> vs {{ previousMonthLabel }} ({{ formatBRL(previousTotal ?? 0) }})
        </span>
        <span v-else class="text-xs text-gray-400">Sem lançamentos em {{ previousMonthLabel }} para comparar</span>
      </div>

      <div class="flex flex-col justify-center gap-2.5 border-l border-gray-200 px-6 py-4 dark:border-white/[0.07]">
        <div class="flex justify-between gap-3 text-sm text-gray-500 dark:text-gray-400">
          <span>{{ doneLabel }} <strong class="tabular-nums text-gray-900 dark:text-white">{{ formatBRL(summary.done) }}</strong></span>
          <span>{{ pendingLabel }} <strong class="tabular-nums text-amber-600 dark:text-amber-400">{{ formatBRL(summary.pending) }}</strong></span>
        </div>
        <ProgressSplit :done="summary.done" :total="summary.total" class="h-2" />
        <span class="text-xs text-gray-400">
          <template v-if="summary.pendingCount">
            {{ summary.pendingCount }} {{ summary.pendingCount === 1 ? 'pendente' : 'pendentes' }}<template v-if="summary.nextPending"> · próxima: {{ summary.nextPending.name }}, {{ shortDate(summary.nextPending.date) }}</template>
          </template>
          <template v-else>Tudo efetivado neste mês</template>
        </span>
      </div>

      <div class="flex flex-col justify-center border-l border-gray-200 py-4 pl-6 dark:border-white/[0.07]">
        <SliceList :slices="summary.slices" :selected="selected" :title="slicesTitle" :filterable="filterable" @toggle="(k) => emit('toggle-slice', k)" />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
// Resumo do mês das listagens: total (com comparação ao mês anterior),
// efetivado × pendente e a divisão por categoria (ou destino, na
// transferência). Tocar numa categoria filtra a lista (`toggle-slice`).
import { computed, defineComponent, h, ref, type PropType } from 'vue';
import { formatBRL, type MonthSummary, type SummarySlice } from '@/utils/transactionDisplay';

const props = defineProps<{
  kind: 'expense' | 'income' | 'transfer';
  summary: MonthSummary;
  previousTotal: number | null;
  monthLabel: string;
  previousMonthLabel: string;
  selected: string[];
}>();
const emit = defineEmits<{ 'toggle-slice': [key: string] }>();

const expanded = ref(false);

const LABELS = {
  expense: { total: 'Gasto em', done: 'Pago', pending: 'Falta', slices: 'Onde foi' },
  income: { total: 'Recebido em', done: 'Recebido', pending: 'A receber', slices: 'De onde veio' },
  transfer: { total: 'Movimentado em', done: 'Feitas', pending: 'Agendadas', slices: 'Para onde foi' },
};
const totalLabel = computed(() => `${LABELS[props.kind].total} ${props.monthLabel.toLowerCase()}`);
const doneLabel = computed(() => LABELS[props.kind].done);
const pendingLabel = computed(() => LABELS[props.kind].pending);
const slicesTitle = computed(() => LABELS[props.kind].slices + (filterable.value ? ' (toque para filtrar)' : ''));
const filterable = computed(() => props.kind !== 'transfer');

const delta = computed(() => {
  if (!props.previousTotal) return null;
  return Math.round(((props.summary.total - props.previousTotal) / props.previousTotal) * 100);
});
const deltaText = computed(() => {
  const d = delta.value ?? 0;
  if (d === 0) return '= 0%';
  return `${d > 0 ? '↑' : '↓'} ${Math.abs(d)}%`;
});
// Gastar mais é ruim; receber mais é bom; transferência é neutra.
const deltaClass = computed(() => {
  const d = delta.value ?? 0;
  if (d === 0 || props.kind === 'transfer') return 'text-blue-500 dark:text-blue-300';
  const good = props.kind === 'income' ? d > 0 : d < 0;
  return good ? 'text-green-600 dark:text-green-400' : 'text-red-500 dark:text-red-400';
});

const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// Barra efetivado (cheio) × pendente (hachurado).
const ProgressSplit = defineComponent({
  props: { done: { type: Number, required: true }, total: { type: Number, required: true } },
  setup(p) {
    return () => {
      const pct = p.total > 0 ? Math.min(100, (p.done / p.total) * 100) : 0;
      return h('span', { class: 'flex overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08]', role: 'img', 'aria-label': `${Math.round(pct)}% efetivado` }, [
        h('span', { class: 'bg-gray-500 dark:bg-gray-300', style: { width: `${pct}%` } }),
        h('span', {
          style: {
            width: `${100 - pct}%`,
            background: pct < 100 ? 'repeating-linear-gradient(135deg, #f59e0b 0 4px, #b45309 4px 8px)' : 'transparent',
          },
        }),
      ]);
    };
  },
});

// Barra por categoria + legenda clicável.
const SliceList = defineComponent({
  props: {
    slices: { type: Array as PropType<SummarySlice[]>, required: true },
    selected: { type: Array as PropType<string[]>, required: true },
    title: { type: String, required: true },
    filterable: { type: Boolean, default: true },
  },
  emits: ['toggle'],
  setup(p, { emit: emitSlice }) {
    return () => {
      if (!p.slices.length) return h('span', { class: 'text-sm text-gray-400' }, 'Nada lançado ainda');
      const hasSelection = p.selected.length > 0;
      return h('div', { class: 'flex flex-col gap-2.5' }, [
        h('span', { class: 'text-sm text-gray-500 dark:text-gray-400' }, p.title),
        h('span', { class: 'flex h-2 gap-0.5 overflow-hidden rounded-full' },
          p.slices.map((s) => h('span', {
            key: s.key,
            style: { width: `${s.pct}%`, background: s.color, opacity: hasSelection && !p.selected.includes(s.key) ? 0.3 : 1 },
          }))),
        h('div', { class: 'flex flex-wrap gap-1.5' },
          p.slices.map((s) => {
            const on = p.selected.includes(s.key);
            const canFilter = p.filterable && s.key !== '__other__';
            return h(canFilter ? 'button' : 'span', {
              key: s.key,
              ...(canFilter ? { type: 'button', 'aria-pressed': on, onClick: () => emitSlice('toggle', s.key) } : {}),
              class: [
                'flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs text-gray-800 transition-colors dark:text-gray-100',
                on ? 'border-brand-500 bg-brand-500/10' : 'border-gray-200 dark:border-white/[0.1]',
                canFilter ? 'hover:border-brand-500/60' : '',
                hasSelection && !on ? 'opacity-60' : '',
              ],
            }, [
              h('span', { class: 'h-2 w-2 rounded-full', style: { background: s.color } }),
              s.label,
              h('span', { class: 'text-gray-500 dark:text-gray-400' }, `${s.pct}%`),
            ]);
          })),
      ]);
    };
  },
});
</script>
