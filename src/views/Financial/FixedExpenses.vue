<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Gastos fixos" />
    <PageCard bare>
      <div class="space-y-5">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-center gap-2">
            <button type="button" class="h-9 w-9 rounded-full border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800" :disabled="!canGoPrev" aria-label="Mês anterior" @click="shiftMonth(-1)">‹</button>
            <span class="min-w-[9rem] text-center text-base font-semibold capitalize text-gray-900 dark:text-white">{{ monthTitle }}</span>
            <button type="button" class="h-9 w-9 rounded-full border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800" :disabled="!canGoNext" aria-label="Próximo mês" @click="shiftMonth(1)">›</button>
            <span v-if="report" class="ml-1 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">{{ originLabel }}</span>
          </div>
          <button
            v-if="canWrite && selectedMonth === currentMonth"
            type="button"
            class="h-9 rounded-full bg-brand-500 px-4 text-sm font-semibold text-gray-900 hover:bg-brand-600 disabled:opacity-60"
            :disabled="generating"
            @click="generate(false)"
          >
            {{ generating ? 'Gerando…' : report ? 'Gerar de novo' : 'Gerar agora' }}
          </button>
        </div>

        <LoadingSpinner v-if="loading" />

        <template v-else>
          <EmptyState
            v-if="!report"
            title="Sem relatório neste mês"
            :description="selectedMonth === currentMonth
              ? 'O relatório sai sozinho todo dia 2. Confirme os itens abaixo e use Gerar agora para ver o deste mês.'
              : 'Nenhum relatório foi gerado neste mês.'"
          />

          <template v-else>
            <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div v-for="card in totalCards" :key="card.label" class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                <p class="text-sm text-gray-500 dark:text-gray-400">{{ card.label }}</p>
                <p class="mt-1 text-2xl font-semibold tabular-nums" :class="card.accent">{{ formatBRL(card.value) }}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400">{{ card.hint }}</p>
              </div>
            </div>

            <section v-if="report.summary_md" aria-label="Resumo" class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <div class="summary-md text-sm text-gray-700 dark:text-gray-200" v-html="summaryHtml"></div>
            </section>

            <section v-if="timeline.length > 1" aria-label="Quando o valor cai" class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <h2 class="mb-3 text-sm font-semibold text-gray-900 dark:text-white">Quando o valor cai</h2>
              <div class="flex h-44 items-end gap-1.5 overflow-x-auto pb-1 sm:gap-2">
                <div v-for="p in timeline" :key="p.month" class="flex min-w-[2.75rem] flex-1 flex-col items-center gap-1" :title="`${monthShort(p.month)}: ${formatBRL(p.committed)}${p.ending.length ? ` (sai: ${p.ending.join(', ')})` : ''}`">
                  <span class="text-[10px] tabular-nums text-gray-500 dark:text-gray-400">{{ shortMoney(p.committed) }}</span>
                  <div class="w-full rounded-t-md bg-brand-500" :style="{ height: `${Math.max(3, (p.committed / maxCommitted) * 120)}px`, opacity: 0.45 + 0.55 * (p.committed / maxCommitted) }"></div>
                  <span class="text-[11px] text-gray-500 dark:text-gray-400">{{ monthShort(p.month) }}</span>
                </div>
              </div>
              <ul class="mt-3 space-y-1 text-sm text-gray-600 dark:text-gray-300">
                <li v-for="p in timeline.slice(1)" :key="p.month">
                  <span class="font-medium text-gray-900 dark:text-white">{{ monthShort(p.month) }}</span> → {{ formatBRL(p.committed) }}
                  <span class="text-gray-500 dark:text-gray-400">· sai {{ p.ending.join(', ') }}</span>
                </li>
              </ul>
            </section>

            <section aria-label="Gastos do mês" class="overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
              <table class="w-full min-w-[44rem] text-sm">
                <thead>
                  <tr class="border-b border-gray-200 text-left text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
                    <th class="px-4 py-2.5 font-medium">Item</th>
                    <th class="px-3 py-2.5 font-medium">Tipo</th>
                    <th class="px-3 py-2.5 font-medium">Onde paga</th>
                    <th class="px-3 py-2.5 text-right font-medium">Média 6 meses</th>
                    <th class="px-3 py-2.5 text-right font-medium">Valor atual</th>
                    <th class="px-4 py-2.5 font-medium">Até</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in tableRows" :key="row.key" class="border-b border-gray-100 last:border-b-0 dark:border-gray-800/60" :class="row.muted ? 'text-gray-500 dark:text-gray-400' : 'text-gray-800 dark:text-gray-200'">
                    <td class="max-w-[18rem] px-4 py-2.5">
                      <span class="block truncate font-medium" :class="row.muted ? '' : 'text-gray-900 dark:text-white'">{{ row.label }}</span>
                      <span v-if="row.detail" class="block truncate text-xs text-gray-500 dark:text-gray-400">{{ row.detail }}</span>
                    </td>
                    <td class="px-3 py-2.5"><span class="whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="TYPE_STYLE[row.type]">{{ TYPE_LABEL[row.type] }}</span></td>
                    <td class="px-3 py-2.5">{{ row.payment || '—' }}</td>
                    <td class="px-3 py-2.5 text-right tabular-nums">{{ row.avg === null ? '—' : formatBRL(row.avg) }}</td>
                    <td class="px-3 py-2.5 text-right tabular-nums" :class="row.muted ? '' : 'text-gray-900 dark:text-white'">{{ formatBRL(row.amount) }}</td>
                    <td class="whitespace-nowrap px-4 py-2.5">{{ row.until || '—' }}</td>
                  </tr>
                </tbody>
                <tfoot class="border-t border-gray-200 text-sm dark:border-gray-800">
                  <tr>
                    <td colspan="4" class="px-4 pt-3 text-gray-600 dark:text-gray-300">Comprometido (fixos + com prazo)</td>
                    <td class="px-3 pt-3 text-right font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(report.totals.committed) }}</td>
                    <td></td>
                  </tr>
                  <tr v-if="variableTotal > 0">
                    <td colspan="4" class="px-4 pt-1 text-gray-600 dark:text-gray-300">Gastos que variam (média)</td>
                    <td class="px-3 pt-1 text-right tabular-nums text-gray-900 dark:text-white">{{ formatBRL(variableTotal) }}</td>
                    <td></td>
                  </tr>
                  <tr>
                    <td colspan="4" class="px-4 pb-3 pt-1 font-semibold text-gray-900 dark:text-white">Total por mês</td>
                    <td class="px-3 pb-3 pt-1 text-right font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(report.totals.committed + variableTotal) }}</td>
                    <td class="px-4 pb-3 pt-1 text-xs text-gray-500 dark:text-gray-400">a confirmar fora</td>
                  </tr>
                </tfoot>
              </table>
            </section>
          </template>

          <!-- ─── Classificação (sempre do estado atual, não do relatório) ─── -->
          <section v-if="selectedMonth === currentMonth" aria-label="A confirmar" class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-sm font-semibold text-gray-900 dark:text-white">A confirmar <span class="font-normal text-gray-500">({{ pending.length }})</span></h2>
              <button v-if="canWrite" type="button" class="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400" @click="showManual = !showManual">
                {{ showManual ? 'Cancelar' : '+ Adicionar item' }}
              </button>
            </div>

            <form v-if="showManual && canWrite" class="mb-4 grid grid-cols-1 gap-2 rounded-xl bg-gray-50 p-3 dark:bg-gray-800/50 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]" @submit.prevent="addManual">
              <input v-model="manual.label" required placeholder="Nome (ex.: Energia)" class="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
              <input v-model.number="manual.amount" required type="number" min="0" step="0.01" placeholder="Valor/mês" class="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
              <select v-model="manual.kind" class="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white">
                <option value="fixed">Fixo</option>
                <option value="term">Com prazo</option>
              </select>
              <input v-model="manual.endsOn" :required="manual.kind === 'term'" :disabled="manual.kind !== 'term'" type="month" aria-label="Último pagamento" class="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm disabled:opacity-40 dark:border-gray-600 dark:bg-gray-800 dark:text-white" />
              <button type="submit" :disabled="saving" class="h-10 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-gray-900 disabled:opacity-60">Salvar</button>
            </form>

            <p v-if="!pending.length" class="text-sm text-gray-500 dark:text-gray-400">Nada pendente. Itens novos aparecem aqui quando o Domus detecta um gasto que se repete.</p>
            <ul v-else class="divide-y divide-gray-100 dark:divide-gray-800">
              <li v-for="c in pending" :key="keyOf(c)" class="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium text-gray-900 dark:text-white">{{ c.label }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">
                    {{ SOURCE_LABEL[c.source] }}<template v-if="c.category_name"> · {{ c.category_name }}</template>
                    · {{ formatBRL(Number(c.current_amount ?? 0)) }}<template v-if="c.avg_amount !== null && c.source === 'merchant'"> (média {{ formatBRL(Number(c.avg_amount)) }})</template>
                    <template v-if="c.kind === 'term' && c.ends_on"> · até {{ monthShort(c.ends_on) }}</template>
                  </p>
                </div>
                <div v-if="canWrite" class="flex shrink-0 gap-2">
                  <button type="button" :disabled="saving" class="h-8 rounded-full border border-emerald-500/60 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10" @click="decide(c, 'confirmed')">É fixo</button>
                  <button type="button" :disabled="saving" class="h-8 rounded-full border border-gray-300 px-3 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800" @click="decide(c, 'dismissed')">Não é</button>
                </div>
              </li>
            </ul>

            <details v-if="decided.length" class="mt-4">
              <summary class="cursor-pointer text-sm text-gray-500 dark:text-gray-400">Já classificados ({{ decided.length }})</summary>
              <ul class="mt-2 divide-y divide-gray-100 dark:divide-gray-800">
                <li v-for="c in decided" :key="keyOf(c)" class="flex items-center justify-between gap-2 py-2 text-sm">
                  <span class="min-w-0 truncate" :class="c.status === 'dismissed' ? 'text-gray-400 line-through' : 'text-gray-800 dark:text-gray-200'">
                    {{ c.item_label || c.label }} · {{ formatBRL(Number(c.expected_amount ?? c.current_amount ?? 0)) }}
                  </span>
                  <button v-if="canWrite" type="button" :disabled="saving" class="shrink-0 text-xs text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-400" @click="reset(c)">Desfazer</button>
                </li>
              </ul>
            </details>

            <p v-if="changedSinceReport" class="mt-3 text-xs text-amber-600 dark:text-amber-400">Você mudou a classificação. Use “Gerar de novo” para atualizar os números do relatório.</p>
          </section>
        </template>
      </div>
    </PageCard>

    <ConfirmModal
      :show="confirmReplace"
      title="Substituir relatório"
      message="Este mês tem um relatório feito por uma IA externa (MCP). Substituir pelo relatório gerado pelo Domus?"
      confirm-label="Substituir"
      confirming-label="Gerando..."
      :loading="generating"
      @cancel="confirmReplace = false"
      @confirm="generate(true)"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Gastos fixos (Planejar): o relatório do mês gravado em
// fixed_expense_reports (cron do dia 2, "Gerar agora" ou IA externa via MCP) e
// a classificação dos candidatos (get_fixed_expense_candidates →
// fixed_expense_items). Os números do relatório são uma foto do dia em que foi
// gerado; a lista "A confirmar" é sempre o estado atual.
import { computed, reactive, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import { supabase } from '@/lib/supabase';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';

type Kind = 'fixed' | 'term';
type Source = 'subscription' | 'recurrence' | 'installment' | 'payable' | 'merchant' | 'manual';

interface ReportItem { source: Source; source_ref: string; label: string; kind: Kind; category: string | null; amount: number; avg_amount: number | null; ends_on: string | null; payment?: string | null }
interface VariableItem { category_id: string; label: string; parent: string | null; avg_amount: number; amount: number; months_seen: number }
type RowType = 'fixed' | 'term' | 'pending' | 'variable';
interface TableRow { key: string; type: RowType; label: string; detail: string | null; payment: string | null; avg: number | null; amount: number; until: string | null; muted: boolean }
interface TimelinePoint { month: string; committed: number; ending: string[] }
interface Report {
  id: string;
  month: string;
  generated_by: 'cron' | 'user' | 'mcp';
  model: string | null;
  items: ReportItem[];
  to_confirm?: ReportItem[];
  variable?: VariableItem[];
  totals: { fixed: number; term: number; committed: number; to_confirm: number; to_confirm_count: number; items_count: number; variable?: number };
  timeline: TimelinePoint[];
  summary_md: string | null;
  updated_at: string;
}
interface Candidate {
  source: Source; source_ref: string; label: string; kind: Kind; category_id: string | null; category_name: string | null;
  current_amount: number | null; avg_amount: number | null; ends_on: string | null;
  status: 'confirmed' | 'dismissed' | null; expected_amount: number | null; item_label: string | null;
}

const TYPE_LABEL: Record<RowType, string> = { fixed: 'Fixo', term: 'Com prazo', pending: 'A confirmar', variable: 'Varia todo mês' };
const TYPE_STYLE: Record<RowType, string> = {
  fixed: 'bg-brand-500/15 text-brand-700 dark:text-brand-300',
  term: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  variable: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
};
const SOURCE_LABEL: Record<Source, string> = {
  subscription: 'Assinatura', recurrence: 'Recorrência', installment: 'Parcelamento', payable: 'A pagar', merchant: 'Se repete todo mês', manual: 'Manual',
};
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const todayBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const currentMonth = `${todayBR().slice(0, 7)}-01`;
const monthShort = (date: string) => { const [y, m] = date.split('-').map(Number); return `${MONTHS_SHORT[m - 1]}/${y}`; };
const shortMoney = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)));
const keyOf = (c: { source: string; source_ref: string }) => `${c.source}|${c.source_ref}`;

const workspaceStore = useWorkspaceStore();
const { currentWorkspace, currentRole } = storeToRefs(workspaceStore);
const { success, error: showError } = useToast();

const loading = ref(true);
const generating = ref(false);
const saving = ref(false);
const reports = ref<Report[]>([]);
const candidates = ref<Candidate[]>([]);
const selectedMonth = ref(currentMonth);
const changedSinceReport = ref(false);
const showManual = ref(false);
const confirmReplace = ref(false);
const manual = reactive({ label: '', amount: null as number | null, kind: 'fixed' as Kind, endsOn: '' });

const canWrite = computed(() => !!currentRole.value && currentRole.value !== 'viewer');
const report = computed(() => reports.value.find((r) => r.month === selectedMonth.value) ?? null);
const months = computed(() => [...new Set([currentMonth, ...reports.value.map((r) => r.month)])].sort());
const canGoPrev = computed(() => months.value.indexOf(selectedMonth.value) > 0);
const canGoNext = computed(() => months.value.indexOf(selectedMonth.value) < months.value.length - 1);
const monthTitle = computed(() => { const [y, m] = selectedMonth.value.split('-').map(Number); return `${MONTHS_LONG[m - 1]} de ${y}`; });
const originLabel = computed(() => {
  const r = report.value;
  if (!r) return '';
  if (r.generated_by === 'mcp') return `IA externa${r.model ? ` · ${r.model}` : ''}`;
  return `${r.generated_by === 'cron' ? 'Automático' : 'Gerado por você'}${r.model ? ` · ${r.model.split('/').pop()}` : ''}`;
});
const timeline = computed(() => report.value?.timeline ?? []);
const maxCommitted = computed(() => Math.max(1, ...timeline.value.map((p) => p.committed)));
const summaryHtml = computed(() => DOMPurify.sanitize(marked.parse(report.value?.summary_md || '', { async: false, breaks: true }) as string));
const totalCards = computed(() => {
  const t = report.value!.totals;
  return [
    { label: 'Comprometido', value: t.committed, hint: `${t.items_count} itens`, accent: 'text-gray-900 dark:text-white' },
    { label: 'Fixos', value: t.fixed, hint: 'sem data para acabar', accent: 'text-gray-900 dark:text-white' },
    { label: 'Com prazo', value: t.term, hint: timeline.value[1] ? `cai em ${monthShort(timeline.value[1].month)}` : 'parcelas e dívidas', accent: 'text-gray-900 dark:text-white' },
    { label: 'A confirmar', value: t.to_confirm, hint: `${t.to_confirm_count} itens fora do total`, accent: 'text-amber-600 dark:text-amber-400' },
  ];
});
// Parcelas que faltam do mês do relatório até o último pagamento (inclusive).
const remaining = (month: string, endsOn: string) => {
  const [y1, m1] = month.split('-').map(Number);
  const [y2, m2] = endsOn.split('-').map(Number);
  return (y2 * 12 + m2) - (y1 * 12 + m1) + 1;
};
const variableTotal = computed(() => report.value?.totals.variable ?? 0);
// Tabela única: fixos, com prazo, a confirmar e o que varia todo mês.
const tableRows = computed<TableRow[]>(() => {
  const r = report.value;
  if (!r) return [];
  const fromItem = (i: ReportItem, type: RowType): TableRow => ({
    key: `${type}|${i.source}|${i.source_ref}`,
    type,
    label: i.label,
    detail: [i.category, type === 'term' && i.ends_on ? `faltam ${remaining(r.month, i.ends_on)}` : null].filter(Boolean).join(' · ') || null,
    payment: i.payment ?? null,
    avg: i.avg_amount ?? null,
    amount: i.amount,
    until: i.kind === 'term' && i.ends_on ? monthShort(i.ends_on) : null,
    muted: type === 'pending',
  });
  return [
    ...r.items.filter((i) => i.kind === 'fixed').map((i) => fromItem(i, 'fixed')),
    ...r.items.filter((i) => i.kind === 'term').sort((a, b) => (a.ends_on ?? '').localeCompare(b.ends_on ?? '')).map((i) => fromItem(i, 'term')),
    ...(r.to_confirm ?? []).map((i) => fromItem(i, 'pending')),
    ...(r.variable ?? []).map((v) => ({
      key: `variable|${v.category_id}`, type: 'variable' as const, label: v.label, detail: v.parent, payment: null,
      avg: v.avg_amount, amount: v.amount, until: null, muted: false,
    })),
  ];
});
const pending = computed(() => candidates.value.filter((c) => !c.status));
const decided = computed(() => candidates.value.filter((c) => !!c.status));

const shiftMonth = (delta: number) => {
  const i = months.value.indexOf(selectedMonth.value) + delta;
  if (i >= 0 && i < months.value.length) selectedMonth.value = months.value[i];
};

const loadReports = async () => {
  const { data, error } = await supabase
    .from('fixed_expense_reports')
    .select('id, month, generated_by, model, items, to_confirm, variable, totals, timeline, summary_md, updated_at')
    .eq('workspace_id', currentWorkspace.value!.id)
    .order('month', { ascending: true });
  if (error) throw error;
  reports.value = (data ?? []) as Report[];
};

const loadCandidates = async () => {
  const { data, error } = await supabase.rpc('get_fixed_expense_candidates', { p_workspace_id: currentWorkspace.value!.id, p_ref_date: currentMonth });
  if (error) throw error;
  candidates.value = (data ?? []) as Candidate[];
};

const load = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    await workspaceStore.ensureRole();
    await Promise.all([loadReports(), loadCandidates()]);
  } catch (err) {
    console.error('Erro ao carregar gastos fixos:', err);
    showError('Não foi possível carregar os gastos fixos.');
  } finally {
    loading.value = false;
  }
};
watch(currentWorkspace, load, { immediate: true });

const generate = async (force: boolean) => {
  generating.value = true;
  try {
    await callEdgeFunction('fixed-expenses-report', { workspaceId: currentWorkspace.value?.id, month: selectedMonth.value, force });
    changedSinceReport.value = false;
    confirmReplace.value = false;
    await loadReports();
    success('Relatório gerado.');
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    // Relatório feito por IA externa: só substitui com confirmação.
    if (/IA externa|MCP/i.test(message) && !force) {
      confirmReplace.value = true;
    } else {
      showError(message || 'Não foi possível gerar o relatório.');
    }
  } finally {
    generating.value = false;
  }
};

const save = async (rows: Record<string, unknown>[]) => {
  saving.value = true;
  try {
    const { error } = await supabase.from('fixed_expense_items').upsert(
      rows.map((r) => ({ ...r, workspace_id: currentWorkspace.value!.id, decided_by: 'user', updated_at: new Date().toISOString() })),
      { onConflict: 'workspace_id,source,source_ref' },
    );
    if (error) throw error;
    changedSinceReport.value = true;
    await loadCandidates();
    return true;
  } catch (err) {
    console.error('Erro ao salvar gasto fixo:', err);
    showError('Não foi possível salvar.');
    return false;
  } finally {
    saving.value = false;
  }
};

const decide = (c: Candidate, status: 'confirmed' | 'dismissed') => save([{
  source: c.source, source_ref: c.source_ref, status, label: c.label, kind: c.kind, category_id: c.category_id,
  expected_amount: null, ends_on: c.kind === 'term' ? c.ends_on : null,
}]);

const reset = async (c: Candidate) => {
  saving.value = true;
  try {
    const { error } = await supabase.from('fixed_expense_items').delete()
      .eq('workspace_id', currentWorkspace.value!.id).eq('source', c.source).eq('source_ref', c.source_ref);
    if (error) throw error;
    changedSinceReport.value = true;
    await loadCandidates();
  } catch (err) {
    console.error('Erro ao desfazer:', err);
    showError('Não foi possível desfazer.');
  } finally {
    saving.value = false;
  }
};

const addManual = async () => {
  if (!manual.label.trim() || manual.amount === null || manual.amount < 0) return;
  const ok = await save([{
    source: 'manual', source_ref: crypto.randomUUID(), status: 'confirmed', label: manual.label.trim(), kind: manual.kind,
    category_id: null, expected_amount: Math.round(manual.amount * 100) / 100,
    ends_on: manual.kind === 'term' && manual.endsOn ? `${manual.endsOn}-01` : null,
  }]);
  if (ok) {
    Object.assign(manual, { label: '', amount: null, kind: 'fixed', endsOn: '' });
    showManual.value = false;
  }
};
</script>

<style scoped>
.summary-md :deep(p) { margin: 0.25rem 0; }
.summary-md :deep(ul) { margin: 0.25rem 0; padding-left: 1.1rem; list-style: disc; }
.summary-md :deep(strong) { font-weight: 600; }
</style>
