<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <!-- Header com busca e filtros -->
      <div class="mb-6 space-y-4">
        <div class="flex items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie suas assinaturas recorrentes e controle gastos mensais.
          </p>
          <button
            @click="openCreateModal"
            class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
            Nova Assinatura
          </button>
        </div>

        <!-- Filtros -->
        <div class="flex flex-col sm:flex-row gap-4">
          <!-- Busca -->
          <div class="flex-1">
            <div class="relative">
              <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Buscar assinaturas..."
                class="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>
          </div>

          <!-- Filtro por Status -->
          <select
            v-model="statusFilter"
            class="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          >
            <option value="">Todos os status</option>
            <option value="active">Ativas</option>
            <option value="inactive">Inativas</option>
          </select>

          <!-- Filtro por Frequência -->
          <select
            v-model="frequencyFilter"
            class="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          >
            <option value="">Todas as frequências</option>
            <option value="monthly">Mensal</option>
            <option value="yearly">Anual</option>
            <option value="weekly">Semanal</option>
          </select>
        </div>
      </div>

      <!-- Lista de Assinaturas -->
      <CardGrid v-if="filteredSubscriptions.length > 0">
        <ListCard v-for="subscription in filteredSubscriptions" :key="subscription.id">
          <div class="flex items-start justify-between mb-3">
            <div class="flex-1">
              <div class="flex items-center gap-2 mb-1">
                <h3 class="text-lg font-semibold text-gray-900 dark:text-white">{{ subscription.name }}</h3>
                <span 
                  v-if="!subscription.active"
                  class="px-2 py-1 text-xs bg-red-100 text-red-800 rounded-full dark:bg-red-900/20 dark:text-red-400"
                >
                  Inativa
                </span>
              </div>
              
              <!-- Categoria -->
              <div v-if="subscription.categories" class="flex items-center gap-1 mb-2">
                <VIcon 
                  v-if="subscription.categories.icon_slug"
                  :name="subscription.categories.icon_slug" 
                  class="w-4 h-4"
                  :style="{ color: subscription.categories.color }"
                />
                <svg v-else class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                </svg>
                <span class="text-sm text-gray-500 dark:text-gray-400">{{ subscription.categories.name }}</span>
              </div>
              
              <!-- Método de pagamento -->
              <div class="flex items-center gap-1 mb-2">
                <!-- Ícone da conta -->
                <div v-if="subscription.accounts?.institutions?.logo_base64" 
                     class="w-4 h-4 rounded overflow-hidden">
                  <img :src="subscription.accounts.institutions.logo_base64" alt="" class="w-full h-full object-cover" />
                </div>
                <!-- Ícone do cartão -->
                <VIcon 
                  v-else-if="subscription.credit_cards?.brand"
                  :name="getBrandIcon(subscription.credit_cards.brand)" 
                  class="w-4 h-4 text-blue-600"
                />
                <svg v-else class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
                <span class="text-sm text-gray-500 dark:text-gray-400">
                  {{ subscription.accounts?.name || subscription.credit_cards?.name || 'Não definido' }}
                </span>
              </div>
              
              <!-- Frequência e próximo vencimento -->
              <div class="flex items-center gap-4 text-sm text-gray-500 dark:text-gray-400">
                <span class="capitalize">{{ getFrequencyLabel(subscription.frequency) }}</span>
                <span v-if="subscription.next_due_date">
                  Próximo: {{ formatDate(subscription.next_due_date) }}
                </span>
              </div>
            </div>
            
            <div class="flex flex-col items-end gap-2">
              <p class="text-lg font-semibold text-gray-900 dark:text-white">
                {{ formatCurrency(subscription.amount) }}
              </p>
              <div class="flex gap-2">
                <IconButton icon="edit" title="Editar" @click="openEditModal(subscription)" />
                <IconButton icon="delete" variant="danger" title="Excluir" @click="confirmDelete(subscription)" />
              </div>
            </div>
          </div>
        </ListCard>
      </CardGrid>

      <!-- Empty State -->
      <EmptyState
        v-else-if="subscriptions.length === 0 && !loading"
        title="Nenhuma assinatura encontrada"
        description="Crie sua primeira assinatura recorrente"
      />

      <!-- Nenhum resultado encontrado -->
      <EmptyState
        v-else-if="filteredSubscriptions.length === 0 && subscriptions.length > 0"
        title="Nenhum resultado encontrado"
        description="Tente ajustar os filtros de busca"
      />
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="xl" :title="modal.isEdit ? 'Editar Assinatura' : 'Nova Assinatura'" @close="closeModal">
        <form @submit.prevent="saveSubscription" class="space-y-4">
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
              <div class="relative">
                <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                  <div v-if="modal.form.category_id" class="w-5 h-5 rounded overflow-hidden flex items-center justify-center" :style="{ backgroundColor: getSelectedCategory()?.color }">
                    <VIcon :name="getSelectedCategory()?.icon_slug || 'fa-tag'" class="w-3 h-3 text-white" />
                  </div>
                  <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                  </svg>
                </span>
                <input
                  v-model="categorySearch"
                  @focus="showCategoryDropdown = true; filterCategories()"
                  @blur="hideCategoryDropdown"
                  @input="filterCategories"
                  type="text"
                  required
                  placeholder="Buscar categoria..."
                  class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                />
                
                <!-- Dropdown -->
                <div
                  v-if="showCategoryDropdown"
                  class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
                >
                  <div
                    @mousedown="selectCategory(null)"
                    class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                  >
                    <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
                      <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                      </svg>
                    </div>
                    <span class="text-gray-500 dark:text-gray-400">Nenhuma categoria</span>
                  </div>
                  <div
                    v-for="category in filteredCategories"
                    :key="category.id"
                    @mousedown="selectCategory(category)"
                    class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                    :class="{ 'pl-8': category.parent_id }"
                  >
                    <div class="w-6 h-6 rounded-lg mr-3 flex items-center justify-center" :style="{ backgroundColor: category.color }">
                      <VIcon :name="category.icon_slug || 'fa-tag'" class="w-4 h-4 text-white" />
                    </div>
                    <span class="text-gray-900 dark:text-white">
                      {{ category.name }}
                    </span>
                  </div>
                </div>
              </div>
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
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                <div v-if="modal.form.account_id" class="w-5 h-5 rounded overflow-hidden">
                  <img :src="getSelectedAccount()?.institutions?.logo_base64" alt="" class="w-full h-full object-cover" />
                </div>
                <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
              </span>
              <input
                v-model="accountSearch"
                @focus="showAccountDropdown = true; filterAccounts()"
                @blur="hideAccountDropdown"
                @input="filterAccounts"
                type="text"
                required
                placeholder="Buscar conta..."
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              
              <!-- Dropdown -->
              <div
                v-if="showAccountDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  @mousedown="selectAccount(null)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
                    <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                    </svg>
                  </div>
                  <span class="text-gray-500 dark:text-gray-400">Nenhuma conta</span>
                </div>
                <div
                  v-for="account in filteredAccounts"
                  :key="account.id"
                  @mousedown="selectAccount(account)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded-lg overflow-hidden mr-3">
                    <img v-if="account.institutions?.logo_base64" :src="account.institutions.logo_base64" alt="" class="w-full h-full object-cover" />
                    <svg v-else class="w-4 h-4 text-gray-600 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                    </svg>
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ account.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="paymentMethod === 'credit_card'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cartão de Crédito</label>
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                <div v-if="modal.form.credit_card_id" class="w-5 h-5 rounded overflow-hidden">
                  <VIcon :name="getBrandIcon(getSelectedCreditCard()?.brand)" class="w-5 h-5 text-gray-600 dark:text-gray-300" />
                </div>
                <VIcon v-else name="fa-credit-card" class="w-5 h-5" />
              </span>
              <input
                v-model="creditCardSearch"
                @focus="showCreditCardDropdown = true; filterCreditCards()"
                @blur="hideCreditCardDropdown"
                @input="filterCreditCards"
                type="text"
                required
                placeholder="Buscar cartão..."
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              
              <!-- Dropdown -->
              <div
                v-if="showCreditCardDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  @mousedown="selectCreditCard(null)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
                    <VIcon name="fa-credit-card" class="w-4 h-4 text-gray-400" />
                  </div>
                  <span class="text-gray-500 dark:text-gray-400">Nenhum cartão</span>
                </div>
                <div
                  v-for="card in filteredCreditCards"
                  :key="card.id"
                  @mousedown="selectCreditCard(card)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded-lg mr-3 flex items-center justify-center">
                    <VIcon :name="getBrandIcon(card.brand)" class="w-4 h-4 text-gray-600 dark:text-gray-300" />
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ card.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="col-span-2 space-y-4">
            <CheckboxSingle
              v-model="modal.form.active"
              id="is_active"
              label="Assinatura ativa"
            />
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" size="sm" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" variant="primary" size="sm" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </form>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Assinatura"
      :message="`Tem certeza que deseja excluir a assinatura: &quot;${deleteModal.subscription?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteSubscription"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue';
import flatPickr from 'vue-flatpickr-component'
import 'flatpickr/dist/flatpickr.css'
import { Portuguese } from 'flatpickr/dist/l10n/pt.js'
import PageCard from '@/components/ui/PageCard.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import ListCard from '@/components/ui/ListCard.vue';
import IconButton from '@/components/ui/IconButton.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';

const workspaceStore = useWorkspaceStore();
const { user } = useAuth();
const { error: showToastError } = useToast();

const currentWorkspace = computed(() => workspaceStore.currentWorkspace);

const currentPageTitle = 'Assinaturas';

// Estados principais
const loading = ref(false);
const subscriptions = ref<any[]>([]);

// Filtros
const searchQuery = ref('');
const statusFilter = ref('');
const frequencyFilter = ref('');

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

const flatpickrConfig = {
  dateFormat: 'd/m/Y',
  altInput: false,
  wrap: false,
  static: false,
  position: 'auto' as const,
  allowInput: true,
  locale: Portuguese,
  minDate: 'today',
};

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

// Estados para dropdown de categoria
const showCategoryDropdown = ref(false);
const categorySearch = ref('');
const filteredCategories = ref<any[]>([]);

// Estados para dropdown de conta
const showAccountDropdown = ref(false);
const accountSearch = ref('');
const filteredAccounts = ref<any[]>([]);

// Estados para dropdown de cartão
const showCreditCardDropdown = ref(false);
const creditCardSearch = ref('');
const filteredCreditCards = ref<any[]>([]);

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

const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString('pt-BR');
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
  categorySearch.value = '';
  accountSearch.value = '';
  creditCardSearch.value = '';
  showCategoryDropdown.value = false;
  showAccountDropdown.value = false;
  showCreditCardDropdown.value = false;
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
      next_due_date: subscription.next_due_date,
      account_id: subscription.account_id,
      credit_card_id: subscription.credit_card_id,
      category_id: subscription.category_id,
      active: subscription.active
    }
  };
  
  // Definir método de pagamento
  if (subscription.account_id) {
    paymentMethod.value = 'account';
    const account = accounts.value.find(a => a.id === subscription.account_id);
    if (account) {
      accountSearch.value = account.name;
    }
  } else if (subscription.credit_card_id) {
    paymentMethod.value = 'credit_card';
    const card = creditCards.value.find(c => c.id === subscription.credit_card_id);
    if (card) {
      creditCardSearch.value = card.name;
    }
  }
  
  // Definir categoria
  const category = categories.value.find(c => c.id === subscription.category_id);
  if (category) {
    categorySearch.value = category.name;
  }
};

const closeModal = () => {
  resetModal();
};

const saveSubscription = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;
  try {
    if (modal.value.isEdit) {
      const { error } = await supabase
        .from('subscriptions')
        .update(modal.value.form)
        .eq('id', modal.value.subscriptionId);

      if (error) throw error;
    } else {
      const formData: any = { ...modal.value.form };

      // Remover campos de data vazios
      if (!formData.next_due_date || formData.next_due_date === '') {
        delete formData.next_due_date;
      } else {
        // Converter data do formato brasileiro para ISO
        const [day, month, year] = formData.next_due_date.split('/');
        if (day && month && year) {
          formData.next_due_date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
          
          // Se frequência for mensal, definir day_of_month baseado na data
          if (formData.frequency === 'monthly') {
            formData.day_of_month = parseInt(day);
          } else {
            formData.day_of_month = null;
          }
        }
      }
      
      if (!formData.start_date || formData.start_date === '') {
        delete formData.start_date;
      }
      
      const dataToInsert = {
        ...formData,
        workspace_id: currentWorkspace.value.id
      };
      
      const { error } = await supabase
        .from('subscriptions')
        .insert(dataToInsert);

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

const fetchSubscriptions = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('subscriptions')
      .select(`
        *,
        categories(name, icon_slug, color),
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
    filterAccounts();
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
    filterCreditCards();
  } catch (err) {
    console.error('Erro ao buscar cartões:', err);
  }
};

const fetchCategories = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('categories')
      .select('id, name, icon_slug, color, parent_id')
      .or(`workspace_id.eq.${currentWorkspace.value.id},workspace_id.is.null`)
      .order('name');

    if (error) throw error;
    categories.value = data || [];
    
    // Organizar em árvore hierárquica como em /categories
    const buildFlatTree = (parentId: string | null = null): any[] => {
      const result: any[] = [];
      const children = (data || []).filter((cat: any) => cat.parent_id === parentId);

      for (const category of children) {
        result.push(category);
        result.push(...buildFlatTree(category.id));
      }

      return result;
    };
    
    filteredCategories.value = buildFlatTree();
  } catch (err) {
    console.error('Erro ao buscar categorias:', err);
  }
};

const filterCategories = () => {
  const search = categorySearch.value.toLowerCase();
  if (!search) {
    // Reorganizar em árvore quando não há busca
    const buildFlatTree = (parentId: string | null = null): any[] => {
      const result: any[] = [];
      const children = categories.value.filter((cat: any) => cat.parent_id === parentId);

      for (const category of children) {
        result.push(category);
        result.push(...buildFlatTree(category.id));
      }

      return result;
    };
    
    filteredCategories.value = buildFlatTree();
  } else {
    filteredCategories.value = categories.value.filter(cat => 
      cat.name.toLowerCase().includes(search)
    );
  }
};

const selectCategory = (category: any) => {
  if (category) {
    modal.value.form.category_id = category.id;
    categorySearch.value = category.name;
  } else {
    modal.value.form.category_id = null;
    categorySearch.value = '';
  }
  showCategoryDropdown.value = false;
};

const hideCategoryDropdown = () => {
  setTimeout(() => {
    showCategoryDropdown.value = false;
  }, 200);
};

const getSelectedCategory = () => {
  return categories.value.find(c => c.id === modal.value.form.category_id);
};

const getSelectedAccount = () => {
  return accounts.value.find(a => a.id === modal.value.form.account_id);
};

// Array de bandeiras (copiado de CreditCards.vue)
const brands = [
  { name: 'Visa', icon: 'fa-cc-visa' },
  { name: 'Mastercard', icon: 'fa-cc-mastercard' },
  { name: 'Elo', icon: 'fa-credit-card' },
  { name: 'American Express', icon: 'fa-cc-amex' },
  { name: 'Hipercard', icon: 'fa-credit-card' }
];

const getBrandIcon = (brandName: string) => {
  const brand = brands.find(b => b.name === brandName);
  return brand?.icon || 'fa-credit-card';
};

const getSelectedCreditCard = () => {
  return creditCards.value.find(c => c.id === modal.value.form.credit_card_id);
};

const filterAccounts = () => {
  const search = accountSearch.value.toLowerCase();
  // Esconde contas arquivadas, exceto a já selecionada na assinatura (edição).
  const visible = accounts.value.filter(acc => !acc.archived || acc.id === modal.value.form.account_id);
  filteredAccounts.value = search
    ? visible.filter(acc => acc.name.toLowerCase().includes(search))
    : visible;
};

const selectAccount = (account: any) => {
  if (account) {
    modal.value.form.account_id = account.id;
    accountSearch.value = account.name;
  } else {
    modal.value.form.account_id = null;
    accountSearch.value = '';
  }
  showAccountDropdown.value = false;
};

const hideAccountDropdown = () => {
  setTimeout(() => {
    showAccountDropdown.value = false;
  }, 200);
};

const filterCreditCards = () => {
  const search = creditCardSearch.value.toLowerCase();
  // Esconde cartões arquivados, exceto o já selecionado na assinatura (edição).
  const visible = creditCards.value.filter(card => !card.archived || card.id === modal.value.form.credit_card_id);
  filteredCreditCards.value = search
    ? visible.filter(card => card.name.toLowerCase().includes(search))
    : visible;
};

const selectCreditCard = (card: any) => {
  if (card) {
    modal.value.form.credit_card_id = card.id;
    creditCardSearch.value = card.name;
  } else {
    modal.value.form.credit_card_id = null;
    creditCardSearch.value = '';
  }
  showCreditCardDropdown.value = false;
};

const hideCreditCardDropdown = () => {
  setTimeout(() => {
    showCreditCardDropdown.value = false;
  }, 200);
};

onMounted(() => {
  if (currentWorkspace.value) {
    fetchSubscriptions();
    fetchAccounts();
    fetchCreditCards();
    fetchCategories();
  }
});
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
