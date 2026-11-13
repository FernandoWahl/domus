<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="A receber">
      <template #actions>
        <PageAddButton v-role="'finance'" label="Novo a receber" @click="openCreate" />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <div class="space-y-5">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Compras suas que outra pessoa devolve. Cada recebimento entra como Reembolso na conta, ligado às parcelas.
        </p>

        <LoadingSpinner v-if="loading" />

        <EmptyState
          v-else-if="!items.length"
          title="Nada a receber"
          description="Use Novo a receber numa compra que alguém vai devolver (ex.: uma parcela que outra pessoa paga todo mês)."
        />

        <template v-else>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Falta receber</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(totals.remaining) }}</p>
            </div>
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Atrasado</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums" :class="totals.overdue > 0.005 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'">{{ formatBRL(totals.overdue) }}</p>
            </div>
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Pessoas</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{{ totals.people }}</p>
            </div>
          </div>

          <EmptyState
            v-if="!openItems.length"
            icon="fa-check-circle"
            title="Tudo recebido por aqui"
            description="Não há valores em aberto no momento."
          />

          <article
            v-for="item in openItems"
            :key="item.id"
            class="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900"
          >
            <div class="flex items-start gap-3">
              <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-lg font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">{{ item.person.charAt(0).toUpperCase() }}</span>
              <div class="min-w-0 flex-1">
                <p class="text-base font-semibold text-gray-900 dark:text-white">{{ item.person }}</p>
                <p class="truncate text-sm text-gray-500 dark:text-gray-400">{{ item.subtitle }}</p>
              </div>
              <div class="text-right">
                <p class="text-lg font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(item.total) }}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400">falta {{ formatBRL(item.remaining) }}</p>
              </div>
            </div>

            <div class="space-y-1.5">
              <div class="h-2.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800" role="img" :aria-label="`${item.pct}% recebido`">
                <div class="h-full rounded-full bg-emerald-500" :style="{ width: `${item.pct}%` }"></div>
              </div>
              <div class="flex flex-wrap justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span>
                  <template v-if="item.schedule.length">{{ item.coveredCount }} de {{ item.schedule.length }} parcelas recebidas · </template>
                  {{ formatBRL(item.received) }} recebido
                </span>
                <span v-if="item.overdueCount" class="text-red-600 dark:text-red-400">{{ item.overdueCount }} {{ item.overdueCount === 1 ? 'vencida' : 'vencidas' }} · {{ formatBRL(item.overdue) }}</span>
                <span v-else-if="item.next">próxima {{ formatBRL(item.next.amount) }} em {{ formatDateBR(item.next.due) }}</span>
              </div>
            </div>

            <div v-if="item.visibleSchedule.length" class="divide-y divide-gray-100 text-sm dark:divide-gray-800">
              <div
                v-for="row in item.visibleSchedule"
                :key="row.number"
                class="grid grid-cols-[3.5rem_1fr_auto_6.5rem] items-center gap-3 py-2"
              >
                <span class="text-gray-600 dark:text-gray-300">{{ row.number }}/{{ row.total }}</span>
                <span class="text-gray-500 dark:text-gray-400">{{ row.label }}</span>
                <span class="tabular-nums text-gray-900 dark:text-white">{{ formatBRL(row.amount) }}</span>
                <span class="text-right text-xs" :class="row.status === 'overdue' ? 'text-red-600 dark:text-red-400' : row.status === 'paid' ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'">{{ STATUS_LABELS[row.status] }}</span>
              </div>
            </div>

            <div class="flex flex-wrap gap-2">
              <Button v-role="'finance'" size="sm" variant="primary" icon="pay" :disabled="item.remaining <= 0.005" :on-click="() => openPayment(item)">Registrar recebimento</Button>
              <router-link
                v-if="item.recurrenceId"
                :to="`/transactions/series/${item.recurrenceId}`"
                class="inline-flex h-11 items-center rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >Ver série</router-link>
              <button
                v-role="'finance'"
                type="button"
                class="ml-auto inline-flex h-11 items-center rounded-lg px-3 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                @click="toDelete = item"
              >Excluir</button>
            </div>
          </article>

          <!-- Histórico de itens 100% recebidos -->
          <div v-if="completedItems.length" class="pt-2">
            <button
              type="button"
              :aria-expanded="showCompleted"
              class="inline-flex h-10 items-center gap-2 rounded-lg border border-gray-300 px-3.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              @click="showCompleted = !showCompleted"
            >
              <span>{{ showCompleted ? 'Ocultar já recebidos' : 'Mostrar já recebidos' }} ({{ completedItems.length }})</span>
            </button>

            <div v-if="showCompleted" class="mt-4 space-y-4">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Histórico — Já recebidos</h3>
              <article
                v-for="item in completedItems"
                :key="item.id"
                class="space-y-4 rounded-2xl border border-gray-200 bg-white/70 p-5 opacity-85 dark:border-gray-800 dark:bg-gray-900/70"
              >
                <div class="flex items-start gap-3">
                  <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-lg font-bold text-emerald-700 dark:text-emerald-300" aria-hidden="true">{{ item.person.charAt(0).toUpperCase() }}</span>
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <p class="text-base font-semibold text-gray-900 dark:text-white">{{ item.person }}</p>
                      <span class="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">100% recebido</span>
                    </div>
                    <p class="truncate text-sm text-gray-500 dark:text-gray-400">{{ item.subtitle }}</p>
                  </div>
                  <div class="text-right">
                    <p class="text-lg font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(item.total) }}</p>
                    <p class="text-xs text-emerald-600 dark:text-emerald-400">{{ formatBRL(item.received) }} recebido</p>
                  </div>
                </div>

                <div class="space-y-1.5">
                  <div class="h-2.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800" role="img" aria-label="100% recebido">
                    <div class="h-full rounded-full bg-emerald-500" style="width: 100%"></div>
                  </div>
                  <div class="flex flex-wrap justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                    <span>
                      <template v-if="item.schedule.length">{{ item.coveredCount }} de {{ item.schedule.length }} parcelas recebidas · </template>
                      {{ formatBRL(item.received) }} recebido
                    </span>
                    <span v-if="item.lastReceivedAt">último recebimento em {{ formatDateBR(item.lastReceivedAt) }}</span>
                  </div>
                </div>

                <div class="flex flex-wrap gap-2">
                  <router-link
                    v-if="item.recurrenceId"
                    :to="`/transactions/series/${item.recurrenceId}`"
                    class="inline-flex h-11 items-center rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  >Ver série</router-link>
                  <button
                    v-role="'finance'"
                    type="button"
                    class="ml-auto inline-flex h-11 items-center rounded-lg px-3 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                    @click="toDelete = item"
                  >Excluir</button>
                </div>
              </article>
            </div>
          </div>
        </template>
      </div>
    </PageCard>

    <!-- Novo a receber -->
    <BaseModal :show="createOpen" size="sm" title="Novo a receber" :footer-close="false" @close="createOpen = false">
      <form id="receivable-form" class="space-y-4" @submit.prevent="saveReceivable">
        <div>
          <label for="rv-person" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Quem vai devolver</label>
          <input id="rv-person" v-model="form.person" list="rv-people" required class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white" />
          <datalist id="rv-people"><option v-for="p in knownPeople" :key="p" :value="p"></option></datalist>
        </div>
        <div>
          <label for="rv-description" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">O que é</label>
          <input id="rv-description" v-model="form.description" placeholder="Ex.: celular" class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white" />
        </div>
        <div>
          <label for="rv-series" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Compra parcelada (opcional)</label>
          <select id="rv-series" v-model="form.recurrenceId" class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white" @change="fillTotalFromSeries">
            <option value="">Nenhuma — só um valor</option>
            <option v-for="s in seriesOptions" :key="s.id" :value="s.id">{{ s.label }}</option>
          </select>
        </div>
        <div>
          <label for="rv-total" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Total a receber</label>
          <CurrencyInput v-model="form.total" required aria-label="Total a receber" />
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button variant="outline" size="sm" icon="cancel" :on-click="() => (createOpen = false)">Cancelar</Button>
          <Button variant="primary" size="sm" icon="save" type="submit" form="receivable-form" :disabled="saving">Salvar</Button>
        </div>
      </template>
    </BaseModal>

    <!-- Registrar recebimento -->
    <BaseModal :show="!!paying" size="sm" title="Registrar recebimento" :footer-close="false" @close="paying = null">
      <form v-if="paying" id="payment-form" class="space-y-4" @submit.prevent="savePayment">
        <p class="text-sm text-gray-500 dark:text-gray-400">{{ paying.person }} · {{ paying.subtitle }}</p>
        <div>
          <label for="pay-amount" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Valor recebido</label>
          <CurrencyInput v-model="payment.amount" required aria-label="Valor recebido" />
          <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ paymentHint }}</p>
        </div>
        <div>
          <label for="pay-account" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Em qual conta</label>
          <select id="pay-account" v-model="payment.accountId" required class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
            <option v-for="a in accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </div>
        <div>
          <label for="pay-date" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Data</label>
          <DateInput v-model="payment.date" />
        </div>
        <p class="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800/60 dark:text-gray-300">Entra como receita em Transferência › Reembolso, já efetivada.</p>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button variant="outline" size="sm" icon="cancel" :on-click="() => (paying = null)">Cancelar</Button>
          <Button variant="primary" size="sm" icon="save" type="submit" form="payment-form" :disabled="saving">Registrar</Button>
        </div>
      </template>
    </BaseModal>

    <ConfirmModal
      :show="!!toDelete"
      title="Excluir a receber"
      :message="toDelete ? `Excluir o a receber de ${toDelete.person}? Os recebimentos já lançados continuam na conta.` : ''"
      :loading="saving"
      @confirm="deleteReceivable"
      @cancel="toDelete = null"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// A receber (docs: plano de melhorias): compras que alguém devolve. Cada
// a-receber aponta para uma série parcelada (ou só tem um total); os
// recebimentos são receitas "Reembolso" ligadas em receivable_payments
// (register_receivable_payment). Parcela coberta = recebido acumulado ≥
// soma das parcelas até ela; vencida = não coberta com vencimento passado.
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateInput from '@/components/ui/DateInput.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import { formatDateBR } from '@/utils/recurrence';

type ScheduleStatus = 'paid' | 'overdue' | 'upcoming';
const STATUS_LABELS: Record<ScheduleStatus, string> = { paid: 'recebida', overdue: 'vencida', upcoming: 'a vencer' };
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

interface ReceivableRow {
  id: string;
  person: string;
  description: string | null;
  recurrence_id: string | null;
  total_amount: number;
  receivable_payments: { amount: number; received_at: string }[];
}

interface OccurrenceRow {
  recurrence_id: string;
  installment_number: number;
  installment_total: number | null;
  amount: number;
  date: string;
  due_date: string | null;
  invoices: { month: number; year: number; due_date: string } | null;
}

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const loading = ref(true);
const saving = ref(false);
const showCompleted = ref(false);
const receivables = ref<ReceivableRow[]>([]);
const occurrences = ref<OccurrenceRow[]>([]);
const accounts = ref<{ id: string; name: string }[]>([]);
const seriesOptions = ref<{ id: string; label: string }[]>([]);

const todayIso = () => new Date().toLocaleDateString('sv-SE');

const load = async () => {
  if (!currentWorkspace.value) return;
  const ws = currentWorkspace.value.id;
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('receivables')
      .select('id, person, description, recurrence_id, total_amount, receivable_payments(amount, received_at)')
      .eq('workspace_id', ws)
      .is('closed_at', null)
      .order('created_at', { ascending: true });
    if (error) throw error;
    receivables.value = (data ?? []) as unknown as ReceivableRow[];

    const ids = receivables.value.map((r) => r.recurrence_id).filter((id): id is string => !!id);
    if (ids.length) {
      const { data: occ, error: occError } = await supabase
        .from('transactions')
        .select('recurrence_id, installment_number, installment_total, amount, date, due_date, invoices(month, year, due_date)')
        .in('recurrence_id', ids)
        .order('installment_number', { ascending: true });
      if (occError) throw occError;
      occurrences.value = (occ ?? []) as unknown as OccurrenceRow[];
    } else {
      occurrences.value = [];
    }
  } catch (err) {
    console.error('Erro ao carregar a receber:', err);
    showError('Não foi possível carregar o a receber.');
  } finally {
    loading.value = false;
  }
};

const loadFormOptions = async () => {
  if (!currentWorkspace.value) return;
  const ws = currentWorkspace.value.id;
  const [{ data: acc }, { data: rec }] = await Promise.all([
    supabase.from('accounts').select('id, name, is_default').eq('workspace_id', ws).eq('archived', false)
      .order('is_default', { ascending: false }).order('name'),
    supabase.from('recurrences').select('id, merchant_name, notes, amount, total_count, credit_cards(name), accounts!recurrences_account_id_fkey(name)')
      .eq('workspace_id', ws).eq('kind', 'installment').eq('type', 'expense').order('created_at', { ascending: false }),
  ]);
  accounts.value = (acc ?? []) as { id: string; name: string }[];
  seriesOptions.value = ((rec ?? []) as unknown as { id: string; merchant_name: string | null; notes: string | null; amount: number; total_count: number; credit_cards: { name: string } | null; accounts: { name: string } | null }[])
    .map((r) => {
      const note = (r.notes ?? '').split(' · ').map((p) => p.trim()).filter((p) => p && !/^(Importado|final \d|compra em)/i.test(p)).join(' · ');
      const where = r.credit_cards?.name ?? r.accounts?.name ?? '';
      return { id: r.id, label: `${note || r.merchant_name || 'Compra'} · ${r.total_count}× ${formatBRL(r.amount)}${where ? ` · ${where}` : ''}` };
    });
};

watch(currentWorkspace, () => { load(); loadFormOptions(); }, { immediate: true });

const monthLabel = (occ: OccurrenceRow) => (occ.invoices ? `fatura ${MONTHS[occ.invoices.month - 1]}/${occ.invoices.year}` : formatDateBR(occ.date));
const dueOf = (occ: OccurrenceRow) => (occ.invoices?.due_date ?? occ.due_date ?? occ.date).slice(0, 10);

const items = computed(() => {
  const today = todayIso();
  return receivables.value.map((r) => {
    const received = r.receivable_payments.reduce((sum, p) => sum + Number(p.amount), 0);
    const total = Number(r.total_amount);
    let cumulative = 0;
    const schedule = occurrences.value
      .filter((o) => o.recurrence_id === r.recurrence_id)
      .map((o) => {
        cumulative += Number(o.amount);
        const due = dueOf(o);
        const status: ScheduleStatus = cumulative <= received + 0.005 ? 'paid' : due < today ? 'overdue' : 'upcoming';
        return { number: o.installment_number, total: o.installment_total, amount: Number(o.amount), due, label: monthLabel(o), status, cumulative };
      });
    const overdueRows = schedule.filter((s) => s.status === 'overdue');
    // Vencido = o que já venceu menos o que foi recebido (parcela paga em parte conta pelo resto).
    const dueSoFar = overdueRows.length ? overdueRows[overdueRows.length - 1].cumulative : 0;
    const overdue = Math.max(0, Math.round((dueSoFar - received) * 100) / 100);
    const next = schedule.find((s) => s.status === 'upcoming') ?? null;
    const firstOpen = schedule.findIndex((s) => s.status !== 'paid');
    const visibleSchedule = firstOpen < 0 ? schedule.slice(-2) : schedule.slice(Math.max(0, firstOpen - 1), firstOpen + 4);
    const remaining = Math.max(0, Math.round((total - received) * 100) / 100);
    const lastReceivedAt = r.receivable_payments
      .map((p) => p.received_at?.slice(0, 10))
      .filter((d): d is string => !!d)
      .sort()
      .pop() ?? null;
    return {
      id: r.id,
      person: r.person,
      recurrenceId: r.recurrence_id,
      subtitle: r.description || (r.recurrence_id ? 'Compra parcelada' : 'Valor a receber'),
      total,
      received,
      remaining,
      pct: total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0,
      schedule,
      visibleSchedule,
      coveredCount: schedule.filter((s) => s.status === 'paid').length,
      overdueCount: overdueRows.length,
      overdue,
      next,
      lastReceivedAt,
    };
  });
});

const openItems = computed(() => items.value.filter((i) => i.remaining > 0.005));
const completedItems = computed(() => items.value.filter((i) => i.remaining <= 0.005));

const totals = computed(() => ({
  remaining: openItems.value.reduce((sum, i) => sum + i.remaining, 0),
  overdue: openItems.value.reduce((sum, i) => sum + i.overdue, 0),
  people: new Set(openItems.value.map((i) => i.person.trim().toLowerCase())).size,
}));

const knownPeople = computed(() => [...new Set(receivables.value.map((r) => r.person))]);

// ─── Novo a receber ─────────────────────────────────────────────────────────
const createOpen = ref(false);
const form = ref({ person: '', description: '', recurrenceId: '', total: 0 });

const openCreate = () => {
  form.value = { person: '', description: '', recurrenceId: '', total: 0 };
  createOpen.value = true;
};

// Total = soma das parcelas da série que estão no Domus.
const fillTotalFromSeries = async () => {
  if (!form.value.recurrenceId) return;
  const { data, error } = await supabase.from('transactions').select('amount').eq('recurrence_id', form.value.recurrenceId);
  if (error) {
    console.error('Erro ao somar a série:', error.message);
    return;
  }
  form.value.total = Math.round((data ?? []).reduce((sum, t) => sum + Number(t.amount), 0) * 100) / 100;
};

const saveReceivable = async () => {
  if (!currentWorkspace.value || !form.value.person.trim() || !(form.value.total > 0)) return;
  saving.value = true;
  try {
    const { error } = await supabase.from('receivables').insert({
      workspace_id: currentWorkspace.value.id,
      person: form.value.person.trim(),
      description: form.value.description.trim() || null,
      recurrence_id: form.value.recurrenceId || null,
      total_amount: form.value.total,
    });
    if (error) throw error;
    success('A receber criado.');
    createOpen.value = false;
    await load();
  } catch (err) {
    console.error('Erro ao criar a receber:', err);
    showError('Não foi possível criar o a receber.');
  } finally {
    saving.value = false;
  }
};

// ─── Registrar recebimento ──────────────────────────────────────────────────
type Item = (typeof items.value)[number];
const paying = ref<Item | null>(null);
const payment = ref({ amount: 0, accountId: '', date: todayIso() });

const openPayment = (item: Item) => {
  // Sugere o que está vencido; sem nada vencido, a próxima parcela (ou o que falta).
  const suggested = item.overdue > 0 ? item.overdue : (item.next ? item.next.amount : item.remaining);
  payment.value = { amount: Math.min(suggested, item.remaining), accountId: accounts.value[0]?.id ?? '', date: todayIso() };
  paying.value = item;
};

const paymentHint = computed(() => {
  const item = paying.value;
  if (!item) return '';
  return item.overdue > 0 ? `Vencido: ${formatBRL(item.overdue)} · falta no total ${formatBRL(item.remaining)}` : `Falta no total ${formatBRL(item.remaining)}`;
});

const savePayment = async () => {
  const item = paying.value;
  if (!item || !(payment.value.amount > 0) || !payment.value.accountId) return;
  saving.value = true;
  try {
    const { error } = await supabase.rpc('register_receivable_payment', {
      p_receivable_id: item.id,
      p_account_id: payment.value.accountId,
      p_amount: payment.value.amount,
      p_date: payment.value.date,
    });
    if (error) throw error;
    success(`Recebimento de ${formatBRL(payment.value.amount)} registrado.`);
    paying.value = null;
    await load();
  } catch (err) {
    console.error('Erro ao registrar recebimento:', err);
    showError('Não foi possível registrar o recebimento.');
  } finally {
    saving.value = false;
  }
};

// ─── Excluir ────────────────────────────────────────────────────────────────
const toDelete = ref<Item | null>(null);
const deleteReceivable = async () => {
  const item = toDelete.value;
  if (!item) return;
  saving.value = true;
  try {
    const { error } = await supabase.from('receivables').delete().eq('id', item.id);
    if (error) throw error;
    success('A receber excluído.');
    toDelete.value = null;
    await load();
  } catch (err) {
    console.error('Erro ao excluir a receber:', err);
    showError('Não foi possível excluir.');
  } finally {
    saving.value = false;
  }
};
</script>
