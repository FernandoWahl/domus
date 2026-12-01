<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <template #actions>
        <PageAddButton
          label="Nova assinatura"
          :items="[
            { label: 'Nova assinatura', action: () => router.push('/subscriptions/new') },
            { label: 'Detectar no histórico', action: openDetection },
          ]"
        />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <!-- Header com busca e filtros -->
      <div class="mb-6 space-y-4">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Gerencie suas assinaturas recorrentes e controle gastos mensais.
        </p>

        <!-- Filtros -->
        <div class="flex flex-col sm:flex-row gap-2">
          <!-- Busca -->
          <div class="relative flex-1">
            <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Buscar assinaturas..."
              class="h-11 w-full pl-10 pr-4 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <!-- Filtro por Status -->
          <div class="relative w-full sm:w-auto">
            <button
              @click="isStatusFilterOpen = !isStatusFilterOpen"
              class="h-11 w-full sm:w-auto flex items-center justify-between sm:justify-start gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors whitespace-nowrap"
              :class="{ 'border-brand-500 ring-1 ring-brand-500': isStatusFilterOpen || statusFilter }"
            >
              <span>{{ statusFilterLabel }}</span>
              <svg class="w-3 h-3 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
            </button>
            <div v-if="isStatusFilterOpen" class="absolute right-0 top-full mt-2 w-44 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 p-2">
              <div
                v-for="opt in [{ value: '', label: 'Todos os status' }, { value: 'active', label: 'Ativas' }, { value: 'inactive', label: 'Inativas' }]"
                :key="opt.value"
                class="flex items-center gap-2 px-2 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
                :class="{ 'bg-brand-50 dark:bg-brand-900/20': statusFilter === opt.value }"
                @click="statusFilter = opt.value; isStatusFilterOpen = false"
              >
                {{ opt.label }}
              </div>
            </div>
            <div v-if="isStatusFilterOpen" class="fixed inset-0 z-40" @click="isStatusFilterOpen = false"></div>
          </div>

          <!-- Filtro por Frequência -->
          <div class="relative w-full sm:w-auto">
            <button
              @click="isFrequencyFilterOpen = !isFrequencyFilterOpen"
              class="h-11 w-full sm:w-auto flex items-center justify-between sm:justify-start gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors whitespace-nowrap"
              :class="{ 'border-brand-500 ring-1 ring-brand-500': isFrequencyFilterOpen || frequencyFilter }"
            >
              <span>{{ frequencyFilterLabel }}</span>
              <svg class="w-3 h-3 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
            </button>
            <div v-if="isFrequencyFilterOpen" class="absolute right-0 top-full mt-2 w-44 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 p-2">
              <div
                v-for="opt in [{ value: '', label: 'Todas as frequências' }, { value: 'monthly', label: 'Mensal' }, { value: 'yearly', label: 'Anual' }, { value: 'weekly', label: 'Semanal' }]"
                :key="opt.value"
                class="flex items-center gap-2 px-2 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
                :class="{ 'bg-brand-50 dark:bg-brand-900/20': frequencyFilter === opt.value }"
                @click="frequencyFilter = opt.value; isFrequencyFilterOpen = false"
              >
                {{ opt.label }}
              </div>
            </div>
            <div v-if="isFrequencyFilterOpen" class="fixed inset-0 z-40" @click="isFrequencyFilterOpen = false"></div>
          </div>
        </div>
      </div>

      <LoadingSpinner v-if="loading" />

      <!-- Lista de Assinaturas -->
      <CardGrid v-else-if="filteredSubscriptions.length > 0">
        <ListCard v-for="subscription in filteredSubscriptions" :key="subscription.id" class="cursor-pointer" @click="router.push(`/subscriptions/${subscription.id}`)">
          <div class="flex items-start justify-between mb-3">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                :style="{ backgroundColor: (subscription.categories?.color || '#6b7280') + '33' }"
              >
                <VIcon
                  :name="subscription.categories?.icon_slug || 'fa-credit-card'"
                  class="w-4.5 h-4.5"
                  :style="{ color: subscription.categories?.color || '#6b7280' }"
                />
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h4 class="font-medium text-gray-900 dark:text-white truncate">{{ subscription.name }}</h4>
                  <span
                    v-if="!subscription.active"
                    class="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-red-500/20 text-red-500 dark:text-red-400 rounded-full shrink-0"
                  >
                    Inativa
                  </span>
                </div>
                <div class="flex items-center gap-1.5 text-xs text-gray-400 truncate">
                  <span>{{ subscription.accounts?.name || subscription.credit_cards?.name || 'Não definido' }}</span>
                  <span v-if="subscription.categories" class="w-1 h-1 bg-gray-300 rounded-full shrink-0"></span>
                  <span v-if="subscription.categories">{{ subscription.categories.name }}</span>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0" @click.stop>
              <IconButton v-role="'finance'" icon="edit" title="Editar" @click="router.push(`/subscriptions/${subscription.id}/edit`)" />
              <IconButton v-role="'finance'" icon="delete" variant="danger" title="Excluir" @click="confirmDelete(subscription)" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Valor</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(subscription.amount) }}</span>
            </div>
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">{{ getFrequencyLabel(subscription.frequency) }}</span>
              <span class="font-semibold text-gray-800 dark:text-white">
                {{ subscription.next_due_date ? formatDate(subscription.next_due_date) : '—' }}
              </span>
            </div>
          </div>
        </ListCard>
      </CardGrid>

      <!-- Empty State -->
      <EmptyState
        v-else-if="subscriptions.length === 0"
        title="Nenhuma assinatura encontrada"
        description='Use o botão "+" pra criar a primeira.'
      />

      <!-- Nenhum resultado encontrado -->
      <EmptyState
        v-else
        title="Nenhum resultado encontrado"
        description="Tente ajustar os filtros de busca"
      />
    </PageCard>


    <!-- Modal de Detalhes (Detalhes / Transações) -->
    <EntityDetailModal
      requires="finance"
      :show="transactionsModal.show"
      size="lg"
      :title="transactionsModal.subscription?.name || ''"
      :subtitle="transactionsModal.subscription ? getFrequencyLabel(transactionsModal.subscription.frequency) : ''"
      :icon-slug="transactionsModal.subscription?.categories?.icon_slug || 'fa-credit-card'"
      :avatar-color="transactionsModal.subscription?.categories?.color"
      :tabs="[
        { key: 'details', label: 'Detalhes' },
        { key: 'transactions', label: 'Transações', count: transactionsModal.transactions.length },
      ]"
      @close="router.push('/subscriptions')"
      @edit="transactionsModal.subscription && router.push(`/subscriptions/${transactionsModal.subscription.id}/edit`)"
      @delete="deleteFromDetail"
    >
      <template #details>
        <div class="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Valor</span>
            <span class="font-medium text-gray-800 dark:text-white">{{ formatCurrency(transactionsModal.subscription?.amount || 0) }}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Frequência</span>
            <span class="font-medium text-gray-800 dark:text-white capitalize">{{ getFrequencyLabel(transactionsModal.subscription?.frequency) }}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Método de pagamento</span>
            <span class="font-medium text-gray-800 dark:text-white">
              {{ transactionsModal.subscription?.accounts?.name || transactionsModal.subscription?.credit_cards?.name || 'Não definido' }}
            </span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Próximo vencimento</span>
            <span class="font-medium text-gray-800 dark:text-white">
              {{ transactionsModal.subscription?.next_due_date ? formatDate(transactionsModal.subscription.next_due_date) : '—' }}
            </span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Status</span>
            <span class="font-medium" :class="transactionsModal.subscription?.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'">
              {{ transactionsModal.subscription?.active ? 'Ativa' : 'Inativa' }}
            </span>
          </div>
        </div>
      </template>

      <template #chart>
        <div v-if="subscriptionMonthlyChartSeries[0].data.some((v: number) => v > 0)">
          <h4 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Pago por mês (últimos 6 meses)</h4>
          <apexchart type="bar" height="220" :options="subscriptionMonthlyChartOptions" :series="subscriptionMonthlyChartSeries" />
        </div>
      </template>

      <template #transactions>
        <TransactionMiniList
          :transactions="transactionsModal.transactions"
          :loading="transactionsModal.loading"
          empty-message="Nenhum lançamento vinculado a essa assinatura ainda."
          @select="openTransactionDetail"
        />
      </template>
    </EntityDetailModal>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="xl" :title="modal.isEdit ? 'Editar Assinatura' : 'Nova Assinatura'" @close="closeModal" :footer-close="false">
        <form id="subscription-form" @submit.prevent="saveSubscription" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
              <input
                v-model="modal.form.name"
                type="text"
                required
                placeholder="Ex: Netflix, Spotify..."
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Categoria</label>
              <CategoryPicker v-model="modal.form.category_id" :categories="categories" type="expense" />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Valor</label>
              <CurrencyInput v-model="modal.form.amount" required />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Frequência</label>
              <select
                v-model="modal.form.frequency"
                required
                class="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              >
                <option value="monthly">Mensal</option>
                <option value="yearly">Anual</option>
                <option value="weekly">Semanal</option>
              </select>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Próximo Vencimento</label>
              <div class="relative">
                <flat-pickr
                  v-model="modal.form.next_due_date"
                  :config="flatpickrConfig"
                  class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                  placeholder="dd/mm/aaaa"
                  @input="applyDateMask"
                />
                <span class="absolute text-gray-500 -translate-y-1/2 pointer-events-none right-3 top-1/2 dark:text-gray-400">
                  <svg class="fill-current" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M15.8333 3.33334H4.16667C3.24619 3.33334 2.5 4.07953 2.5 5.00001V16.6667C2.5 17.5872 3.24619 18.3333 4.16667 18.3333H15.8333C16.7538 18.3333 17.5 17.5872 17.5 16.6667V5.00001C17.5 4.07953 16.7538 3.33334 15.8333 3.33334Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M13.3333 1.66666V4.99999" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M6.66667 1.66666V4.99999" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M2.5 8.33334H17.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </span>
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Método de Pagamento</label>
              <select
                v-model="paymentMethod"
                @change="updatePaymentMethod"
                required
                class="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              >
                <option value="">Selecione o método</option>
                <option value="account">Conta Bancária</option>
                <option value="credit_card">Cartão de Crédito</option>
              </select>
            </div>
          </div>

          <div v-if="paymentMethod === 'account'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta</label>
            <AccountPicker v-model="modal.form.account_id" :accounts="accounts" />
          </div>

          <div v-if="paymentMethod === 'credit_card'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cartão de Crédito</label>
            <CreditCardPicker v-model="modal.form.credit_card_id" :cards="creditCards" />
          </div>

          <div class="col-span-2 space-y-4">
            <CheckboxSingle
              v-model="modal.form.active"
              id="is_active"
              label="Assinatura ativa"
            />
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="subscription-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <SubscriptionSuggestionsModal
      :show="detection.show"
      :loading="detection.loading"
      :candidates="detection.candidates"
      :categories="categories"
      :accounts="accounts"
      :credit-cards="creditCards"
      @close="detection.show = false"
      @created="fetchSubscriptions"
    />

    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Assinatura"
      :message="`Tem certeza que deseja excluir a assinatura: &quot;${deleteModal.subscription?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteSubscription"
    />

    <TransactionDetailsModal
      :show="showTransactionDetail"
      :transaction="selectedTransactionDetail"
      readonly
      @close="showTransactionDetail = false"
      @toggle-done="() => transactionsModal.subscription && goToTransactions(transactionsModal.subscription)"
      @switch-transaction="(tx: any) => selectedTransactionDetail = tx"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useQuickCreate } from '@/composables/useQuickCreate';
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import TransactionDetailsModal from '@/components/financial/TransactionDetailsModal.vue';
import EntityDetailModal from '@/components/common/EntityDetailModal.vue';
import TransactionMiniList from '@/components/common/TransactionMiniList.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import CreditCardPicker from '@/components/financial/CreditCardPicker.vue';
import CategoryPicker from '@/components/financial/CategoryPicker.vue';
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue';
import flatPickr from 'vue-flatpickr-component'
import 'flatpickr/dist/flatpickr.css'
import { Portuguese } from 'flatpickr/dist/l10n/pt.js'
import PageCard from '@/components/ui/PageCard.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import ListCard from '@/components/ui/ListCard.vue';
import IconButton from '@/components/ui/IconButton.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import SubscriptionSuggestionsModal from '@/components/subscriptions/SubscriptionSuggestionsModal.vue';
import { fetchSubscriptionCandidates, type SubscriptionCandidate } from '@/composables/useSubscriptionDetection';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { formatDateBR } from '@/utils/recurrence';

const router = useRouter();
const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { user } = useAuth();
const { error: showToastError } = useToast();

// Modal de Detalhes (Detalhes / Transações) — sincronizado com
// /subscriptions/:id (edição continua em /subscriptions/:id/edit).
const transactionsModal = ref<{ show: boolean; loading: boolean; subscription: any; transactions: any[] }>({
  show: false,
  loading: false,
  subscription: null,
  transactions: [],
});

const goToTransactions = async (subscription: any) => {
  transactionsModal.value = { show: true, loading: true, subscription, transactions: [] };
  try {
    const { data, error: err } = await supabase
      .from('transactions')
      .select(`
        id, date, merchant_name, amount, type, account_id, credit_card_id,
        categories:category_resolved(id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (name),
        credit_cards (name),
        transaction_tags ( tags (id, name, color) )
      `)
      .eq('subscription_id', subscription.id)
      .order('date', { ascending: false })
      .limit(200);
    if (err) throw err;
    transactionsModal.value.transactions = data || [];
  } catch (err: any) {
    console.error('Erro ao buscar lançamentos da assinatura:', err);
    showToastError('Erro ao carregar lançamentos.');
  } finally {
    transactionsModal.value.loading = false;
  }
};

const selectedTransactionDetail = ref<any>(null);
const showTransactionDetail = ref(false);

const openTransactionDetail = async (txId: string) => {
  showTransactionDetail.value = true;
  selectedTransactionDetail.value = null;
  const { data } = await supabase
    .from('transactions')
    .select(`
      *,
      categories:category_resolved(id, name, color, icon_slug),
      accounts:accounts!transactions_account_id_fkey (id, name),
      credit_cards (id, name, brand, last_4_digits),
      invoices (id, month, year, status),
      transaction_tags ( tags (id, name, color) )
    `)
    .eq('id', txId)
    .maybeSingle();
  selectedTransactionDetail.value = data;
};

// Gasto por mês, últimos 6 meses — a partir dos lançamentos já carregados
// no modal (não busca de novo).
const subscriptionMonthlyChartSeries = computed(() => {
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
  return [{ name: 'Pago', data: months.map(m => totals[m]) }];
});

const subscriptionMonthlyChartOptions = computed(() => ({
  chart: { toolbar: { show: false }, fontFamily: 'inherit' },
  plotOptions: { bar: { borderRadius: 4, columnWidth: '50%' } },
  colors: ['#ef4444'],
  dataLabels: { enabled: false },
  xaxis: {
    categories: (() => {
      const now = new Date();
      const labels: string[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        labels.push(d.toLocaleDateString('pt-BR', { month: 'short' }));
      }
      return labels;
    })(),
  },
  yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
  grid: { strokeDashArray: 4 },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const currentWorkspace = computed(() => workspaceStore.currentWorkspace);

const currentPageTitle = 'Assinaturas';

// Estados principais
const loading = ref(false);
const subscriptions = ref<any[]>([]);

// Filtros
const searchQuery = ref('');
const statusFilter = ref('');
const frequencyFilter = ref('');
const isStatusFilterOpen = ref(false);
const isFrequencyFilterOpen = ref(false);

const statusFilterLabel = computed(() => {
  if (statusFilter.value === 'active') return 'Ativas';
  if (statusFilter.value === 'inactive') return 'Inativas';
  return 'Todos os status';
});
const frequencyFilterLabel = computed(() => {
  if (frequencyFilter.value === 'monthly') return 'Mensal';
  if (frequencyFilter.value === 'yearly') return 'Anual';
  if (frequencyFilter.value === 'weekly') return 'Semanal';
  return 'Todas as frequências';
});

// Assinaturas filtradas
const filteredSubscriptions = computed(() => {
  let filtered = subscriptions.value;

  // Filtro por busca
  if (searchQuery.value) {
    const search = searchQuery.value.toLowerCase();
    filtered = filtered.filter(sub => 
      sub.name.toLowerCase().includes(search) ||
      sub.categories?.name?.toLowerCase().includes(search) ||
      sub.accounts?.name?.toLowerCase().includes(search) ||
      sub.credit_cards?.name?.toLowerCase().includes(search)
    );
  }

  // Filtro por status
  if (statusFilter.value) {
    const isActive = statusFilter.value === 'active';
    filtered = filtered.filter(sub => sub.active === isActive);
  }

  // Filtro por frequência
  if (frequencyFilter.value) {
    filtered = filtered.filter(sub => sub.frequency === frequencyFilter.value);
  }

  return filtered;
});

const flatpickrConfig = computed(() => ({
  dateFormat: 'd/m/Y',
  altInput: false,
  wrap: false,
  static: false,
  position: 'auto' as const,
  allowInput: true,
  locale: Portuguese,
  // Só trava datas passadas ao criar: na edição o vencimento atual pode já
  // ter passado e o flatpickr o descartaria (campo vazio).
  minDate: modal.value.isEdit ? undefined : 'today',
  // Sem isso o flatpickr usa o <input type="date"> nativo no celular.
  disableMobile: true,
}));

const applyDateMask = (event: Event) => {
  const input = event.target as HTMLInputElement;
  let value = input.value.replace(/\D/g, '');
  
  if (value.length >= 2) {
    value = value.substring(0, 2) + '/' + value.substring(2);
  }
  if (value.length >= 5) {
    value = value.substring(0, 5) + '/' + value.substring(5, 9);
  }
  
  // Validar se a data é futura quando completa (dd/mm/yyyy)
  if (value.length === 10) {
    const [day, month, year] = value.split('/');
    const inputDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    if (inputDate < today) {
      showToastError('A data do próximo vencimento deve ser hoje ou uma data futura.');
      input.value = '';
      if (modal.value.form) {
        modal.value.form.next_due_date = '';
      }
      return;
    }
  }

  input.value = value;
  if (modal.value.form) {
    modal.value.form.next_due_date = value;
  }
};

// Estados
const accounts = ref<any[]>([]);
const creditCards = ref<any[]>([]);
const categories = ref<any[]>([]);

// Form padrão para reset
const getDefaultForm = (): {
  name: string;
  amount: number;
  frequency: string;
  day_of_month: number | null;
  start_date: string;
  next_due_date: string;
  account_id: string | null;
  credit_card_id: string | null;
  category_id: string | null;
  active: boolean;
} => ({
  name: '',
  amount: 0,
  frequency: 'monthly',
  day_of_month: null,
  start_date: '',
  next_due_date: '',
  account_id: null,
  credit_card_id: null,
  category_id: null,
  active: true
});

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  subscriptionId: null,
  form: getDefaultForm()
});

const deleteModal = ref({
  show: false,
  loading: false,
  subscription: null as any
});

const paymentMethod = ref('');

const updatePaymentMethod = () => {
  modal.value.form.account_id = null;
  modal.value.form.credit_card_id = null;
};

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
};

// Coluna date ("2026-11-11") não tem fuso: new Date() a lê como meia-noite UTC
// e no horário de Brasília cai no dia anterior — formatar pela string.
const formatDate = (dateString: string) => formatDateBR(dateString);

// "11/11/2026" (campo do formulário) → "2026-11-11" (banco); null se incompleta.
const brDateToIso = (br: string): string | null => {
  const [day, month, year] = String(br ?? '').split('/');
  if (!day || !month || !year || year.length !== 4) return null;
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
};

const getFrequencyLabel = (frequency: string) => {
  const labels: Record<string, string> = {
    'monthly': 'mensal',
    'yearly': 'anual',
    'weekly': 'semanal'
  };
  return labels[frequency] || frequency;
};

// Funções auxiliares para modal
const resetModal = () => {
  modal.value = {
    show: false,
    loading: false,
    isEdit: false,
    subscriptionId: null,
    form: getDefaultForm()
  };
  paymentMethod.value = '';
};

const openCreateModal = () => {
  resetModal();
  modal.value.show = true;
};

const openEditModal = (subscription: any) => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    subscriptionId: subscription.id,
    form: {
      name: subscription.name,
      amount: subscription.amount,
      frequency: subscription.frequency,
      day_of_month: subscription.day_of_month ?? null,
      start_date: subscription.start_date ?? '',
      // O flat-pickr trabalha em d/m/Y; o banco devolve ISO e ele não lê.
      next_due_date: formatDateBR(subscription.next_due_date),
      account_id: subscription.account_id,
      credit_card_id: subscription.credit_card_id,
      category_id: subscription.category_id,
      active: subscription.active
    }
  };
  
  // Definir método de pagamento
  if (subscription.account_id) {
    paymentMethod.value = 'account';
  } else if (subscription.credit_card_id) {
    paymentMethod.value = 'credit_card';
  }
};

const closeModal = () => {
  if (route.path.includes('/edit') || route.path === '/subscriptions/new') router.push('/subscriptions');
  resetModal();
};

// Sincroniza criação (/subscriptions/new), detalhe (/subscriptions/:id) e
// edição (/subscriptions/:id/edit) com a URL.
watch(() => route.path, (newPath) => {
  transactionsModal.value.show = false;
  if (newPath === '/subscriptions/new') {
    openCreateModal();
    return;
  }
  const editMatch = newPath.match(/^\/subscriptions\/([^/]+)\/edit$/);
  const detailMatch = newPath.match(/^\/subscriptions\/([^/]+)$/);
  if (editMatch) {
    const sub = subscriptions.value.find(s => s.id === editMatch[1]);
    if (sub) openEditModal(sub);
  } else if (detailMatch) {
    modal.value.show = false;
    const sub = subscriptions.value.find(s => s.id === detailMatch[1]);
    if (sub) goToTransactions(sub);
  } else {
    modal.value.show = false;
  }
}, { immediate: true });

watch(subscriptions, () => {
  const editMatch = route.path.match(/^\/subscriptions\/([^/]+)\/edit$/);
  const detailMatch = route.path.match(/^\/subscriptions\/([^/]+)$/);
  if (editMatch && !modal.value.show) {
    const sub = subscriptions.value.find(s => s.id === editMatch[1]);
    if (sub) openEditModal(sub);
  } else if (detailMatch && !transactionsModal.value.show) {
    const sub = subscriptions.value.find(s => s.id === detailMatch[1]);
    if (sub) goToTransactions(sub);
  }
});

const saveSubscription = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;
  try {
    const formData: any = { ...modal.value.form };

    // Datas vazias saem do payload; o vencimento volta de d/m/Y pro ISO do banco.
    if (!formData.next_due_date) {
      delete formData.next_due_date;
    } else {
      const iso = brDateToIso(formData.next_due_date);
      if (!iso) throw new Error('Informe o próximo vencimento no formato dd/mm/aaaa.');
      formData.next_due_date = iso;
      // Mensal: o dia do vencimento é o day_of_month.
      formData.day_of_month = formData.frequency === 'monthly' ? Number(iso.slice(8, 10)) : null;
    }
    if (!formData.start_date) delete formData.start_date;

    if (modal.value.isEdit) {
      const { error } = await supabase
        .from('subscriptions')
        .update(formData)
        .eq('id', modal.value.subscriptionId);

      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('subscriptions')
        .insert({ ...formData, workspace_id: currentWorkspace.value.id });

      if (error) throw error;
    }

    await fetchSubscriptions();
    closeModal();
  } catch (err: any) {
    console.error('Erro ao salvar assinatura:', err);
    showToastError('Erro ao salvar assinatura: ' + (err.message || 'Erro desconhecido'));
  } finally {
    modal.value.loading = false;
  }
};

const confirmDelete = (subscription: any) => {
  deleteModal.value = {
    show: true,
    loading: false,
    subscription
  };
};

const deleteFromDetail = () => {
  const subscription = transactionsModal.value.subscription;
  if (!subscription) return;
  router.push('/subscriptions');
  confirmDelete(subscription);
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.subscription = null;
};

const deleteSubscription = async () => {
  if (!deleteModal.value.subscription) return;

  deleteModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('subscriptions')
      .delete()
      .eq('id', deleteModal.value.subscription.id);

    if (error) throw error;

    await fetchSubscriptions();
    closeDeleteModal();
  } catch (err: any) {
    console.error('Erro ao excluir assinatura:', err);
    showToastError('Erro ao excluir assinatura: ' + (err.message || 'Erro desconhecido'));
  } finally {
    deleteModal.value.loading = false;
  }
};

// "Detectar no histórico": cobranças recorrentes que ainda não são
// assinatura (edge function detect-subscriptions).
const detection = ref<{ show: boolean; loading: boolean; candidates: SubscriptionCandidate[] }>({
  show: false, loading: false, candidates: []
});

const openDetection = async () => {
  if (!currentWorkspace.value) return;
  detection.value = { show: true, loading: true, candidates: [] };
  try {
    detection.value.candidates = await fetchSubscriptionCandidates(currentWorkspace.value.id);
  } catch (err) {
    console.error('Erro ao detectar assinaturas:', err);
    showToastError((err as { message?: string })?.message || 'Não foi possível detectar assinaturas.');
    detection.value.show = false;
  } finally {
    detection.value.loading = false;
  }
};

const fetchSubscriptions = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('subscriptions')
      .select(`
        *,
        categories:category_resolved(name, icon_slug, color),
        accounts(name, institutions(name, logo_base64)),
        credit_cards(name, brand, institutions(name, logo_base64))
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    subscriptions.value = data || [];
  } catch (err) {
    console.error('Erro ao buscar assinaturas:', err);
  } finally {
    loading.value = false;
  }
};

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('accounts')
      .select(`
        id,
        name,
        archived,
        institutions (
          logo_base64
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name');

    if (error) throw error;
    accounts.value = data || [];
  } catch (err) {
    console.error('Erro ao buscar contas:', err);
  }
};

const fetchCreditCards = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('credit_cards')
      .select('id, name, brand, archived')
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name');

    if (error) throw error;
    creditCards.value = data || [];
  } catch (err) {
    console.error('Erro ao buscar cartões:', err);
  }
};

const fetchCategories = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('categories_resolved')
      .select('id, name, type, icon_slug, color, parent_id')
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name');

    if (error) throw error;
    categories.value = data || [];
  } catch (err) {
    console.error('Erro ao buscar categorias:', err);
  }
};

onMounted(() => {
  if (currentWorkspace.value) {
    fetchSubscriptions();
    fetchAccounts();
    fetchCreditCards();
    fetchCategories();
  }
});

// "+" do menu (Nova assinatura).
useQuickCreate(() => openCreateModal());
</script>

<style scoped>
/* Remove incrementadores dos campos numéricos */
input[type="number"]::-webkit-outer-spin-button,
input[type="number"]::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

input[type="number"] {
  -moz-appearance: textfield;
}

/* Melhorar contraste das setas do Flatpickr */
:deep(.flatpickr-calendar .flatpickr-prev-month),
:deep(.flatpickr-calendar .flatpickr-next-month) {
  color: #ffffff !important;
  fill: #ffffff !important;
  opacity: 1 !important;
}

:deep(.flatpickr-calendar .flatpickr-prev-month svg),
:deep(.flatpickr-calendar .flatpickr-next-month svg) {
  fill: #ffffff !important;
  stroke: #ffffff !important;
}

:deep(.flatpickr-calendar .flatpickr-prev-month:hover),
:deep(.flatpickr-calendar .flatpickr-next-month:hover) {
  color: #e5e7eb !important;
  fill: #e5e7eb !important;
}
</style>

<style>
/* Melhorar contraste das setas do Flatpickr - CSS global */
.flatpickr-current-month .numInputWrapper span.arrowUp:after {
  border-bottom-color: #ffffff !important;
}

.flatpickr-current-month .numInputWrapper span.arrowDown:after {
  border-top-color: #ffffff !important;
}

.flatpickr-current-month .numInputWrapper span.arrowUp:hover:after {
  border-bottom-color: #e5e7eb !important;
}

.flatpickr-current-month .numInputWrapper span.arrowDown:hover:after {
  border-top-color: #e5e7eb !important;
}

/* Diminuir tamanho do Flatpickr com scale */
.flatpickr-calendar {
  transform: scale(0.8) !important;
  transform-origin: top left !important;
}

/* Estilizar datas desabilitadas */
.flatpickr-calendar .flatpickr-day.flatpickr-disabled {
  color: #d1d5db !important;
  cursor: not-allowed !important;
  opacity: 0.4 !important;
}

.flatpickr-calendar .flatpickr-day.flatpickr-disabled:hover {
  background-color: transparent !important;
  color: #d1d5db !important;
}
</style>
