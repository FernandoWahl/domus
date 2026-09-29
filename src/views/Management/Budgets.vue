<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <MonthCarousel v-model="selectedMonth" full-width />
      <template #actions>
        <PageAddButton
          label="Novo orçamento"
          :items="[
            { label: 'Orçamento de receita', tone: 'income', action: () => openNewBudget('income') },
            { label: 'Orçamento de despesa', tone: 'expense', action: () => openNewBudget('expense') },
            { label: 'Sugerir do histórico', tone: 'neutral', action: openSuggestions },
          ]"
        />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <!-- Header -->
      <div class="mb-6 space-y-4">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Defina metas de gasto ou de recebimento e acompanhe o quanto já foi usado em cada período.
        </p>

        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <FilterPillSelector
            v-model="typeTab"
            sheet-title="Tipo de orçamento"
            :options="[
              { value: 'expense', label: 'Despesas', activeColor: 'text-red-500', count: expenseBudgets.length },
              { value: 'income', label: 'Receitas', activeColor: 'text-green-600', count: incomeBudgets.length },
            ]"
          />

          <!-- Busca à direita (mesmo padrão de Tags/Categorias/Objetivos) -->
          <div class="relative flex-1 sm:max-w-md w-full">
            <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Buscar orçamentos..."
              class="h-11 w-full pl-10 pr-10 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <button
              v-if="searchQuery"
              @click="searchQuery = ''"
              class="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              title="Limpar busca"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="visibleBudgets.length === 0"
        :title="searchQuery ? 'Nenhum orçamento encontrado' : (typeTab === 'expense' ? 'Nenhum orçamento de despesa' : 'Nenhum orçamento de receita')"
        :description="searchQuery ? 'Tente buscar por outro termo.' : 'Use o botão &quot;+&quot; pra criar o primeiro.'"
      />

      <CardGrid v-else>
        <ListCard v-for="b in visibleBudgets" :key="b.budget_id" class="cursor-pointer" @click="router.push(`/budgets/${b.budget_id}`)">
          <div class="flex items-start justify-between mb-3">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                :style="{ backgroundColor: (b.color || '#6b7280') + '33' }"
              >
                <VIcon :name="budgetIconSlug(b)" class="w-4.5 h-4.5" :style="{ color: b.color || '#6b7280' }" />
              </div>
              <div class="min-w-0">
                <h4 class="font-medium text-gray-900 dark:text-white truncate">{{ b.name }}</h4>
                <div class="flex items-center gap-1.5 text-xs text-gray-400">
                  <span>{{ periodLabels[b.period] }}</span>
                  <span class="w-1 h-1 bg-gray-300 rounded-full"></span>
                  <span>Início: {{ formatShortDate(b.period_start) }}</span>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0" @click.stop>
              <IconButton v-role="'finance'" icon="edit" title="Editar" @click="openEditModal(b)" />
              <IconButton v-role="'finance'" icon="delete" variant="danger" title="Excluir" @click="confirmDelete(b)" />
            </div>
          </div>

          <p v-if="b.income_budget_id" class="text-xs text-gray-500 dark:text-gray-400 mb-2">
            {{ b.percentage_of_income }}% de <span class="font-medium">{{ incomeBudgetName(b.income_budget_id) }}</span>
          </p>
          <p v-if="b.period !== 'monthly'" class="text-xs text-gray-400 mb-2">
            ≈ {{ formatCurrency(monthlyEquivalent(b)) }}/mês
          </p>

          <div class="grid grid-cols-3 gap-2 text-xs mb-2">
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Meta</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(b.amount_limit) }}</span>
            </div>
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">{{ b.category_type === 'income' ? 'Recebido' : 'Despesa' }}</span>
              <span class="font-semibold" :class="b.category_type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">{{ formatCurrency(b.current_spent) }}</span>
            </div>
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Saldo</span>
              <span class="font-semibold" :class="balanceColorClass(b.amount_limit - b.current_spent)">{{ formatCurrency(b.amount_limit - b.current_spent) }}</span>
            </div>
          </div>

          <ProgressBar :value="usagePercentage(b)" label="Usado" />
        </ListCard>
      </CardGrid>
    </PageCard>


    <!-- Modal Criar/Editar -->
    <BaseModal :show="modal.show" size="md" :title="modal.isEdit ? 'Editar Orçamento' : 'Novo Orçamento'" @close="closeModal" :footer-close="false">
        <form id="budget-form" @submit.prevent="saveBudget" class="space-y-4">
          <PillTabs
            full-width
            :model-value="modal.form.type"
            @update:model-value="(v) => setFormType(v as 'income' | 'expense')"
            :options="[
              { value: 'income', label: 'Receita', activeColor: 'text-green-600' },
              { value: 'expense', label: 'Despesa', activeColor: 'text-red-500' },
            ]"
          />

          <!-- Vincular a: categoria ou tag -->
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Vincular a</label>
            <PillTabs
              class="mb-3"
              :model-value="modal.form.linkMode"
              @update:model-value="(v) => setLinkMode(v as 'category' | 'tag')"
              :options="[
                { value: 'category', label: 'Categoria' },
                ...(modal.form.type === 'expense' ? [{ value: 'tag', label: 'Tag' }] : []),
              ]"
            />

            <!-- Busca de categoria -->
            <CategoryPicker
              v-if="modal.form.linkMode === 'category'"
              :model-value="modal.form.category_id"
              @update:model-value="(v) => (modal.form.category_id = v || '')"
              :categories="categories"
              :type="modal.form.type"
            />

            <!-- Tag (mesmo padrão do filtro de tags de Receitas/Despesas, só que de seleção única) -->
            <div v-else class="relative">
              <button
                type="button"
                @click="isTagPickerOpen = !isTagPickerOpen"
                class="w-full h-11 flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                :class="{ 'border-brand-500 ring-1 ring-brand-500': isTagPickerOpen }"
              >
                <svg class="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"></path></svg>
                <span v-if="selectedTag" class="px-1.5 py-0.5 rounded text-[10px] font-medium text-white" :style="{ backgroundColor: selectedTag.color || '#64748b' }">#{{ selectedTag.name }}</span>
                <span v-else class="text-gray-400">Selecione uma tag</span>
                <svg class="w-3 h-3 text-gray-400 ml-auto shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </button>

              <div v-if="isTagPickerOpen" class="absolute left-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 p-2">
                <div class="relative mb-2">
                  <input
                    v-model="tagPickerSearch"
                    type="text"
                    placeholder="Buscar tags..."
                    class="w-full pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 focus:outline-none focus:border-brand-500"
                  />
                  <svg class="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                </div>

                <div class="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
                  <div
                    v-for="tag in tags.filter(t => t.name.toLowerCase().includes(tagPickerSearch.toLowerCase()))"
                    :key="tag.id"
                    class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
                    @click="selectTag(tag)"
                  >
                    <div class="w-4 h-4 rounded-full border flex items-center justify-center shrink-0" :class="modal.form.tag_id === tag.id ? 'border-brand-500' : 'border-gray-300 dark:border-gray-600'">
                      <div v-if="modal.form.tag_id === tag.id" class="w-2 h-2 rounded-full bg-brand-500"></div>
                    </div>
                    <span class="px-1.5 py-0.5 rounded text-[10px] font-medium text-white" :style="{ backgroundColor: tag.color || '#64748b' }">#{{ tag.name }}</span>
                  </div>
                  <div v-if="tags.length === 0" class="text-xs text-gray-400 text-center py-2">Nenhuma tag encontrada</div>
                </div>
              </div>

              <div v-if="isTagPickerOpen" class="fixed inset-0 z-40" @click="isTagPickerOpen = false"></div>
            </div>
          </div>

          <!-- Período -->
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Período</label>
            <select v-model="modal.form.period" class="w-full px-3 py-2 border border-gray-300 rounded-lg dark:bg-gray-800 dark:border-gray-600 dark:text-white">
              <option value="weekly">Semanal</option>
              <option value="biweekly">Quinzenal</option>
              <option value="monthly">Mensal</option>
              <option value="semiannual">Semestral</option>
              <option value="yearly">Anual</option>
            </select>
          </div>

          <!-- Meta -->
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Meta</label>
            <PillTabs
              class="mb-2"
              :model-value="modal.form.limitMode"
              @update:model-value="(v) => (modal.form.limitMode = v)"
              :options="[
                { value: 'fixed', label: 'Valor fixo' },
                ...(modal.form.type === 'expense' ? [{ value: 'percentage', label: '% de orçamento de receita' }] : []),
              ]"
            />

            <CurrencyInput v-if="modal.form.limitMode === 'fixed'" v-model="modal.form.amount_limit" required />
            <div v-else class="space-y-3">
              <select v-model="modal.form.income_budget_id" required class="w-full px-3 py-2 border border-gray-300 rounded-lg dark:bg-gray-800 dark:border-gray-600 dark:text-white">
                <option value="" disabled>Selecione um orçamento de receita</option>
                <option v-for="opt in incomeBudgetChoices" :key="opt.id" :value="opt.id">{{ opt.name }}</option>
              </select>
              <p v-if="incomeBudgetChoices.length === 0" class="text-xs text-amber-600 dark:text-amber-400">Nenhum orçamento de receita cadastrado ainda.</p>
              <div>
                <div class="flex items-center justify-between mb-1">
                  <span class="text-xs text-gray-500 dark:text-gray-400">Percentual</span>
                  <span class="text-sm font-semibold text-gray-800 dark:text-white">{{ modal.form.percentage_of_income }}%</span>
                </div>
                <input
                  v-model.number="modal.form.percentage_of_income"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  class="w-full accent-brand-500"
                />
              </div>
            </div>
          </div>

          <!-- Cartões inclusos -->
          <div v-if="modal.form.type === 'expense'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Cartões inclusos <span class="text-xs text-gray-400 font-normal">(por padrão só conta contas bancárias)</span>
            </label>
            <div v-if="creditCards.length > 0" class="space-y-1.5 max-h-32 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-lg p-2">
              <label v-for="card in creditCards" :key="card.id" class="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" :value="card.id" v-model="modal.form.creditCardIds" />
                {{ card.name }}<span v-if="formatCardDigits(card.last_4_digits)" class="text-xs text-gray-400"> •••• {{ formatCardDigits(card.last_4_digits) }}</span>
              </label>
            </div>
            <p v-else class="text-xs text-gray-400">Nenhum cartão cadastrado.</p>
          </div>

          <ColorSwatchPicker v-model="modal.form.color" optional />

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="budget-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar Orçamento') }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <BudgetSuggestionsModal
      :show="suggestionsModal.show"
      :loading="suggestionsModal.loading"
      :months="suggestionsModal.months"
      :suggestions="suggestionsModal.suggestions"
      @close="suggestionsModal.show = false"
      @saved="fetchAll"
    />

    <!-- Modal Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Orçamento"
      :message="`Tem certeza que deseja excluir o orçamento: &quot;${deleteModal.budget?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteBudget"
    >
      <template #extra>
        <p v-if="deleteModal.dependents.length > 0" class="text-sm text-amber-600 dark:text-amber-400 mt-2">
          ⚠️ {{ deleteModal.dependents.length }} orçamento(s) usam este como referência de % de receita
          ({{ deleteModal.dependents.map((d: any) => d.name).join(', ') }}) — eles ficam sem meta definida depois de excluir.
        </p>
      </template>
    </ConfirmModal>

    <!-- Modal de Detalhes (Detalhes / Transações) -->
    <EntityDetailModal
      requires="finance"
      :show="transactionsModal.show"
      size="lg"
      :title="transactionsModal.budget?.name || ''"
      :subtitle="periodLabels[transactionsModal.budget?.period] || ''"
      :icon-slug="transactionsModal.budget ? budgetIconSlug(transactionsModal.budget) : undefined"
      :avatar-color="transactionsModal.budget?.color"
      :tabs="[
        { key: 'details', label: 'Detalhes' },
        { key: 'transactions', label: 'Transações', count: transactionsModal.transactions.length },
      ]"
      @close="router.push('/budgets')"
      @edit="transactionsModal.budget && openEditModal(transactionsModal.budget)"
      @delete="deleteFromDetail"
    >
      <template #details>
        <div class="grid grid-cols-3 gap-3 text-sm">
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Meta</span>
            <span class="font-medium text-gray-800 dark:text-white">{{ formatCurrency(transactionsModal.budget?.amount_limit || 0) }}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">{{ transactionsModal.budget?.category_type === 'income' ? 'Recebido' : 'Despesa' }}</span>
            <span
              class="font-medium"
              :class="transactionsModal.budget?.category_type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'"
            >{{ formatCurrency(transactionsModal.budget?.current_spent || 0) }}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Saldo</span>
            <span class="font-medium" :class="balanceColorClass((transactionsModal.budget?.amount_limit || 0) - (transactionsModal.budget?.current_spent || 0))">
              {{ formatCurrency((transactionsModal.budget?.amount_limit || 0) - (transactionsModal.budget?.current_spent || 0)) }}
            </span>
          </div>
        </div>
        <ProgressBar v-if="transactionsModal.budget" :value="usagePercentage(transactionsModal.budget)" label="Usado" />
        <p v-if="transactionsModal.budget?.income_budget_id" class="text-xs text-gray-500 dark:text-gray-400">
          {{ transactionsModal.budget.percentage_of_income }}% de <span class="font-medium">{{ incomeBudgetName(transactionsModal.budget.income_budget_id) }}</span>
        </p>
      </template>

      <template #chart>
        <div v-if="budgetMonthlyChartSeries[0].data.some((v: number) => v > 0)">
          <h4 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">
            {{ transactionsModal.budget?.category_type === 'income' ? 'Recebido' : 'Gasto' }} por mês (últimos 6 meses)
          </h4>
          <apexchart type="bar" height="220" :options="budgetMonthlyChartOptions" :series="budgetMonthlyChartSeries" />
        </div>
      </template>

      <template #transactions>
        <TransactionMiniList
          :transactions="transactionsModal.transactions"
          :loading="transactionsModal.loading"
          empty-message="Nenhum lançamento nesse período ainda."
          @select="openTransactionDetail"
        />
      </template>
    </EntityDetailModal>

  </AdminLayout>

  <TransactionDetailsModal
    :show="showTransactionDetail"
    :transaction="selectedTransactionDetail"
    readonly
    @close="showTransactionDetail = false"
    @toggle-done="() => transactionsModal.budget && goToTransactions(transactionsModal.budget)"
    @switch-transaction="(tx: any) => selectedTransactionDetail = tx"
  />
</template>

<script setup lang="ts">
import { formatCardDigits } from '@/utils/cardDigits';
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import ColorSwatchPicker from '@/components/common/ColorSwatchPicker.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import TransactionDetailsModal from '@/components/financial/TransactionDetailsModal.vue';
import CategoryPicker from '@/components/financial/CategoryPicker.vue';
import PageCard from '@/components/ui/PageCard.vue';
import PillTabs from '@/components/ui/PillTabs.vue';
import FilterPillSelector from '@/components/ui/FilterPillSelector.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import ListCard from '@/components/ui/ListCard.vue';
import IconButton from '@/components/ui/IconButton.vue';
import ProgressBar from '@/components/ui/ProgressBar.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import EntityDetailModal from '@/components/common/EntityDetailModal.vue';
import TransactionMiniList from '@/components/common/TransactionMiniList.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import BudgetSuggestionsModal from '@/components/budgets/BudgetSuggestionsModal.vue';
import { fetchBudgetSuggestions, type BudgetSuggestion } from '@/composables/useBudgetSuggestions';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useNotification } from '@/composables/useNotification';
import { storeToRefs } from 'pinia';

const router = useRouter();
const route = useRoute();
const currentPageTitle = ref('Orçamentos');
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success, error } = useNotification();

const periodLabels: Record<string, string> = {
  weekly: 'Semanal',
  biweekly: 'Quinzenal',
  monthly: 'Mensal',
  semiannual: 'Semestral',
  yearly: 'Anual'
};

const loading = ref(false);
const selectedMonth = ref(new Date());
const typeTab = ref<'expense' | 'income'>('expense');

const budgetsStatus = ref<any[]>([]);
const rawBudgets = ref<any[]>([]);
const categories = ref<any[]>([]);
const tags = ref<any[]>([]);
const creditCards = ref<any[]>([]);

const expenseBudgets = computed(() => budgetsStatus.value.filter(b => b.category_type !== 'income'));
const incomeBudgets = computed(() => budgetsStatus.value.filter(b => b.category_type === 'income'));
const activeBudgets = computed(() => typeTab.value === 'expense' ? expenseBudgets.value : incomeBudgets.value);

// Busca (só na lista exibida — activeBudgets continua inteiro porque a rota
// /budgets/:id procura nele). Nome da categoria/tag, período ou orçamento de
// receita vinculado.
const searchQuery = ref('');
const visibleBudgets = computed(() => {
  const term = searchQuery.value.trim().toLowerCase();
  if (!term) return activeBudgets.value;
  return activeBudgets.value.filter(b =>
    [b.name, periodLabels[b.period] || '', b.income_budget_id ? incomeBudgetName(b.income_budget_id) : '']
      .some(text => (text || '').toLowerCase().includes(term)),
  );
});

const incomeBudgetChoices = computed(() => {
  return incomeBudgets.value
    .filter(b => !modal.value.isEdit || b.budget_id !== modal.value.budget?.id)
    .map(b => ({ id: b.budget_id, name: b.name }));
});

const incomeBudgetName = (id: string) => {
  return budgetsStatus.value.find(b => b.budget_id === id)?.name || 'orçamento removido';
};

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
};

// period_start/period_end e datas de transactions vêm como limites de dia em
// UTC (ex: date_trunc('month', ...)) — ler com métodos locais rebaixa pro dia
// anterior em fusos atrás de UTC (America/Sao_Paulo). Lê componentes UTC.
const formatShortDate = (value: string) => {
  if (!value) return '';
  const d = new Date(value);
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
};

const balanceColorClass = (value: number) => {
  if (value > 0) return 'text-emerald-600 dark:text-emerald-400';
  if (value < 0) return 'text-red-600 dark:text-red-400';
  return 'text-gray-800 dark:text-white';
};

// budget.icon vem de coalesce(icon_slug da categoria, nome da tag) — só é um
// slug válido do oh-vue-icons quando tem hífen; senão cai no ícone padrão.
const budgetIconSlug = (b: any) => {
  const icon = b.icon;
  return typeof icon === 'string' && icon.includes('-') ? icon : 'md-category';
};

const usagePercentage = (b: any) => {
  const limit = Number(b.amount_limit) || 0;
  const spent = Number(b.current_spent) || 0;
  if (limit === 0) return 0;
  return Math.round((spent / limit) * 100);
};

// Período != mensal precisa de uma referência comparável — normaliza pro
// equivalente mensal (semanal ~4.345 semanas/mês, quinzenal 2x/mês, etc).
const periodMonthFactor: Record<string, number> = {
  weekly: 4.345,
  biweekly: 2,
  monthly: 1,
  semiannual: 1 / 6,
  yearly: 1 / 12
};
const monthlyEquivalent = (b: any) => Number(b.amount_limit || 0) * (periodMonthFactor[b.period] ?? 1);

// Form state (criar/editar)
const modal = ref<{ show: boolean; loading: boolean; isEdit: boolean; budget: any; form: any }>({
  show: false,
  loading: false,
  isEdit: false,
  budget: null,
  form: defaultForm('expense')
});

function defaultForm(type: 'income' | 'expense') {
  return {
    type,
    linkMode: 'category',
    category_id: '',
    tag_id: '',
    period: 'monthly',
    limitMode: 'fixed',
    amount_limit: 0,
    income_budget_id: '',
    percentage_of_income: 0,
    creditCardIds: [] as string[],
    color: '#6366f1'
  };
}


// Picker de tag (seleção única) — mesmo padrão visual do filtro de tags de
// Receitas/Despesas (Transactions.vue), só que fecha ao escolher uma.
const isTagPickerOpen = ref(false);
const tagPickerSearch = ref('');
const selectedTag = computed(() => tags.value.find(t => t.id === modal.value.form.tag_id));
const selectTag = (tag: any) => {
  modal.value.form.tag_id = tag.id;
  isTagPickerOpen.value = false;
  tagPickerSearch.value = '';
};


const setFormType = (type: 'income' | 'expense') => {
  if (modal.value.form.type === type) return;
  modal.value.form.type = type;
  resetLink();
  if (type === 'income') {
    modal.value.form.linkMode = 'category';
    modal.value.form.limitMode = 'fixed';
  }
};

const resetLink = () => {
  modal.value.form.category_id = '';
  modal.value.form.tag_id = '';
  tagPickerSearch.value = '';
};

const setLinkMode = (mode: 'category' | 'tag') => {
  if (modal.value.form.linkMode === mode) return;
  modal.value.form.linkMode = mode;
  resetLink();
};

// "Sugerir do histórico": orçamentos mensais por categoria com base nos
// últimos meses (edge function suggest-budgets).
const suggestionsModal = ref<{ show: boolean; loading: boolean; months: number; suggestions: BudgetSuggestion[] }>({
  show: false, loading: false, months: 6, suggestions: []
});

const openSuggestions = async () => {
  if (!currentWorkspace.value) return;
  typeTab.value = 'expense';
  suggestionsModal.value = { show: true, loading: true, months: 6, suggestions: [] };
  try {
    const result = await fetchBudgetSuggestions(currentWorkspace.value.id);
    suggestionsModal.value.months = result.months;
    suggestionsModal.value.suggestions = result.suggestions;
  } catch (err) {
    console.error('Erro ao sugerir orçamentos:', err);
    error('Erro', (err as { message?: string })?.message || 'Não foi possível sugerir orçamentos.');
    suggestionsModal.value.show = false;
  } finally {
    suggestionsModal.value.loading = false;
  }
};

const fetchAll = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const workspaceId = currentWorkspace.value.id;
    const refDate = new Date(selectedMonth.value.getFullYear(), selectedMonth.value.getMonth(), 1);

    const [statusRes, rawRes, categoriesRes, tagsRes, creditCardsRes] = await Promise.all([
      supabase.rpc('get_budget_status_for_date', { filter_workspace_id: workspaceId, p_ref: refDate.toISOString() }),
      supabase.from('budgets').select('*').eq('workspace_id', workspaceId),
      supabase.from('categories_resolved').select('*').eq('workspace_id', workspaceId).order('name', { ascending: true }),
      supabase.from('tags').select('*').eq('workspace_id', workspaceId).order('name', { ascending: true }),
      supabase.from('credit_cards').select('id, name, last_4_digits, is_main').eq('workspace_id', workspaceId).eq('archived', false).order('is_main', { ascending: false }).order('name', { ascending: true })
    ]);

    if (statusRes.error) throw statusRes.error;
    budgetsStatus.value = statusRes.data || [];
    rawBudgets.value = rawRes.data || [];
    categories.value = categoriesRes.data || [];
    tags.value = tagsRes.data || [];
    creditCards.value = creditCardsRes.data || [];
  } catch (err) {
    console.error('Erro ao buscar orçamentos:', err);
    error('Erro', 'Erro ao carregar orçamentos. Tente recarregar a página.');
  } finally {
    loading.value = false;
  }
};

const openNewBudget = (type: 'income' | 'expense') => {
  router.push(`/budgets/new?type=${type}`);
};

const openEditModal = (b: any) => {
  router.push(`/budgets/edit/${b.budget_id}`);
};

const closeModal = () => {
  router.push('/budgets');
};

const populateEditForm = async (id: string) => {
  const budget = rawBudgets.value.find(b => b.id === id);
  if (!budget) return;

  const category = budget.category_id ? categories.value.find(c => c.id === budget.category_id) : null;
  const { data: ccRows } = await supabase.from('budget_credit_cards').select('credit_card_id').eq('budget_id', id);

  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    budget,
    form: {
      type: category?.type === 'income' ? 'income' : 'expense',
      linkMode: budget.category_id ? 'category' : 'tag',
      category_id: budget.category_id || '',
      tag_id: budget.tag_id || '',
      period: budget.period,
      limitMode: budget.income_budget_id ? 'percentage' : 'fixed',
      amount_limit: budget.amount_limit || 0,
      income_budget_id: budget.income_budget_id || '',
      percentage_of_income: budget.percentage_of_income || 0,
      creditCardIds: (ccRows || []).map((r: any) => r.credit_card_id),
      color: budget.color || '#6366f1'
    }
  };
};

const budgetDetailIdFromPath = (path: string): string | null => {
  const m = path.match(/^\/budgets\/([^/]+)$/);
  if (!m || m[1] === 'new') return null;
  return m[1];
};

// Modal com os lançamentos que compõem a soma do orçamento no período —
// usa a RPC get_budget_transactions (mesmo filtro de budget_current_spent,
// só devolvendo as linhas). Navegar pra Receitas/Despesas com filtro de
// categoria/tag não bate exatamente com o período do orçamento (weekly,
// biweekly, semestral etc não têm equivalente na tela de mês inteiro), por
// isso lista aqui em vez de só redirecionar.
const transactionsModal = ref<{ show: boolean; loading: boolean; budget: any; transactions: any[] }>({
  show: false,
  loading: false,
  budget: null,
  transactions: [],
});

const goToTransactions = async (b: any) => {
  transactionsModal.value = { show: true, loading: true, budget: b, transactions: [] };
  try {
    const refDate = new Date(selectedMonth.value.getFullYear(), selectedMonth.value.getMonth(), 1);
    const { data, error: err } = await supabase.rpc('get_budget_transactions', { p_budget_id: b.budget_id, p_ref: refDate.toISOString() });
    if (err) throw err;

    // A RPC devolve só colunas planas (ver comentário abaixo) — busca
    // categoria/conta/cartão/tags à parte e mescla por id, igual ao padrão
    // já usado noutras telas pra enriquecer uma lista vinda de RPC/flat query.
    const rows = data || [];
    const ids = rows.map((r: any) => r.id);
    if (ids.length > 0) {
      const { data: full } = await supabase
        .from('transactions')
        .select(`
          id,
          categories:category_resolved(id, name, color, icon_slug),
          accounts:accounts!transactions_account_id_fkey (name),
          credit_cards (name),
          transaction_tags ( tags (id, name, color) )
        `)
        .in('id', ids);
      const byId = new Map((full || []).map((f: any) => [f.id, f]));
      transactionsModal.value.transactions = rows.map((r: any) => ({ ...r, ...byId.get(r.id) }));
    } else {
      transactionsModal.value.transactions = rows;
    }
  } catch (err: any) {
    console.error('Erro ao buscar lançamentos do orçamento:', err);
    error('Erro', 'Erro ao carregar lançamentos. Tente novamente.');
  } finally {
    transactionsModal.value.loading = false;
  }
};

watch(() => route.path, (newPath) => {
  transactionsModal.value.show = false;
  if (newPath === '/budgets/new') {
    const type = route.query.type === 'income' ? 'income' : 'expense';
    modal.value = { show: true, loading: false, isEdit: false, budget: null, form: defaultForm(type) };
  } else if (newPath.startsWith('/budgets/edit/')) {
    const id = newPath.split('/').pop();
    if (id) populateEditForm(id);
  } else if (newPath === '/budgets') {
    modal.value.show = false;
  } else {
    modal.value.show = false;
    const id = budgetDetailIdFromPath(newPath);
    if (id) {
      const b = activeBudgets.value.find((x: any) => x.budget_id === id) || rawBudgets.value.find((x: any) => x.id === id);
      if (b) goToTransactions(b);
    }
  }
}, { immediate: true });

watch(rawBudgets, () => {
  if (route.path.startsWith('/budgets/edit/')) {
    const id = route.path.split('/').pop();
    if (id) populateEditForm(id);
    return;
  }
  const id = budgetDetailIdFromPath(route.path);
  if (id && !transactionsModal.value.show) {
    const b = activeBudgets.value.find((x: any) => x.budget_id === id) || rawBudgets.value.find((x: any) => x.id === id);
    if (b) goToTransactions(b);
  }
});

const saveBudget = async () => {
  if (!currentWorkspace.value) return;
  modal.value.loading = true;
  try {
    const form = modal.value.form;
    const payload: any = {
      workspace_id: currentWorkspace.value.id,
      category_id: form.linkMode === 'category' ? form.category_id : null,
      tag_id: form.linkMode === 'tag' ? form.tag_id : null,
      period: form.period,
      color: form.color || null
    };

    if (form.limitMode === 'percentage') {
      payload.amount_limit = null;
      payload.income_budget_id = form.income_budget_id;
      payload.percentage_of_income = form.percentage_of_income;
    } else {
      payload.amount_limit = form.amount_limit;
      payload.income_budget_id = null;
      payload.percentage_of_income = null;
    }

    let budgetId = modal.value.budget?.id as string | undefined;
    if (modal.value.isEdit && budgetId) {
      const { error: updErr } = await supabase.from('budgets').update(payload).eq('id', budgetId);
      if (updErr) throw updErr;
    } else {
      const { data: inserted, error: insErr } = await supabase.from('budgets').insert(payload).select('id').single();
      if (insErr) throw insErr;
      budgetId = inserted.id;
    }

    await supabase.from('budget_credit_cards').delete().eq('budget_id', budgetId);
    if (form.type === 'expense' && form.creditCardIds.length > 0) {
      const rows = form.creditCardIds.map((ccId: string) => ({ budget_id: budgetId, credit_card_id: ccId }));
      const { error: ccErr } = await supabase.from('budget_credit_cards').insert(rows);
      if (ccErr) throw ccErr;
    }

    success('Sucesso', modal.value.isEdit ? 'Orçamento atualizado com sucesso!' : 'Orçamento criado com sucesso!');
    await fetchAll();
    closeModal();
  } catch (err: any) {
    console.error('Erro ao salvar orçamento:', err);
    if (err.code === '23505') {
      error('Erro', 'Já existe um orçamento pra essa categoria/tag nesse período.');
    } else {
      error('Erro', err.message || 'Erro ao salvar orçamento. Tente novamente.');
    }
  } finally {
    modal.value.loading = false;
  }
};

const deleteModal = ref<{ show: boolean; loading: boolean; budget: any; dependents: any[] }>({
  show: false,
  loading: false,
  budget: null,
  dependents: []
});

const confirmDelete = async (b: any) => {
  const { data } = await supabase.from('budgets').select('id, categories:category_resolved(name), tags(name)').eq('income_budget_id', b.budget_id);
  const dependents = (data || []).map((d: any) => ({ name: d.categories?.name || d.tags?.name || 'orçamento' }));
  deleteModal.value = { show: true, loading: false, budget: b, dependents };
};

const deleteFromDetail = () => {
  const b = transactionsModal.value.budget;
  if (!b) return;
  router.push('/budgets');
  confirmDelete(b);
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
};

const deleteBudget = async () => {
  if (!deleteModal.value.budget) return;
  deleteModal.value.loading = true;
  try {
    const { error: delErr } = await supabase.from('budgets').delete().eq('id', deleteModal.value.budget.budget_id);
    if (delErr) throw delErr;
    success('Sucesso', 'Orçamento excluído com sucesso!');
    await fetchAll();
    closeDeleteModal();
  } catch (err: any) {
    console.error('Erro ao excluir orçamento:', err);
    error('Erro', 'Erro ao excluir orçamento. Tente novamente.');
  } finally {
    deleteModal.value.loading = false;
  }
};

// Gasto/recebido por mês, últimos 6 meses — a partir dos lançamentos já
// carregados no modal (não busca de novo).
const budgetMonthlyChartSeries = computed(() => {
  const months: string[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const totals: Record<string, number> = Object.fromEntries(months.map(m => [m, 0]));
  transactionsModal.value.transactions.forEach((tx: any) => {
    const key = tx.date?.slice(0, 7);
    if (key in totals) totals[key] += Number(tx.amount) || 0;
  });
  return [{ name: transactionsModal.value.budget?.category_type === 'income' ? 'Recebido' : 'Gasto', data: months.map(m => totals[m]) }];
});

const budgetMonthlyChartOptions = computed(() => {
  const now = new Date();
  const labels: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    labels.push(d.toLocaleDateString('pt-BR', { month: 'short' }));
  }
  const isIncome = transactionsModal.value.budget?.category_type === 'income';
  return {
    chart: { toolbar: { show: false }, fontFamily: 'inherit' },
    plotOptions: { bar: { borderRadius: 4, columnWidth: '50%' } },
    colors: [isIncome ? '#10b981' : '#ef4444'],
    dataLabels: { enabled: false },
    xaxis: { categories: labels },
    yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
    grid: { strokeDashArray: 4 },
    tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
  };
});

// get_budget_transactions só devolve colunas planas (id, date, amount...) —
// pro modal de detalhes (mesmo componente de Transactions.vue) precisa dos
// relacionamentos (categoria, conta, cartão, fatura, tags), então busca a
// transação completa de novo, sob demanda, só quando o usuário clica.
const selectedTransactionDetail = ref<any>(null);
const showTransactionDetail = ref(false);

const openTransactionDetail = async (txId: string) => {
  showTransactionDetail.value = true;
  selectedTransactionDetail.value = null;
  const { data, error: err } = await supabase
    .from('transactions')
    .select(`
      *,
      categories:category_resolved(id, name, color, icon_slug),
      accounts:accounts!transactions_account_id_fkey (id, name),
      credit_cards (id, name, brand, last_4_digits),
      invoices (id, month, year, status),
      transaction_tags (
        tags (id, name, color)
      )
    `)
    .eq('id', txId)
    .single();
  if (err) {
    console.error('Erro ao buscar detalhes da transação:', err);
    error('Erro', 'Erro ao carregar detalhes da transação.');
    showTransactionDetail.value = false;
    return;
  }
  selectedTransactionDetail.value = data;
};

watch(selectedMonth, () => {
  fetchAll();
});

watch(currentWorkspace, (w) => {
  if (w) fetchAll();
});

onMounted(() => {
  if (currentWorkspace.value) fetchAll();
});
</script>
