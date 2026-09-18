<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <div class="mb-6 space-y-4">
        <div class="flex items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Organize suas transações por categorias e subcategorias.
          </p>
        </div>

        <!-- Filtros em Tabs -->
        <div class="flex flex-row gap-3 sm:gap-4 items-center justify-between">
          <FilterPillSelector v-model="typeFilter" :options="typeOptions" sheet-title="Tipo de categoria" />

          <!-- Busca -->
          <div class="flex-1 max-w-md w-full">
            <div class="relative">
              <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Buscar categorias..."
                class="w-full pl-10 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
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
      </div>

      <!-- Mês Carousel — sem sentido pra categoria de estoque/objetivo (não
           tem "gasto do mês", é só um dicionário de nome/ícone/cor). -->
      <div v-if="typeFilter !== 'estoque' && typeFilter !== 'goal'" class="mb-4">
        <MonthCarousel v-model="selectedMonth" full-width bordered />
      </div>

      <div v-if="typeFilter !== 'estoque' && typeFilter !== 'goal'" class="flex items-baseline justify-between mb-3">
        <span class="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">Total do mês</span>
        <span class="text-lg font-semibold text-gray-900 dark:text-white tabular-nums">{{ formatCurrency(typeTotal) }}</span>
      </div>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="categoriesTree.length === 0"
        :title="searchQuery ? 'Nenhuma categoria encontrada' : 'Nenhuma categoria encontrada'"
        :description="searchQuery ? 'Tente buscar por outro termo.' : 'Crie categorias para organizar suas transações.'"
      />

      <!-- Cabeçalho de colunas — desktop only, larguras batem com CategoryItem.vue -->
      <div
        v-else-if="typeFilter !== 'estoque' && typeFilter !== 'goal'"
        class="hidden items-center gap-3 pb-2 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 sm:flex"
      >
        <div class="w-5 shrink-0"></div>
        <div class="w-5 shrink-0"></div>
        <div class="flex-1">Categoria</div>
        <div class="w-[240px] shrink-0">Participação</div>
        <div class="w-28 shrink-0 text-right">{{ monthHeaderLabel }}</div>
        <div class="w-20 shrink-0"></div>
      </div>

      <!-- Margin negativo compensa o padding do PageCard (bare = p-5 lg:p-6)
           pra linha "colar" na borda do card (border-to-border, como no
           mock) — o padding volta por dentro de cada linha, no CategoryItem. -->
      <div v-if="!loading && categoriesTree.length" class="-mx-5 lg:-mx-6">
        <CategoryItem
          v-for="category in categoriesTree"
          :key="category.id"
          :category="category"
          :level="0"
          @edit="openEditModal"
          @delete="confirmDelete"
          @create-child="openCreateChildModal"
          @view-transactions="(cat: any) => (cat.type === 'estoque' || cat.type === 'goal') ? router.push(`/categories/edit/${cat.id}`) : router.push(`/categories/${cat.id}`)"
        />
      </div>
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="sm" :title="modal.isEdit ? 'Editar Categoria' : 'Nova Categoria'" @close="closeModal" :footer-close="false">
        <form id="category-form" @submit.prevent="saveCategory" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Nome da Categoria
            </label>
            <input
              v-model="modal.form.name"
              type="text"
              required
              placeholder="Ex: Alimentação, Transporte..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <IconSelector v-model="modal.form.icon_slug" />

          <div v-if="!modal.parentCategory">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Tipo
            </label>
            <PillTabs
              v-model="modal.form.type"
              :options="[
                { value: 'expense', label: 'Despesa' },
                { value: 'income', label: 'Receita' },
                { value: 'estoque', label: 'Estoque' },
                { value: 'goal', label: 'Objetivos' }
              ]"
            />
          </div>

          <div v-if="modal.parentCategory">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Categoria Pai
            </label>
            <div class="px-3 py-2 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 flex items-center gap-3">
              <VIcon 
                v-if="modal.parentCategory.icon_slug" 
                :name="modal.parentCategory.icon_slug" 
                class="w-5 h-5"
                :style="{ color: modal.parentCategory.color || '#6b7280' }"
              />
              <VIcon 
                v-else 
                name="md-category" 
                class="w-5 h-5"
                :style="{ color: modal.parentCategory.color || '#6b7280' }"
              />
              <span class="text-sm text-gray-600 dark:text-gray-400">{{ modal.parentCategory.name }}</span>
              <span 
                class="text-xs px-2 py-1 rounded-full"
                :style="{ 
                  backgroundColor: (modal.parentCategory.color || '#6b7280') + '20',
                  color: modal.parentCategory.color || '#6b7280'
                }"
              >
                {{ typeLabel(modal.parentCategory.type) }}
              </span>
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Cor (opcional)
            </label>
            <div class="flex items-center gap-3">
              <input
                v-model="modal.form.color"
                type="color"
                class="w-12 h-10 border border-gray-300 rounded-lg cursor-pointer dark:border-gray-600"
              />
              <input
                v-model="modal.form.color"
                type="text"
                placeholder="#ef4444"
                class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>
            <p class="text-xs text-gray-500 mt-1">
              Se não definir, será usada a cor padrão do tipo.
            </p>
          </div>

          <div v-if="modal.form.type !== 'estoque' && modal.form.type !== 'goal'">
            <div class="flex items-center justify-between mb-2">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Instruções pra IA (opcional)
              </label>
              <Button
                v-if="hasOpenRouterKey !== false"
                type="button"
                variant="outline"
                size="sm"
                :disabled="generatingInstructions || !modal.form.name"
                :on-click="handleGenerateCategoryInstructions"
              >
                {{ generatingInstructions ? 'Gerando...' : 'Gerar com IA' }}
              </Button>
            </div>
            <textarea
              v-model="modal.form.ai_instructions"
              rows="2"
              placeholder="Ex: Uber, 99, combustível, estacionamento"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white text-sm"
            ></textarea>
            <p class="text-xs text-gray-500 mt-1">
              Contexto extra pra IA de categorização automática (import, "Categorizar pendentes") usar além do nome — nunca é obrigatório.
            </p>
          </div>

          <div v-if="modal.form.type !== 'estoque' && modal.form.type !== 'goal'">
            <CheckboxSingle
              v-model="modal.form.is_essential"
              label="Categoria essencial"
              id="is_essential"
            />
            <p class="text-xs text-gray-500 mt-1">
              Categorias essenciais são consideradas necessidades básicas pelo Cato.
            </p>
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="category-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar Categoria') }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Categoria"
      message="Tem certeza que deseja excluir a categoria:"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteCategory"
    >
      <template #extra>
        <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.category?.name }}"</p>
        <p class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita e todas as subcategorias também serão excluídas.</p>
      </template>
    </ConfirmModal>
  </AdminLayout>

  <!-- Floating Action Button -->
  <button
    @click="openCreateModal"
    class="fixed bottom-6 right-6 w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50 group"
    title="Nova Categoria"
  >
    <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
    </svg>
  </button>

  <!-- Modal de Detalhes (Detalhes / Transações) -->
  <EntityDetailModal
    :show="transactionsModal.show"
    size="lg"
    :title="transactionsModal.category?.name || ''"
    :subtitle="transactionsModal.category?.type === 'income' ? 'Receita' : 'Despesa'"
    :icon-slug="transactionsModal.category?.icon_slug || 'md-category'"
    :avatar-color="transactionsModal.category?.color"
    :tabs="[
      { key: 'details', label: 'Detalhes' },
      { key: 'transactions', label: 'Transações', count: transactionsModal.transactions.length },
    ]"
    @close="router.push('/categories')"
    @edit="transactionsModal.category && router.push(`/categories/edit/${transactionsModal.category.id}`)"
    @delete="deleteFromDetail"
  >
    <template #details>
      <div class="grid grid-cols-2 gap-3 text-sm">
        <div>
          <span class="block text-xs text-gray-400 uppercase tracking-wider">Tipo</span>
          <span class="font-medium text-gray-800 dark:text-white">{{ transactionsModal.category?.type === 'income' ? 'Receita' : 'Despesa' }}</span>
        </div>
        <div>
          <span class="block text-xs text-gray-400 uppercase tracking-wider">Essencial</span>
          <span class="font-medium text-gray-800 dark:text-white">{{ transactionsModal.category?.is_essential ? 'Sim' : 'Não' }}</span>
        </div>
        <div v-if="transactionsModal.category?.parent_id">
          <span class="block text-xs text-gray-400 uppercase tracking-wider">Categoria pai</span>
          <span class="font-medium text-gray-800 dark:text-white">{{ categories.find(c => c.id === transactionsModal.category.parent_id)?.name || '—' }}</span>
        </div>
        <div v-if="categoryChildrenNames.length">
          <span class="block text-xs text-gray-400 uppercase tracking-wider">Subcategorias</span>
          <span class="font-medium text-gray-800 dark:text-white">{{ categoryChildrenNames.join(', ') }}</span>
        </div>
      </div>
    </template>

    <template #chart>
      <div v-if="categoryMonthlyChartSeries[0].data.some((v: number) => v > 0)">
        <h4 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">
          {{ transactionsModal.category?.type === 'income' ? 'Recebido' : 'Gasto' }} por mês (últimos 6 meses)
        </h4>
        <apexchart type="bar" height="220" :options="categoryMonthlyChartOptions" :series="categoryMonthlyChartSeries" />
      </div>
    </template>

    <template #transactions>
      <TransactionMiniList
        :transactions="transactionsModal.transactions"
        :loading="transactionsModal.loading"
        empty-message="Nenhum lançamento nessa categoria ainda."
        @select="openTransactionDetail"
      />
    </template>
  </EntityDetailModal>

  <TransactionDetailsModal
    :show="showTransactionDetail"
    :transaction="selectedTransactionDetail"
    readonly
    @close="showTransactionDetail = false"
    @toggle-done="() => transactionsModal.category && goToTransactions(transactionsModal.category)"
    @switch-transaction="(tx: any) => selectedTransactionDetail = tx"
  />
</template>

<script setup lang="ts">
import { ref, onMounted, computed, watch } from "vue";
import { useRouter, useRoute } from 'vue-router';
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import CategoryItem from "@/components/categories/CategoryItem.vue";
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import IconSelector from "@/components/common/IconSelector.vue";
import TransactionDetailsModal from "@/components/financial/TransactionDetailsModal.vue";
import EntityDetailModal from "@/components/common/EntityDetailModal.vue";
import TransactionMiniList from "@/components/common/TransactionMiniList.vue";
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue'
import PageCard from "@/components/ui/PageCard.vue";
import PillTabs from "@/components/ui/PillTabs.vue";
import FilterPillSelector from "@/components/ui/FilterPillSelector.vue";
import LoadingSpinner from "@/components/ui/LoadingSpinner.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import BaseModal from "@/components/ui/BaseModal.vue";
import ConfirmModal from "@/components/ui/ConfirmModal.vue";
import Button from "@/components/ui/Button.vue";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { callEdgeFunction } from "@/composables/useEdgeFunction";
import { storeToRefs } from 'pinia';

const router = useRouter();
const route = useRoute();

const currentPageTitle = ref("Categorias");
const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
const { success, error } = useNotification();


type CategoryType = 'income' | 'expense' | 'estoque' | 'goal';

interface Category {
  id: string;
  name: string;
  type: CategoryType;
  parent_id: string | null;
  is_essential: boolean;
  color: string | null;
  icon_slug: string | null;
  ai_instructions: string | null;
  children?: Category[];
}

const typeLabel = (type: CategoryType) => ({ expense: 'Despesa', income: 'Receita', estoque: 'Estoque', goal: 'Objetivos' })[type];

const monthHeaderLabel = computed(() => {
  const label = selectedMonth.value.toLocaleDateString('pt-BR', { month: 'long' });
  return label.charAt(0).toUpperCase() + label.slice(1);
});

const loading = ref(false);
const categories = ref<Category[]>([]);
const searchQuery = ref('');
const typeFilter = ref<CategoryType>('expense');
const selectedMonth = ref(new Date());
const categorySpending = ref<Record<string, number>>({});

const typeOptions = computed(() => [
  { value: 'expense' as CategoryType, label: 'Despesas', activeColor: 'text-red-500', count: categories.value.filter(c => c.type === 'expense').length },
  { value: 'income' as CategoryType, label: 'Receitas', activeColor: 'text-green-600', count: categories.value.filter(c => c.type === 'income').length },
  { value: 'estoque' as CategoryType, label: 'Estoque', activeColor: 'text-amber-600', count: categories.value.filter(c => c.type === 'estoque').length },
  { value: 'goal' as CategoryType, label: 'Objetivos', activeColor: 'text-violet-600', count: categories.value.filter(c => c.type === 'goal').length },
]);

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  category: null as Category | null,
  parentCategory: null as Category | null,
  form: {
    name: '',
    type: 'expense' as CategoryType,
    is_essential: false,
    color: '',
    icon_slug: '',
    ai_instructions: ''
  }
});
const generatingInstructions = ref(false);

const deleteModal = ref({
  show: false,
  loading: false,
  category: null as Category | null
});

// Total do mês do tipo selecionado — soma o gasto/recebido próprio de TODA
// categoria (raiz + subcategoria) desse tipo, ignorando a busca (senão o
// total mudaria ao digitar, o que não faz sentido pro cabeçalho "Total do
// mês"). Cada categoria (raiz ou sub) já tem seu próprio total independente
// vindo da RPC — não soma filho dentro do pai, evita duplicar.
const typeTotal = computed(() => {
  return categories.value
    .filter(cat => cat.type === typeFilter.value)
    .reduce((sum, cat) => sum + (categorySpending.value[cat.id] || 0), 0);
});

// Computed para organizar categorias em árvore
const categoriesTree = computed(() => {
  let filteredCategories = categories.value;

  // Filtro por busca
  if (searchQuery.value) {
    filteredCategories = filteredCategories.filter(cat =>
      cat.name.toLowerCase().includes(searchQuery.value.toLowerCase())
    );
  }

  // Filtro por tipo (sempre aplicado)
  filteredCategories = filteredCategories.filter(cat =>
    cat.type === typeFilter.value
  );

  const buildTree = (parentId: string | null = null): Category[] => {
    return filteredCategories
      .filter(cat => cat.parent_id === parentId)
      .map(cat => {
        const spending = categorySpending.value[cat.id] || 0;
        return {
          ...cat,
          current_spending: spending,
          share: typeTotal.value > 0 ? (spending / typeTotal.value) * 100 : 0,
          children: buildTree(cat.id)
        };
      });
  };
  return buildTree();
});

const fetchCategories = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const { data, error: fetchError } = await supabase
      .from('categories')
      .select('*, icon_slug, color')
      .or(`workspace_id.eq.${currentWorkspace.value.id},workspace_id.is.null`)
      .order('name', { ascending: true });

    if (fetchError) throw fetchError;

    categories.value = data || [];
    await fetchCategorySpending(); // Fetch spending after categories
  } catch (err) {
    console.error('Erro ao buscar categorias:', err);
    error('Erro', 'Erro ao carregar categorias. Tente recarregar a página.');
  } finally {
    loading.value = false;
  }
};

const fetchCategorySpending = async () => {
  if (!currentWorkspace.value) return;

  // Reset spending data before fetching new
  categorySpending.value = {};

  try {
    // Format date as YYYY-MM-01
    const year = selectedMonth.value.getFullYear();
    const month = String(selectedMonth.value.getMonth() + 1).padStart(2, '0');
    const dateStr = `${year}-${month}-01`;

    const { data, error: spendingError } = await supabase
      .rpc('get_monthly_category_spending', {
        p_workspace_id: currentWorkspace.value.id,
        p_month: dateStr
      });

    if (spendingError) {
        // Silent error or log it, don't block UI
        console.error('Error fetching spending:', spendingError);
        return;
    }

    if (data) {
        const spendingMap: Record<string, number> = {};
        data.forEach((item: any) => {
            spendingMap[item.category_id] = item.total_amount;
        });
        categorySpending.value = spendingMap;
    }

  } catch (err) {
    console.error('Error in fetchCategorySpending:', err);
  }
};

// Re-fetch spending when month changes
watch(selectedMonth, () => {
    fetchCategorySpending();
});

const openCreateModal = () => {
  router.push('/categories/new');
};

const openCreateChildModal = (parentCategory: any) => {
  // Armazenar temporariamente a categoria pai
  sessionStorage.setItem('parentCategory', JSON.stringify(parentCategory));
  router.push('/categories/new');
};

const openEditModal = (category: any) => {
  router.push(`/categories/edit/${category.id}`);
};

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
const formatShortDate = (value: string) => {
  if (!value) return '';
  const d = new Date(value);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

// Categoria vale tanto pra despesa de conta quanto de cartão — não filtra
// por account_id/credit_card_id. Só lançamentos com esta category_id (sem filhos).
const transactionsModal = ref<{ show: boolean; loading: boolean; category: any; transactions: any[] }>({
  show: false,
  loading: false,
  category: null,
  transactions: [],
});

const goToTransactions = async (category: any) => {
  transactionsModal.value = { show: true, loading: true, category, transactions: [] };
  try {
    const { data, error: err } = await supabase
      .from('transactions')
      .select(`
        id, date, merchant_name, amount, type, account_id, credit_card_id,
        categories (id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (name),
        credit_cards (name),
        transaction_tags ( tags (id, name, color) )
      `)
      .eq('workspace_id', currentWorkspace.value?.id)
      .eq('category_id', category.id)
      .order('date', { ascending: false })
      .limit(200);
    if (err) throw err;
    transactionsModal.value.transactions = data || [];
  } catch (err: any) {
    console.error('Erro ao buscar lançamentos da categoria:', err);
    error('Erro', 'Erro ao carregar lançamentos.');
  } finally {
    transactionsModal.value.loading = false;
  }
};

const categoryChildrenNames = computed(() => {
  const cat = transactionsModal.value.category;
  if (!cat) return [];
  return categories.value.filter(c => c.parent_id === cat.id).map(c => c.name);
});

// Gasto/recebido por mês, últimos 6 meses — a partir dos lançamentos já
// carregados no modal (não busca de novo).
const categoryMonthlyChartSeries = computed(() => {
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
  return [{ name: transactionsModal.value.category?.type === 'income' ? 'Recebido' : 'Gasto', data: months.map(m => totals[m]) }];
});

const categoryMonthlyChartOptions = computed(() => {
  const now = new Date();
  const labels: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    labels.push(d.toLocaleDateString('pt-BR', { month: 'short' }));
  }
  const isIncome = transactionsModal.value.category?.type === 'income';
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

// Mesmo componente de detalhe usado em Transactions.vue/Budgets.vue — busca
// a transação completa (com relacionamentos) sob demanda ao clicar.
const selectedTransactionDetail = ref<any>(null);
const showTransactionDetail = ref(false);

const openTransactionDetail = async (txId: string) => {
  showTransactionDetail.value = true;
  selectedTransactionDetail.value = null;
  const { data, error: err } = await supabase
    .from('transactions')
    .select(`
      *,
      categories (id, name, color, icon_slug),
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

const closeModal = () => {
  router.push('/categories');
};

// Só preenche o textarea — usuário ainda revisa/edita antes de "Salvar" (só
// grava de fato quando o form for enviado, igual qualquer outro campo).
const handleGenerateCategoryInstructions = async () => {
  if (!currentWorkspace.value || !modal.value.form.name) return;
  generatingInstructions.value = true;
  try {
    const finalType = modal.value.parentCategory?.type || modal.value.form.type;
    const result = await callEdgeFunction<{ instructions: string }>('suggest-category-instructions', {
      workspaceId: currentWorkspace.value.id,
      name: modal.value.form.name,
      type: finalType,
    });
    if (result.instructions) modal.value.form.ai_instructions = result.instructions;
  } catch (err) {
    error('Erro', err instanceof Error ? err.message : 'Não foi possível gerar as instruções.');
  } finally {
    generatingInstructions.value = false;
  }
};

const saveCategory = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;
  try {
    // Garantir que subcategorias tenham o mesmo tipo do pai
    const finalType = modal.value.parentCategory 
      ? modal.value.parentCategory.type 
      : modal.value.form.type;

    const categoryData = {
      name: modal.value.form.name,
      type: finalType,
      is_essential: modal.value.form.is_essential,
      color: modal.value.form.color || null,
      icon_slug: modal.value.form.icon_slug || null,
      ai_instructions: modal.value.form.ai_instructions || null,
      workspace_id: currentWorkspace.value.id,
      parent_id: modal.value.parentCategory?.id || null
    };

    if (modal.value.isEdit && modal.value.category) {
      const { error: updateError } = await supabase
        .from('categories')
        .update(categoryData)
        .eq('id', modal.value.category.id);

      if (updateError) throw updateError;
      success('Sucesso', 'Categoria atualizada com sucesso!');
    } else {
      const { error: insertError } = await supabase
        .from('categories')
        .insert(categoryData);

      if (insertError) throw insertError;
      success('Sucesso', 'Categoria criada com sucesso!');
    }

    await fetchCategories();
    closeModal();
  } catch (err) {
    console.error('Erro ao salvar categoria:', err);
    error('Erro', 'Erro ao salvar categoria. Tente novamente.');
  } finally {
    modal.value.loading = false;
  }
};

const confirmDelete = (category: any) => {
  deleteModal.value.category = category;
  deleteModal.value.show = true;
};

const deleteFromDetail = () => {
  const category = transactionsModal.value.category;
  if (!category) return;
  router.push('/categories');
  confirmDelete(category);
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.category = null;
};

const deleteCategory = async () => {
  if (!deleteModal.value.category) return;

  deleteModal.value.loading = true;
  try {
    const { error: deleteError } = await supabase
      .from('categories')
      .delete()
      .eq('id', deleteModal.value.category.id);

    if (deleteError) throw deleteError;

    success('Sucesso', 'Categoria excluída com sucesso!');
    await fetchCategories();
    closeDeleteModal();
  } catch (err) {
    console.error('Erro ao excluir categoria:', err);
    error('Erro', 'Erro ao excluir categoria. Tente novamente.');
  } finally {
    deleteModal.value.loading = false;
  }
};

// Watcher para controlar modal baseado na rota
watch(() => route.path, async (newPath) => {
  transactionsModal.value.show = false;
  if (newPath === '/categories/new') {
    // Verificar se há categoria pai no sessionStorage
    const parentCategoryData = sessionStorage.getItem('parentCategory');
    const parentCategory = parentCategoryData ? JSON.parse(parentCategoryData) : null;
    
    modal.value = {
      show: true,
      loading: false,
      isEdit: false,
      category: null,
      parentCategory: parentCategory,
      form: {
        name: '',
        type: parentCategory?.type || typeFilter.value,
        is_essential: false,
        color: parentCategory?.color || '',
        icon_slug: parentCategory?.icon_slug || '',
        ai_instructions: ''
      }
    };
    
    // Limpar sessionStorage após usar
    if (parentCategory) {
      sessionStorage.removeItem('parentCategory');
    }
  } else if (newPath.startsWith('/categories/edit/')) {
    const categoryId = route.params.id;
    const category = categories.value.find(c => c.id === categoryId);
    if (category) {
      modal.value = {
        show: true,
        loading: false,
        isEdit: true,
        category: category,
        parentCategory: null,
        form: {
          name: category.name,
          type: category.type,
          is_essential: category.is_essential || false,
          color: category.color || '',
          icon_slug: category.icon_slug || '',
          ai_instructions: category.ai_instructions || ''
        }
      };
    }
  } else if (newPath !== '/categories') {
    modal.value.show = false;
    const categoryId = route.params.id as string | undefined;
    if (categoryId) {
      const category = categories.value.find(c => c.id === categoryId);
      if (category) goToTransactions(category);
    } else {
      transactionsModal.value.show = false;
    }
  } else {
    modal.value.show = false;
    transactionsModal.value.show = false;
  }
}, { immediate: true });

// Watcher para processar rota de edição/detalhe quando categorias são carregadas
watch(categories, () => {
  if (!route.path.startsWith('/categories/edit/') && route.path !== '/categories' && route.path !== '/categories/new') {
    const categoryId = route.params.id as string | undefined;
    if (categoryId && !transactionsModal.value.show) {
      const category = categories.value.find(c => c.id === categoryId);
      if (category) goToTransactions(category);
    }
    return;
  }
  if (route.path.startsWith('/categories/edit/') && categories.value.length > 0) {
    const categoryId = route.params.id;
    const category = categories.value.find(c => c.id === categoryId);
    if (category && !modal.value.show) {
      modal.value = {
        show: true,
        loading: false,
        isEdit: true,
        category: category,
        parentCategory: null,
        form: {
          name: category.name,
          type: category.type,
          is_essential: category.is_essential || false,
          color: category.color || '',
          icon_slug: category.icon_slug || '',
          ai_instructions: category.ai_instructions || ''
        }
      };
    } else if (!category) {
      router.push('/categories');
    }
  }
});

onMounted(() => {
  if (currentWorkspace.value) {
    fetchCategories();
  }
});
</script>
