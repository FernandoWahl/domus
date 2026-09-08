<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <div
      class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6"
    >
      <div class="mb-6 space-y-4">
        <div class="flex items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Organize suas transações por categorias e subcategorias.
          </p>
        </div>

        <!-- Filtros em Tabs -->
        <div class="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <!-- Toggle Despesas / Receitas (mesmo layout de Orçamentos) -->
          <div class="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl w-fit">
            <button
              type="button"
              @click="typeFilter = 'expense'"
              class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
              :class="typeFilter === 'expense' ? 'bg-white dark:bg-gray-700 text-red-500 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
            >
              Despesas
              <span class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-600 rounded-full">{{ categories.filter(c => c.type === 'expense').length }}</span>
            </button>
            <button
              type="button"
              @click="typeFilter = 'income'"
              class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
              :class="typeFilter === 'income' ? 'bg-white dark:bg-gray-700 text-green-600 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
            >
              Receitas
              <span class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-600 rounded-full">{{ categories.filter(c => c.type === 'income').length }}</span>
            </button>
          </div>

          <!-- Busca -->
          <div class="flex-1 max-w-md">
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

      <!-- Mês Carousel -->
      <div class="mb-6">
        <MonthCarousel v-model="selectedMonth" full-width bordered />
      </div>

      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else-if="categoriesTree.length === 0" class="text-center py-12">
        <svg class="w-12 h-12 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
        </svg>
        <h3 class="text-lg font-medium text-gray-900 dark:text-white mb-2">
          {{ searchQuery ? 'Nenhuma categoria encontrada' : 'Nenhuma categoria encontrada' }}
        </h3>
        <p class="text-gray-500 dark:text-gray-400">
          {{ searchQuery ? 'Tente buscar por outro termo.' : 'Crie categorias para organizar suas transações.' }}
        </p>
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="category in categoriesTree"
          :key="category.id"
          class="category-item"
        >
          <CategoryItem
            :category="category"
            :level="0"
            @edit="openEditModal"
            @delete="confirmDelete"
            @create-child="openCreateChildModal"
            @view-transactions="goToTransactions"
          />
        </div>
      </div>
    </div>

    <!-- Modal de Criação/Edição -->
    <div
      v-if="modal.show"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        aria-hidden="true"
        @click="closeModal"
      ></div>
      <div
        class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10"
      >
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            {{ modal.isEdit ? 'Editar Categoria' : 'Nova Categoria' }}
          </h3>
          <button
            @click="closeModal"
            class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form @submit.prevent="saveCategory" class="space-y-4">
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
            <RadioInput
              v-model="modal.form.type"
              name="modal-type"
              :options="[
                { value: 'expense', label: 'Despesa' },
                { value: 'income', label: 'Receita' }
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
                {{ modal.parentCategory.type === 'expense' ? 'Despesa' : 'Receita' }}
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

          <div>
            <CheckboxSingle 
              v-model="modal.form.is_essential"
              label="Categoria essencial"
              id="is_essential"
            />
            <p class="text-xs text-gray-500 mt-1">
              Categorias essenciais são consideradas necessidades básicas pelo Cato.
            </p>
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <button
              type="button"
              @click="closeModal"
              class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="modal.loading"
              class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50"
            >
              {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar Categoria') }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal de Confirmação de Exclusão -->
    <div
      v-if="deleteModal.show"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        aria-hidden="true"
        @click="closeDeleteModal"
      ></div>
      <div
        class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10"
      >
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-red-600 dark:text-red-400">
            Excluir Categoria
          </h3>
          <button
            @click="closeDeleteModal"
            class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="mb-6">
          <p class="text-gray-700 dark:text-gray-300 mb-2">
            Tem certeza que deseja excluir a categoria:
          </p>
          <p class="font-semibold text-gray-900 dark:text-white">
            "{{ deleteModal.category?.name }}"
          </p>
          <p class="text-sm text-red-600 dark:text-red-400 mt-2">
            Esta ação não pode ser desfeita e todas as subcategorias também serão excluídas.
          </p>
        </div>

        <div class="flex justify-end gap-3">
          <button
            @click="closeDeleteModal"
            class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
          >
            Cancelar
          </button>
          <button
            @click="deleteCategory"
            :disabled="deleteModal.loading"
            class="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
          >
            {{ deleteModal.loading ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>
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

  <!-- Modal Ver Lançamentos -->
  <div v-if="transactionsModal.show" class="fixed inset-0 flex items-center justify-center overflow-y-auto z-[100002]">
    <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" @click="transactionsModal.show = false"></div>
    <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-[480px] max-w-[92vw] max-h-[85vh] overflow-y-auto relative z-10">
      <div class="flex items-center justify-between mb-4">
        <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">Lançamentos — {{ transactionsModal.category?.name }}</h3>
        <button @click="transactionsModal.show = false" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      </div>

      <div v-if="transactionsModal.loading" class="flex items-center justify-center py-10">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else-if="transactionsModal.transactions.length === 0" class="text-center py-10 text-sm text-gray-400">
        Nenhum lançamento nessa categoria ainda.
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="tx in transactionsModal.transactions"
          :key="tx.id"
          @click="openTransactionDetail(tx.id)"
          class="flex items-center justify-between gap-3 px-3 py-2.5 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          <div class="min-w-0">
            <p class="text-sm font-medium text-gray-900 dark:text-white truncate">{{ tx.merchant_name || 'Sem descrição' }}</p>
            <p class="text-xs text-gray-400">{{ formatShortDate(tx.date) }}{{ tx.credit_card_id ? ' · Cartão' : '' }}</p>
          </div>
          <span class="text-sm font-semibold shrink-0" :class="tx.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
            {{ formatCurrency(tx.amount) }}
          </span>
        </div>
      </div>
    </div>
  </div>

  <TransactionDetailsModal
    :show="showTransactionDetail"
    :transaction="selectedTransactionDetail"
    readonly
    @close="showTransactionDetail = false"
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
import RadioInput from '@/components/forms/FormElements/RadioInput.vue'
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue'
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { storeToRefs } from 'pinia';

const router = useRouter();
const route = useRoute();

const currentPageTitle = ref("Categorias");
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success, error } = useNotification();


interface Category {
  id: string;
  name: string;
  type: 'income' | 'expense';
  parent_id: string | null;
  is_essential: boolean;
  color: string | null;
  icon_slug: string | null;
  children?: Category[];
}

const loading = ref(false);
const categories = ref<Category[]>([]);
const searchQuery = ref('');
const typeFilter = ref<'income' | 'expense'>('expense');
const selectedMonth = ref(new Date());
const categorySpending = ref<Record<string, number>>({});

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  category: null as Category | null,
  parentCategory: null as Category | null,
  form: {
    name: '',
    type: 'expense' as 'income' | 'expense',
    is_essential: false,
    color: '',
    icon_slug: ''
  }
});

const deleteModal = ref({
  show: false,
  loading: false,
  category: null as Category | null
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
      .map(cat => ({
        ...cat,
        current_spending: categorySpending.value[cat.id] || 0,
        children: buildTree(cat.id)
      }));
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
        data.forEach(item => {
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
// por account_id/credit_card_id, os dois entram. Inclui subcategorias
// (mesma lógica recursiva de budget_current_spent, só que client-side já
// que `categories` inteira já está carregada em memória).
const categoryTreeIds = (categoryId: string): string[] => {
  const ids = [categoryId];
  categories.value.filter(c => c.parent_id === categoryId).forEach(child => ids.push(...categoryTreeIds(child.id)));
  return ids;
};

const transactionsModal = ref<{ show: boolean; loading: boolean; category: any; transactions: any[] }>({
  show: false,
  loading: false,
  category: null,
  transactions: [],
});

const goToTransactions = async (category: any) => {
  transactionsModal.value = { show: true, loading: true, category, transactions: [] };
  try {
    const ids = categoryTreeIds(category.id);
    const { data, error: err } = await supabase
      .from('transactions')
      .select('id, date, merchant_name, amount, type, account_id, credit_card_id')
      .eq('workspace_id', currentWorkspace.value?.id)
      .in('category_id', ids)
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
      accounts (id, name),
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
        type: parentCategory?.type || 'expense',
        is_essential: false,
        color: parentCategory?.color || '',
        icon_slug: parentCategory?.icon_slug || ''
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
          icon_slug: category.icon_slug || ''
        }
      };
    }
  } else {
    modal.value.show = false;
  }
}, { immediate: true });

// Watcher para processar rota de edição quando categorias são carregadas
watch(categories, () => {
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
          icon_slug: category.icon_slug || ''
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
