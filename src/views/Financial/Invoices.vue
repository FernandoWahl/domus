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

      <!-- Filtro de Ano -->
      <div class="mb-6">
        <YearCarousel v-model="selectedYear" full-width bordered />
      </div>

      <!-- Loading -->
      <div v-if="loadingInvoices" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <!-- Lista de Faturas (sempre os 12 meses do ano escolhido) -->
      <div v-else-if="filteredInvoices.length > 0" class="bg-gray-50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800">
        <div
          v-for="invoice in filteredInvoices"
          :key="invoice.id || `${invoice.year}-${invoice.month}`"
          class="flex items-center justify-between gap-4 p-4 border-b last:border-0 border-gray-100 dark:border-gray-800"
        >
          <div class="flex items-center gap-4 min-w-0">
            <div class="w-36 shrink-0 whitespace-nowrap font-medium text-gray-900 dark:text-white">
              {{ getInvoiceTitle(invoice) }}
            </div>
            <span
              v-if="invoice.status !== 'none'"
              :class="getStatusBadgeClass(invoice.status)"
              class="px-2 py-1 text-xs font-medium rounded-full shrink-0"
            >
              {{ getStatusLabel(invoice.status) }}
            </span>
            <span class="text-sm text-gray-500 dark:text-gray-400 shrink-0">
              {{ isPastDue(invoice.due_date) ? 'Venceu' : 'Vence' }}: {{ invoice.due_date ? formatDate(invoice.due_date) : '—' }}
            </span>
          </div>

          <div class="flex items-center gap-4 shrink-0">
            <div class="flex flex-col items-end gap-0.5">
              <span class="font-semibold text-gray-900 dark:text-white">
                {{ formatCurrency(invoice.total_amount) }}
              </span>
              <span v-if="getBreakdown(invoice).refunded > 0.005" class="text-xs text-amber-600 dark:text-amber-400">
                Estornos: {{ formatCurrency(getBreakdown(invoice).refunded) }}
              </span>
              <span v-if="getBreakdown(invoice).paid > 0.005" class="text-xs text-emerald-600 dark:text-emerald-400">
                Pago: {{ formatCurrency(getBreakdown(invoice).paid) }}
              </span>
            </div>
            <button
              @click="viewTransactions(invoice)"
              class="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-brand-600 bg-brand-50 rounded-lg hover:bg-brand-100 dark:text-brand-400 dark:bg-brand-900/20 dark:hover:bg-brand-900/30 transition-colors whitespace-nowrap"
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
          Este cartão ainda não possui faturas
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
import YearCarousel from "@/components/common/YearCarousel.vue";
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
// Tela sempre mostra um ano fechado (12 meses) — nada de "Todos os anos",
// nada de filtro por mês. Começa no ano atual.
const selectedYear = ref(new Date().getFullYear());

const currentPageTitle = ref("Faturas do Cartão");
const loading = ref(false);
const loadingInvoices = ref(false);
const creditCard = ref(null);
const invoices = ref([]);

const cardId = route.params.id as string;

// Computed

// Sempre os 12 meses do ano escolhido — usa a fatura real quando existe,
// senão sintetiza zerada: mês futuro (ou o atual) ainda não tem fatura
// gerada, mas conta como "Aberta" (é o mesmo que vai acontecer quando a
// fatura de verdade for criada). Mês passado sem fatura real fica sem badge.
const yearInvoices = computed(() => {
  const realByMonth = new Map(
    invoices.value.filter(inv => inv.year === selectedYear.value).map(inv => [inv.month, inv])
  );

  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;

  const months12 = [];
  for (let month = 12; month >= 1; month--) {
    const isFutureOrCurrent = (selectedYear.value as number) > currentYear
      || ((selectedYear.value as number) === currentYear && month >= currentMonth);
    months12.push(realByMonth.get(month) || {
      id: null,
      month,
      year: selectedYear.value,
      status: isFutureOrCurrent ? 'open' : 'none',
      total_amount: 0,
      due_date: null,
      credit_card_id: cardId,
    });
  }
  return months12;
});

const filteredInvoices = computed(() => yearInvoices.value);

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

const isPastDue = (dateString: string | null) => {
  if (!dateString) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(dateString) < today;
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
    paid: 'Paga',
    none: 'Sem Fatura'
  };
  return labels[status] || status;
};

const getStatusBadgeClass = (status: string) => {
  const classes = {
    open: 'text-blue-700 bg-blue-100 dark:text-blue-400 dark:bg-blue-900/20',
    closed: 'text-yellow-700 bg-yellow-100 dark:text-yellow-400 dark:bg-yellow-900/20',
    paid: 'text-green-700 bg-green-100 dark:text-green-400 dark:bg-green-900/20',
    none: 'text-gray-500 bg-gray-100 dark:text-gray-400 dark:bg-gray-800'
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
    await fetchInvoiceBreakdowns();
  } catch (error) {
    console.error('Erro ao buscar faturas:', error);
  } finally {
    loadingInvoices.value = false;
  }
};

// Estorno e pagamento são a mesma "forma" no banco (type='income',
// credit_card_id+invoice_id — CardTransactionModal.vue/
// RegisterInvoicePaymentModal.vue) — o que diferencia é só o pagamento estar
// linkado em "transfers" (perna de uma conta pagando a fatura). Sem esse
// link, é estorno de compra.
const invoiceBreakdown = ref<Record<string, { paid: number; refunded: number }>>({});

const fetchInvoiceBreakdowns = async () => {
  invoiceBreakdown.value = {};
  const invoiceIds = invoices.value.map((inv: any) => inv.id).filter(Boolean);
  if (!invoiceIds.length) return;

  const { data: credits, error: creditsErr } = await supabase
    .from('transactions')
    .select('id, invoice_id, amount')
    .eq('credit_card_id', cardId)
    .eq('type', 'income')
    .in('invoice_id', invoiceIds);
  if (creditsErr || !credits?.length) return;

  const creditIds = credits.map((c: any) => c.id);
  const { data: transfers } = await supabase
    .from('transfers')
    .select('destination_transaction_id')
    .in('destination_transaction_id', creditIds);
  const paidTxIds = new Set((transfers || []).map((t: any) => t.destination_transaction_id));

  const breakdown: Record<string, { paid: number; refunded: number }> = {};
  for (const c of credits) {
    if (!breakdown[c.invoice_id]) breakdown[c.invoice_id] = { paid: 0, refunded: 0 };
    if (paidTxIds.has(c.id)) {
      breakdown[c.invoice_id].paid += Number(c.amount);
    } else {
      breakdown[c.invoice_id].refunded += Number(c.amount);
    }
  }
  invoiceBreakdown.value = breakdown;
};

const getBreakdown = (invoice: any) => invoiceBreakdown.value[invoice.id] || { paid: 0, refunded: 0 };

const isTransactionsModalOpen = ref(false);
const selectedInvoiceForModal = ref<any>(null);
const invoiceTransactions = ref<any[]>([]);
const loadingInvoiceTransactions = ref(false);

const viewTransactions = async (invoice: any) => {
  selectedInvoiceForModal.value = invoice;
  isTransactionsModalOpen.value = true;
  invoiceTransactions.value = [];

  // Fatura sintética ("Sem Fatura") não tem id real — não existe transação
  // pra buscar, pula a query.
  if (!invoice.id) return;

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
