<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Objetivos" />
    <PageCard bare>
      <!-- Header -->
      <div class="mb-6 space-y-4">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Defina metas de valor com prazo e acompanhe o progresso — por conta vinculada ou por depósitos manuais.
        </p>

        <PillTabs
          v-model="statusTab"
          :options="[
            { value: 'progress', label: 'Em andamento', count: inProgressGoals.length },
            { value: 'done', label: 'Realizados', activeColor: 'text-emerald-600 dark:text-emerald-400', count: doneGoals.length },
          ]"
        />
      </div>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="filteredGoals.length === 0"
        :title="statusTab === 'progress' ? 'Nenhum objetivo em andamento' : 'Nenhum objetivo realizado ainda'"
        description='Use o botão "+" pra criar o primeiro.'
      />

      <CardGrid v-else>
        <ListCard v-for="g in filteredGoals" :key="g.id">
          <div class="flex items-start justify-between mb-3">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                :style="{ backgroundColor: (g.color || '#6b7280') + '33' }"
              >
                <VIcon :name="g.icon_slug || 'md-flag'" class="w-4.5 h-4.5" :style="{ color: g.color || '#6b7280' }" />
              </div>
              <div class="min-w-0">
                <h4 class="font-medium text-gray-900 dark:text-white truncate">{{ g.name }}</h4>
                <p class="text-xs text-gray-400 truncate">
                  {{ g.mode === 'account' ? `Conta: ${accountName(g.account_id)}` : 'Depósitos manuais' }}
                </p>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button v-if="g.mode === 'deposits'" @click="openDepositsListModal(g)" class="p-1.5 text-gray-400 hover:text-brand-500" title="Ver depósitos">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h7" /></svg>
              </button>
              <IconButton icon="edit" title="Editar" @click="openEditModal(g)" />
              <IconButton icon="delete" variant="danger" title="Excluir" @click="confirmDelete(g)" />
            </div>
          </div>

          <p v-if="g.description" class="text-xs text-gray-500 dark:text-gray-400 mb-2 truncate">{{ g.description }}</p>

          <div class="grid grid-cols-2 gap-2 text-xs mb-2">
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Atual</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(currentAmount(g)) }}</span>
            </div>
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Meta</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(g.target_amount) }}</span>
            </div>
          </div>

          <ProgressBar :value="percentage(g)" variant="binary" :complete="isDone(g)" label="Atual" />

          <p v-if="g.target_date" class="text-xs text-gray-400 mt-2">Até {{ formatShortDate(g.target_date) }}</p>
        </ListCard>
      </CardGrid>
    </PageCard>

    <!-- FAB Novo Objetivo -->
    <button
      @click="openCreateModal"
      class="fixed bottom-6 right-6 w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50 group"
      title="Novo Objetivo"
    >
      <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
      </svg>
    </button>

    <!-- Modal Criar/Editar Objetivo -->
    <BaseModal :show="modal.show" size="xl" :title="modal.isEdit ? 'Editar Objetivo' : 'Novo Objetivo'" @close="closeModal">
        <form @submit.prevent="saveGoal" class="space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 md:items-start">
            <div class="md:col-span-2">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
              <input
                v-model="modal.form.name"
                type="text"
                required
                placeholder="Ex: Viagem, Reserva de emergência..."
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Como acompanhar o progresso</label>
              <PillTabs
                v-model="modal.form.mode"
                :options="[
                  { value: 'deposits', label: 'Depósitos manuais' },
                  { value: 'account', label: 'Vincular a uma conta' },
                ]"
              />
            </div>

            <IconSelector v-model="modal.form.icon_slug" />

            <div v-if="modal.form.mode === 'account'">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta</label>
              <select
                v-model="modal.form.account_id"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              >
                <option value="" disabled>Selecione uma conta</option>
                <option v-for="acc in accounts" :key="acc.id" :value="acc.id">{{ acc.name }}</option>
              </select>
              <p class="text-xs text-gray-500 mt-1">O progresso é o saldo real dessa conta — todas as transações contam.</p>
            </div>

            <div v-else>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Saldo inicial</label>
              <CurrencyInput v-model="modal.form.initial_balance" />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cor (opcional)</label>
              <div class="flex items-center gap-3">
                <input v-model="modal.form.color" type="color" class="w-12 h-10 border border-gray-300 rounded-lg cursor-pointer dark:border-gray-600" />
                <input
                  v-model="modal.form.color"
                  type="text"
                  placeholder="#f59e0b"
                  class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Meta</label>
              <CurrencyInput v-model="modal.form.target_amount" required />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data que espera alcançar</label>
              <DateInput v-model="modal.form.target_date" />
            </div>

            <div class="md:col-span-2">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Motivação</label>
              <textarea
                v-model="modal.form.motivation"
                rows="2"
                placeholder="Por que esse objetivo importa pra você?"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              ></textarea>
            </div>
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" size="sm" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" variant="primary" size="sm" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar Objetivo') }}
            </Button>
          </div>
        </form>
    </BaseModal>

    <!-- Modal Lista de Depósitos -->
    <BaseModal :show="depositsListModal.show" size="md" @close="closeDepositsListModal">
      <template #header>
        <div class="min-w-0">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">Depósitos</h3>
          <p class="text-sm text-gray-400 truncate">{{ depositsListModal.goal?.name }}</p>
        </div>
      </template>
      <template #headerActions>
        <IconButton icon="plus" title="Novo depósito" @click="openDepositModal(depositsListModal.goal!)" />
      </template>

      <LoadingSpinner v-if="depositsListModal.loading" size="md" />

      <div v-else-if="depositsListModal.deposits.length === 0" class="text-center py-8 text-sm text-gray-500 dark:text-gray-400">
        Nenhum depósito registrado ainda.
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="d in depositsListModal.deposits"
          :key="d.id"
          class="flex items-center justify-between gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-700"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-sm font-semibold" :class="d.is_withdrawal ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'">
                {{ d.is_withdrawal ? '-' : '+' }}{{ formatCurrency(d.amount) }}
              </span>
              <span class="text-xs text-gray-400">{{ formatShortDate(d.date) }}</span>
            </div>
            <p v-if="d.notes" class="text-xs text-gray-500 dark:text-gray-400 truncate">{{ d.notes }}</p>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <IconButton icon="edit" title="Editar" @click="openEditDepositModal(depositsListModal.goal!, d)" />
            <IconButton icon="delete" variant="danger" title="Excluir" @click="confirmDeleteDeposit(d)" />
          </div>
        </div>
      </div>
    </BaseModal>

    <!-- Modal Depositar -->
    <BaseModal :show="depositModal.show" size="sm" @close="closeDepositModal">
      <template #header>
        <div class="min-w-0">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ depositModal.isEdit ? 'Editar depósito' : 'Novo depósito' }}</h3>
          <p class="text-sm text-gray-400 truncate">{{ depositModal.goal?.name }}</p>
        </div>
      </template>

      <form @submit.prevent="saveDeposit" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tipo</label>
          <PillTabs
            :model-value="depositModal.form.is_withdrawal ? 'withdrawal' : 'deposit'"
            @update:model-value="(v) => (depositModal.form.is_withdrawal = v === 'withdrawal')"
            :options="[
              { value: 'deposit', label: 'Entrada', activeColor: 'text-emerald-600' },
              { value: 'withdrawal', label: 'Saída', activeColor: 'text-red-500' },
            ]"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Valor</label>
          <CurrencyInput v-model="depositModal.form.amount" required />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data</label>
          <DateInput v-model="depositModal.form.date" />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Observação</label>
          <textarea
            v-model="depositModal.form.notes"
            rows="2"
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          ></textarea>
        </div>

        <div class="flex justify-end gap-3 pt-4">
          <Button type="button" variant="outline" size="sm" :on-click="closeDepositModal">Cancelar</Button>
          <Button type="submit" variant="primary" size="sm" :disabled="depositModal.loading">
            {{ depositModal.loading ? 'Salvando...' : 'Salvar' }}
          </Button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal Confirmação de Exclusão de Depósito -->
    <ConfirmModal
      :show="depositDeleteModal.show"
      title="Excluir Depósito"
      :loading="depositDeleteModal.loading"
      @cancel="depositDeleteModal.show = false"
      @confirm="deleteDeposit"
    >
      <template #extra>
        <p class="text-gray-700 dark:text-gray-300 mb-2">Tem certeza que deseja excluir este depósito:</p>
        <p class="font-semibold text-gray-900 dark:text-white">
          {{ depositDeleteModal.deposit?.is_withdrawal ? '-' : '+' }}{{ formatCurrency(depositDeleteModal.deposit?.amount || 0) }}
          <span class="text-sm text-gray-400 font-normal">— {{ depositDeleteModal.deposit ? formatShortDate(depositDeleteModal.deposit.date) : '' }}</span>
        </p>
      </template>
    </ConfirmModal>

    <!-- Modal Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Objetivo"
      message="Tem certeza que deseja excluir o objetivo:"
      :loading="deleteModal.loading"
      @cancel="deleteModal.show = false"
      @confirm="deleteGoal"
    >
      <template #extra>
        <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.goal?.name }}"</p>
        <p class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita — os depósitos registrados também serão apagados.</p>
      </template>
    </ConfirmModal>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import IconSelector from "@/components/common/IconSelector.vue";
import PageCard from "@/components/ui/PageCard.vue";
import PillTabs from "@/components/ui/PillTabs.vue";
import LoadingSpinner from "@/components/ui/LoadingSpinner.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import CardGrid from "@/components/ui/CardGrid.vue";
import ListCard from "@/components/ui/ListCard.vue";
import IconButton from "@/components/ui/IconButton.vue";
import ProgressBar from "@/components/ui/ProgressBar.vue";
import BaseModal from "@/components/ui/BaseModal.vue";
import ConfirmModal from "@/components/ui/ConfirmModal.vue";
import CurrencyInput from "@/components/ui/CurrencyInput.vue";
import DateInput from "@/components/ui/DateInput.vue";
import Button from "@/components/ui/Button.vue";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { storeToRefs } from "pinia";

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success, error } = useNotification();

interface Goal {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon_slug: string | null;
  mode: "account" | "deposits";
  account_id: string | null;
  initial_balance: number;
  target_amount: number;
  motivation: string | null;
  target_date: string | null;
}

interface AccountOption {
  id: string;
  name: string;
}

interface GoalDeposit {
  id: string;
  amount: number;
  is_withdrawal: boolean;
  date: string;
  notes: string | null;
}

const loading = ref(false);
const goals = ref<Goal[]>([]);
const accounts = ref<AccountOption[]>([]);
const accountBalances = ref<Record<string, number>>({});
const depositTotals = ref<Record<string, number>>({});
const statusTab = ref<"progress" | "done">("progress");

const todayIso = () => new Date().toLocaleDateString("pt-BR").split("/").reverse().join("-");

const currentAmount = (g: Goal) => {
  if (g.mode === "account") return g.account_id ? accountBalances.value[g.account_id] || 0 : 0;
  return Number(g.initial_balance || 0) + (depositTotals.value[g.id] || 0);
};

const percentage = (g: Goal) => (g.target_amount > 0 ? (currentAmount(g) / g.target_amount) * 100 : 0);
const isDone = (g: Goal) => g.target_amount > 0 && currentAmount(g) >= g.target_amount;

const inProgressGoals = computed(() => goals.value.filter(g => !isDone(g)));
const doneGoals = computed(() => goals.value.filter(g => isDone(g)));
const filteredGoals = computed(() => (statusTab.value === "progress" ? inProgressGoals.value : doneGoals.value));

const accountName = (accountId: string | null) => accounts.value.find(a => a.id === accountId)?.name || "—";

const formatCurrency = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value || 0);
const formatShortDate = (dateStr: string) => new Date(dateStr + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from("accounts").select("id, name").eq("workspace_id", currentWorkspace.value.id).eq("archived", false);
  accounts.value = data || [];
};

// Progresso do modo "conta" usa a mesma RPC do resto do app (Dashboard,
// Calendário) — saldo real da conta, sem filtro de data (todas as
// transações contam, conforme pedido).
const fetchAccountBalances = async () => {
  if (!currentWorkspace.value) return;
  const now = new Date();
  const monthDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const { data } = await supabase.rpc("get_balances_for_month", { p_month: monthDate, p_workspace_id: currentWorkspace.value.id });
  const map: Record<string, number> = {};
  (data || []).forEach((r: any) => { map[r.account_id] = Number(r.saldo_atual) || 0; });
  accountBalances.value = map;
};

const fetchDepositTotals = async (goalIds: string[]) => {
  if (!goalIds.length) { depositTotals.value = {}; return; }
  const { data } = await supabase.from("goal_deposits").select("goal_id, amount, is_withdrawal").in("goal_id", goalIds);
  const totals: Record<string, number> = {};
  (data || []).forEach((d: any) => {
    const signed = d.is_withdrawal ? -Number(d.amount) : Number(d.amount);
    totals[d.goal_id] = (totals[d.goal_id] || 0) + signed;
  });
  depositTotals.value = totals;
};

const fetchGoals = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const { data } = await supabase.from("goals").select("*").eq("workspace_id", currentWorkspace.value.id).order("created_at", { ascending: false });
    goals.value = data || [];
    const depositGoalIds = goals.value.filter(g => g.mode === "deposits").map(g => g.id);
    await Promise.all([fetchAccountBalances(), fetchDepositTotals(depositGoalIds)]);
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os objetivos.");
  } finally {
    loading.value = false;
  }
};

// Modal Criar/Editar
const emptyForm = () => ({
  name: "",
  description: "",
  color: "#f59e0b",
  icon_slug: "",
  mode: "deposits" as "account" | "deposits",
  account_id: "",
  initial_balance: 0,
  target_amount: 0,
  motivation: "",
  target_date: "",
});

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  goal: null as Goal | null,
  form: emptyForm(),
});

const openCreateModal = () => {
  modal.value = { show: true, loading: false, isEdit: false, goal: null, form: emptyForm() };
};

const openEditModal = (g: Goal) => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    goal: g,
    form: {
      name: g.name,
      description: g.description || "",
      color: g.color || "#f59e0b",
      icon_slug: g.icon_slug || "",
      mode: g.mode,
      account_id: g.account_id || "",
      initial_balance: g.initial_balance || 0,
      target_amount: g.target_amount,
      motivation: g.motivation || "",
      target_date: g.target_date || "",
    },
  };
};

const closeModal = () => { modal.value.show = false; };

const saveGoal = async () => {
  if (!currentWorkspace.value) return;
  modal.value.loading = true;
  try {
    const f = modal.value.form;
    const payload = {
      workspace_id: currentWorkspace.value.id,
      name: f.name,
      description: f.description || null,
      color: f.color || null,
      icon_slug: f.icon_slug || null,
      mode: f.mode,
      account_id: f.mode === "account" ? f.account_id || null : null,
      initial_balance: f.mode === "deposits" ? Number(f.initial_balance) || 0 : 0,
      target_amount: Number(f.target_amount),
      motivation: f.motivation || null,
      target_date: f.target_date || null,
    };

    if (modal.value.isEdit && modal.value.goal) {
      const { error: err } = await supabase.from("goals").update(payload).eq("id", modal.value.goal.id);
      if (err) throw err;
      success("Sucesso", "Objetivo atualizado.");
    } else {
      const { error: err } = await supabase.from("goals").insert(payload);
      if (err) throw err;
      success("Sucesso", "Objetivo criado.");
    }
    closeModal();
    await fetchGoals();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra salvar o objetivo.");
  } finally {
    modal.value.loading = false;
  }
};

// Modal Depositar
const depositModal = ref({
  show: false,
  loading: false,
  isEdit: false,
  depositId: null as string | null,
  goal: null as Goal | null,
  form: { amount: 0, is_withdrawal: false, date: todayIso(), notes: "" },
});

const openDepositModal = (g: Goal) => {
  depositModal.value = { show: true, loading: false, isEdit: false, depositId: null, goal: g, form: { amount: 0, is_withdrawal: false, date: todayIso(), notes: "" } };
};

const openEditDepositModal = (g: Goal, d: GoalDeposit) => {
  depositModal.value = {
    show: true,
    loading: false,
    isEdit: true,
    depositId: d.id,
    goal: g,
    form: { amount: Number(d.amount), is_withdrawal: d.is_withdrawal, date: d.date, notes: d.notes || "" },
  };
};

const closeDepositModal = () => { depositModal.value.show = false; };

// Modal Lista de Depósitos
const depositsListModal = ref({
  show: false,
  loading: false,
  goal: null as Goal | null,
  deposits: [] as GoalDeposit[],
});

const fetchGoalDeposits = async (goalId: string) => {
  depositsListModal.value.loading = true;
  try {
    const { data, error: err } = await supabase
      .from("goal_deposits")
      .select("id, amount, is_withdrawal, date, notes")
      .eq("goal_id", goalId)
      .order("date", { ascending: false });
    if (err) throw err;
    depositsListModal.value.deposits = data || [];
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os depósitos.");
  } finally {
    depositsListModal.value.loading = false;
  }
};

const openDepositsListModal = async (g: Goal) => {
  depositsListModal.value = { show: true, loading: true, goal: g, deposits: [] };
  await fetchGoalDeposits(g.id);
};

const closeDepositsListModal = () => { depositsListModal.value.show = false; };

const refreshDepositsListIfOpen = async () => {
  if (depositsListModal.value.show && depositsListModal.value.goal) {
    await fetchGoalDeposits(depositsListModal.value.goal.id);
  }
};

const saveDeposit = async () => {
  if (!currentWorkspace.value || !depositModal.value.goal) return;
  depositModal.value.loading = true;
  try {
    const f = depositModal.value.form;
    const payload = {
      amount: Number(f.amount),
      is_withdrawal: f.is_withdrawal,
      date: f.date,
      notes: f.notes || null,
    };
    if (depositModal.value.isEdit && depositModal.value.depositId) {
      const { error: err } = await supabase.from("goal_deposits").update(payload).eq("id", depositModal.value.depositId);
      if (err) throw err;
      success("Sucesso", "Depósito atualizado.");
    } else {
      const { error: err } = await supabase.from("goal_deposits").insert({
        goal_id: depositModal.value.goal.id,
        workspace_id: currentWorkspace.value.id,
        ...payload,
      });
      if (err) throw err;
      success("Sucesso", "Movimentação registrada.");
    }
    closeDepositModal();
    await fetchGoals();
    await refreshDepositsListIfOpen();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra salvar o depósito.");
  } finally {
    depositModal.value.loading = false;
  }
};

// Excluir Depósito
const depositDeleteModal = ref({ show: false, loading: false, deposit: null as GoalDeposit | null });

const confirmDeleteDeposit = (d: GoalDeposit) => { depositDeleteModal.value = { show: true, loading: false, deposit: d }; };

const deleteDeposit = async () => {
  if (!depositDeleteModal.value.deposit) return;
  depositDeleteModal.value.loading = true;
  try {
    const { error: err } = await supabase.from("goal_deposits").delete().eq("id", depositDeleteModal.value.deposit.id);
    if (err) throw err;
    success("Sucesso", "Depósito excluído.");
    depositDeleteModal.value.show = false;
    await fetchGoals();
    await refreshDepositsListIfOpen();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra excluir o depósito.");
  } finally {
    depositDeleteModal.value.loading = false;
  }
};

// Excluir
const deleteModal = ref({ show: false, loading: false, goal: null as Goal | null });

const confirmDelete = (g: Goal) => { deleteModal.value = { show: true, loading: false, goal: g }; };

const deleteGoal = async () => {
  if (!deleteModal.value.goal) return;
  deleteModal.value.loading = true;
  try {
    const { error: err } = await supabase.from("goals").delete().eq("id", deleteModal.value.goal.id);
    if (err) throw err;
    success("Sucesso", "Objetivo excluído.");
    deleteModal.value.show = false;
    await fetchGoals();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra excluir o objetivo.");
  } finally {
    deleteModal.value.loading = false;
  }
};

watch(currentWorkspace, () => {
  fetchAccounts();
  fetchGoals();
}, { immediate: true });
</script>
