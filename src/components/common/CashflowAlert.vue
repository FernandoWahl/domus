<template>
  <section
    v-if="projection && negativeFrom && !dismissedToday"
    aria-label="Alerta de saldo"
    class="rounded-2xl border border-red-300 bg-red-50 p-4 dark:border-red-500/40 dark:bg-red-500/10 sm:p-5"
  >
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
      <svg class="h-6 w-6 shrink-0 text-red-600 dark:text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 9v4" /><path d="M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      </svg>
      <div class="min-w-0 flex-1">
        <p class="text-base font-semibold text-gray-900 dark:text-white">{{ headline }}</p>
        <p class="text-sm text-red-700 dark:text-red-300">
          Somando todas as contas, chega a {{ formatBRL(minBalance) }} em {{ dayMonth(minDate) }}.
          Depois volta a {{ formatBRL(projection.final_balance) }} até {{ dayMonth(projection.last_day) }}.
        </p>
      </div>
      <button
        type="button"
        class="h-11 shrink-0 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-800 hover:bg-white dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
        :aria-expanded="open"
        @click="open = !open"
      >
        {{ open ? 'Fechar' : 'Ver dia a dia' }}
      </button>
      <button
        type="button"
        class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-white/60 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 dark:text-red-300 dark:hover:bg-white/10"
        aria-label="Dispensar aviso até amanhã"
        title="Dispensar até amanhã"
        @click="dismissForToday"
      >
        <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </div>

    <div v-if="open" class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div class="space-y-3">
        <svg :viewBox="`0 0 ${CHART_W} ${CHART_H}`" class="h-40 w-full" role="img" :aria-label="`Saldo somado previsto: menor valor ${formatBRL(minBalance)} em ${dayMonth(minDate)}`">
          <line x1="0" :y1="zeroY" :x2="CHART_W" :y2="zeroY" stroke="currentColor" class="text-gray-400" stroke-dasharray="4 4" />
          <rect v-if="negativeBand" :x="negativeBand.x" :y="zeroY" :width="negativeBand.w" :height="CHART_H - zeroY" class="fill-red-500/10" />
          <polyline :points="chartPoints" fill="none" stroke="currentColor" class="text-brand-500" stroke-width="2.5" />
        </svg>
        <p v-if="suggestion" class="rounded-lg bg-white px-3 py-2 text-sm text-gray-700 dark:bg-gray-900 dark:text-gray-200">
          <span class="font-semibold text-brand-600 dark:text-brand-400">Sugestão</span> · {{ suggestion }}
        </p>
        <p
          v-for="warn in accountHints"
          :key="warn.account_id"
          class="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-200"
        >
          <span class="font-semibold">Entre contas</span> · {{ warn.account }} fica em {{ formatBRL(warn.balance) }} em {{ dayMonth(warn.date) }}. Não é alerta: mova dinheiro de outra conta antes.
        </p>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-semibold text-gray-900 dark:text-white">O que mexe no saldo</p>
        <div v-for="group in eventGroups" :key="group.date" class="space-y-1">
          <div class="flex justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>{{ dayMonth(group.date) }} · {{ weekday(group.date) }}</span>
            <span :class="group.balance < 0 ? 'text-red-600 dark:text-red-400' : ''">fica em {{ formatBRL(group.balance) }}</span>
          </div>
          <div v-for="(event, idx) in group.events" :key="idx" class="flex justify-between gap-3 text-sm">
            <span class="min-w-0 truncate text-gray-800 dark:text-gray-200">{{ event.name }}</span>
            <span class="shrink-0 tabular-nums" :class="event.amount < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'">{{ event.amount > 0 ? '+' : '' }}{{ formatBRL(event.amount) }}</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
// Alerta do Início: o SALDO SOMADO das contas (fora "fora dos totais") fica
// negativo nos próximos 45 dias (get_cashflow_projection). Conta isolada
// negativa não é alerta — só dica "Entre contas". O mesmo cálculo gera a
// notificação cashflow_negative (sino, Telegram e push).
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { formatBRL } from '@/utils/currency';

interface ProjectionEvent { date: string; name: string; amount: number; kind: string; account: string | null }
interface Projection {
  today: string;
  last_day: string;
  start_balance: number;
  final_balance: number;
  min: { date: string; balance: number };
  negative_from: string | null;
  negative_to: string | null;
  days: { date: string; balance: number }[];
  events: ProjectionEvent[];
  account_warnings: { account_id: string; account: string; date: string; balance: number }[];
}

const CHART_W = 600;
const CHART_H = 160;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const projection = ref<Projection | null>(null);
const open = ref(false);

// "Dispensar": esconde o aviso pelo resto do dia e ele volta amanhã (se o
// saldo ainda for ficar negativo). Fica no aparelho, por casa — é preferência
// de leitura, não estado da conta.
const todayIso = () => new Date().toLocaleDateString('sv-SE');
const dismissKey = (workspaceId: string) => `domus_cashflow_alert_dismissed_${workspaceId}`;
const dismissedOn = ref<string | null>(null);
const dismissedToday = computed(() => dismissedOn.value === todayIso());

const loadDismissed = () => {
  const workspaceId = currentWorkspace.value?.id;
  try {
    dismissedOn.value = workspaceId ? localStorage.getItem(dismissKey(workspaceId)) : null;
  } catch {
    dismissedOn.value = null;
  }
};

const dismissForToday = () => {
  const workspaceId = currentWorkspace.value?.id;
  dismissedOn.value = todayIso();
  open.value = false;
  if (!workspaceId) return;
  try {
    localStorage.setItem(dismissKey(workspaceId), dismissedOn.value);
  } catch {
    // sem storage: o aviso some só até recarregar a página
  }
};

const load = async () => {
  if (!currentWorkspace.value) return;
  const { data, error } = await supabase.rpc('get_cashflow_projection', { p_workspace_id: currentWorkspace.value.id, p_days: 45 });
  if (error) {
    // Sem a migration aplicada, o Início segue sem o alerta.
    console.warn('Projeção de saldo indisponível:', error.message);
    projection.value = null;
    return;
  }
  projection.value = data as Projection;
};
watch(currentWorkspace, () => { loadDismissed(); void load(); }, { immediate: true });

const negativeFrom = computed(() => projection.value?.negative_from ?? null);
const minBalance = computed(() => Number(projection.value?.min.balance ?? 0));
const minDate = computed(() => projection.value?.min.date ?? '');

const dayMonth = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const weekday = (iso: string) => WEEKDAYS[new Date(`${iso}T12:00:00`).getDay()];

const headline = computed(() => {
  const p = projection.value;
  if (!p?.negative_from) return '';
  const lastDay = p.negative_to && p.negative_to !== p.last_day ? p.negative_to : null;
  if (!lastDay) return `O saldo das suas contas fica negativo a partir de ${dayMonth(p.negative_from)}`;
  if (lastDay === p.negative_from) return `O saldo das suas contas fica negativo em ${dayMonth(p.negative_from)}`;
  return `O saldo das suas contas fica negativo de ${dayMonth(p.negative_from)} a ${dayMonth(lastDay)}`;
});

// Gráfico: escala simétrica em torno do zero.
const scale = computed(() => Math.max(1, ...(projection.value?.days ?? []).map((d) => Math.abs(Number(d.balance)))));
const zeroY = computed(() => CHART_H / 2);
const xOf = (index: number, count: number) => (count <= 1 ? 0 : (index / (count - 1)) * CHART_W);
const yOf = (value: number) => zeroY.value - (value / scale.value) * (CHART_H / 2 - 6);
const chartPoints = computed(() => {
  const days = projection.value?.days ?? [];
  return days.map((d, i) => `${xOf(i, days.length).toFixed(1)},${yOf(Number(d.balance)).toFixed(1)}`).join(' ');
});
const negativeBand = computed(() => {
  const p = projection.value;
  if (!p?.negative_from) return null;
  const days = p.days;
  const start = days.findIndex((d) => d.date === p.negative_from);
  const end = days.findIndex((d) => d.date === (p.negative_to ?? p.last_day));
  if (start < 0) return null;
  const x = xOf(start, days.length);
  return { x, w: Math.max(4, xOf(end < 0 ? days.length - 1 : end, days.length) - x) };
});

// Lista: do começo até o fim do período negativo (+ a entrada que resolve).
const eventGroups = computed(() => {
  const p = projection.value;
  if (!p) return [];
  const stop = p.negative_to && p.negative_to !== p.last_day ? p.negative_to : p.min.date;
  const recovery = p.events.find((e) => e.date > stop && e.amount > 0)?.date ?? stop;
  const byDate = new Map<string, ProjectionEvent[]>();
  p.events.filter((e) => e.date <= recovery).forEach((e) => {
    const list = byDate.get(e.date) ?? [];
    list.push(e);
    byDate.set(e.date, list);
  });
  const balanceOf = new Map(p.days.map((d) => [d.date, Number(d.balance)]));
  return [...byDate.entries()].map(([date, events]) => ({ date, events, balance: balanceOf.get(date) ?? 0 }));
});

// Sugestão: a menor despesa pendente dentro do período negativo que, paga
// no dia em que volta ao positivo, cobre o buraco.
const suggestion = computed(() => {
  const p = projection.value;
  if (!p?.negative_from) return '';
  const gap = Math.abs(minBalance.value);
  const until = p.negative_to && p.negative_to !== p.last_day ? p.negative_to : null;
  if (until) {
    const candidate = p.events
      .filter((e) => e.kind === 'transaction' && e.amount < 0 && e.date >= p.negative_from! && e.date <= until && Math.abs(e.amount) >= gap)
      .sort((a, b) => Math.abs(a.amount) - Math.abs(b.amount))[0];
    const payDay = new Date(`${until}T12:00:00`);
    payDay.setDate(payDay.getDate() + 1);
    const payIso = payDay.toLocaleDateString('sv-SE');
    if (candidate) return `Pagar ${candidate.name} (${formatBRL(Math.abs(candidate.amount))}) em ${dayMonth(payIso)}, quando o saldo volta, evita o negativo.`;
  }
  return `Faltam ${formatBRL(gap)} nesse período: adie um pagamento ou traga dinheiro de fora das contas.`;
});

// Só avisos de contas diferentes do que já aparece no total.
const accountHints = computed(() => (projection.value?.account_warnings ?? []).slice(0, 3));
</script>
