<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <div
      class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6"
    >
      <!-- Header com informações do cartão -->
      <div class="mb-6 space-y-4">
        <div v-if="loading" class="animate-pulse">
          <div class="h-6 bg-gray-200 rounded w-1/3 mb-2"></div>
          <div class="h-4 bg-gray-200 rounded w-1/4"></div>
        </div>
        <div v-else-if="creditCard" class="flex items-center justify-between">
          <div>
            <h3 class="text-lg font-semibold text-gray-900 dark:text-white">
              {{ creditCard.name }}
            </h3>
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Limite: {{ formatCurrency(creditCard.limit_amount) }}
            </p>
          </div>
          <div class="flex items-center gap-3">
            <span
              v-if="creditCard.is_main"
              class="px-2 py-1 text-xs font-medium text-green-700 bg-green-100 rounded-full dark:text-green-400 dark:bg-green-900/20"
            >
              Principal
            </span>
          </div>
        </div>
      </div>

      <!-- Filtros -->
      <div class="mb-6 flex flex-col sm:flex-row gap-3">
        <div class="flex-1">
          <select
            v-model="statusFilter"
            class="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          >
            <option value="">Todos os status</option>
            <option value="open">Abertas</option>
            <option value="closed">Fechadas</option>
            <option value="paid">Pagas</option>
          </select>
        </div>
        <div class="flex-1">
          <select
            v-model="selectedMonth"
            class="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          >
            <option :value="null">Todos os meses</option>
            <option v-for="month in months" :key="month.value" :value="month.value">
              {{ month.label }}
            </option>
          </select>
        </div>
        <div class="flex-1">
          <select
            v-model="selectedYear"
            class="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          >
            <option :value="null">Todos os anos</option>
            <option v-for="year in years" :key="year.value" :value="year.value">
              {{ year.label }}
            </option>
          </select>
        </div>
        <button
          v-if="selectedMonth || selectedYear"
          @click="clearFilters"
          class="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 dark:text-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 transition-colors"
        >
          Limpar
        </button>
      </div>

      <!-- Loading -->
      <div v-if="loadingInvoices" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <!-- Lista de Faturas -->
      <div v-else-if="filteredInvoices.length > 0" class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="invoice in filteredInvoices"
          :key="invoice.id"
          class="p-4 bg-white border border-gray-200 rounded-xl hover:shadow-md transition-shadow dark:bg-gray-800 dark:border-gray-700"
        >
          <div class="flex items-start justify-between mb-3">
            <div>
              <h4 class="font-medium text-gray-900 dark:text-white">
                {{ getInvoiceTitle(invoice) }}
              </h4>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                {{ formatCurrency(invoice.total_amount) }}
              </p>
            </div>
            <span
              :class="getStatusBadgeClass(invoice.status)"
              class="px-2 py-1 text-xs font-medium rounded-full"
            >
              {{ getStatusLabel(invoice.status) }}
            </span>
          </div>
          
          <div class="space-y-2 text-sm text-gray-600 dark:text-gray-400">
            <div class="flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span>Vence: {{ formatDate(invoice.due_date) }}</span>
            </div>
          </div>

          <!-- Botão Ver Transações -->
          <div class="pt-3 border-t border-gray-200 dark:border-gray-700 mt-3">
            <button
              @click="viewTransactions(invoice)"
              class="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-brand-600 bg-brand-50 rounded-lg hover:bg-brand-100 dark:text-brand-400 dark:bg-brand-900/20 dark:hover:bg-brand-900/30 transition-colors"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
              Ver Transações
            </button>
          </div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-else class="flex flex-col items-center justify-center py-12 text-center">
        <svg class="w-16 h-16 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        <h3 class="text-lg font-semibold text-gray-600 dark:text-gray-300 mb-2">
          Nenhuma fatura encontrada
        </h3>
        <p class="text-sm text-gray-500 dark:text-gray-400">
          {{ statusFilter ? 'Tente ajustar o filtro' : 'Este cartão ainda não possui faturas' }}
        </p>
      </div>
    </div>

    <!-- Modal de Transações da Fatura -->
    <div
      v-if="isTransactionsModalOpen"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        aria-hidden="true"
        @click="closeTransactionsModal"
      ></div>
      <div
        class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-full max-w-lg max-h-[80vh] flex flex-col relative z-10"
      >
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            Transações — {{ selectedInvoiceForModal ? getInvoiceTitle(selectedInvoiceForModal) : '' }}
          </h3>
          <button
            @click="closeTransactionsModal"
            class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div v-if="loadingInvoiceTransactions" class="flex items-center justify-center py-12">
          <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
        </div>

        <div v-else-if="invoiceTransactions.length === 0" class="text-center py-12 text-gray-500 dark:text-gray-400">
          Nenhuma transação nesta fatura.
        </div>

        <div v-else class="space-y-2 overflow-y-auto">
          <div
            v-for="tx in invoiceTransactions"
            :key="tx.id"
            class="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg"
          >
            <div>
              <p class="font-medium text-gray-900 dark:text-white">{{ tx.merchant_name }}</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">{{ formatDate(tx.date) }}</p>
            </div>
            <p class="font-medium text-gray-900 dark:text-white">{{ formatCurrency(tx.amount) }}</p>
          </div>
        </div>
      </div>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { useRoute } from "vue-router";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { useInvoiceFilters } from '@/composables/useInvoiceFilters';

const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { selectedMonth, selectedYear, months, years, filterInvoices, clearFilters } = useInvoiceFilters();

const currentPageTitle = ref("Faturas do Cartão");
const loading = ref(false);
const loadingInvoices = ref(false);
const creditCard = ref(null);
const invoices = ref([]);
const statusFilter = ref('');

const cardId = route.params.id as string;

// Computed
const filteredInvoices = computed(() => {
  let result = invoices.value;
  
  if (statusFilter.value) {
    result = result.filter(invoice => invoice.status === statusFilter.value);
  }
  
  // Aplicar filtros de mês e ano
  result = filterInvoices(result);
  
  return result;
});

// Methods
const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value);
};

const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleDateString('pt-BR');
};

const getInvoiceTitle = (invoice: any) => {
  const monthNames = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  return `${monthNames[invoice.month - 1]} ${invoice.year}`;
};

const getStatusLabel = (status: string) => {
  const labels = {
    open: 'Aberta',
    closed: 'Fechada',
    paid: 'Paga'
  };
  return labels[status] || status;
};

const getStatusBadgeClass = (status: string) => {
  const classes = {
    open: 'text-blue-700 bg-blue-100 dark:text-blue-400 dark:bg-blue-900/20',
    closed: 'text-yellow-700 bg-yellow-100 dark:text-yellow-400 dark:bg-yellow-900/20',
    paid: 'text-green-700 bg-green-100 dark:text-green-400 dark:bg-green-900/20'
  };
  return classes[status] || 'text-gray-700 bg-gray-100 dark:text-gray-400 dark:bg-gray-900/20';
};

const fetchCreditCard = async () => {
  if (!currentWorkspace.value) return;
  
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('credit_cards')
      .select('*')
      .eq('id', cardId)
      .eq('workspace_id', currentWorkspace.value.id)
      .single();

    if (error) throw error;
    creditCard.value = data;
  } catch (error) {
    console.error('Erro ao buscar cartão:', error);
  } finally {
    loading.value = false;
  }
};

const fetchInvoices = async () => {
  if (!currentWorkspace.value) return;
  
  loadingInvoices.value = true;
  try {
    const { data, error } = await supabase
      .from('invoices')
      .select('*')
      .eq('credit_card_id', cardId)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('year', { ascending: false })
      .order('month', { ascending: false });

    if (error) throw error;
    invoices.value = data || [];
  } catch (error) {
    console.error('Erro ao buscar faturas:', error);
  } finally {
    loadingInvoices.value = false;
  }
};

const isTransactionsModalOpen = ref(false);
const selectedInvoiceForModal = ref<any>(null);
const invoiceTransactions = ref<any[]>([]);
const loadingInvoiceTransactions = ref(false);

const viewTransactions = async (invoice: any) => {
  selectedInvoiceForModal.value = invoice;
  isTransactionsModalOpen.value = true;
  loadingInvoiceTransactions.value = true;
  try {
    const { data, error } = await supabase
      .from('transactions')
      .select('id, merchant_name, amount, date')
      .eq('invoice_id', invoice.id)
      .order('date', { ascending: false });

    if (error) throw error;
    invoiceTransactions.value = data || [];
  } catch (error) {
    console.error('Erro ao buscar transações da fatura:', error);
  } finally {
    loadingInvoiceTransactions.value = false;
  }
};

const closeTransactionsModal = () => {
  isTransactionsModalOpen.value = false;
  selectedInvoiceForModal.value = null;
  invoiceTransactions.value = [];
};

onMounted(() => {
  if (currentWorkspace.value) {
    fetchCreditCard();
    fetchInvoices();
  }
});
</script>
