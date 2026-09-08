<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <div
      class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6"
    >
      <!-- Header com busca e filtros -->
      <div class="mb-6 space-y-4">
        <div class="flex items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Organize suas transações com tags personalizadas.
          </p>
        </div>

        <!-- Filtros em Tabs -->
        <div class="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <!-- Toggle Status (mesmo layout de Orçamentos/Categorias) -->
          <div class="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl w-fit">
            <button
              type="button"
              @click="statusFilter = 'all'"
              class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
              :class="statusFilter === 'all' ? 'bg-white dark:bg-gray-700 text-brand-600 dark:text-brand-400 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
            >
              Todas
              <span class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-600 rounded-full">{{ tags.length }}</span>
            </button>
            <button
              type="button"
              @click="statusFilter = 'used'"
              class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
              :class="statusFilter === 'used' ? 'bg-white dark:bg-gray-700 text-brand-600 dark:text-brand-400 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
            >
              Em uso
              <span class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-600 rounded-full">{{ tags.filter(t => (t.usage_count || 0) > 0).length }}</span>
            </button>
            <button
              type="button"
              @click="statusFilter = 'unused'"
              class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
              :class="statusFilter === 'unused' ? 'bg-white dark:bg-gray-700 text-brand-600 dark:text-brand-400 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
            >
              Sem uso
              <span class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-600 rounded-full">{{ tags.filter(t => (t.usage_count || 0) === 0).length }}</span>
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
                placeholder="Buscar tags..."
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

      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else-if="filteredTags.length === 0" class="text-center py-12">
        <svg class="w-12 h-12 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
        </svg>
        <h3 class="text-lg font-medium text-gray-900 dark:text-white mb-2">
          {{ searchQuery ? 'Nenhuma tag encontrada' : 'Nenhuma tag criada' }}
        </h3>
        <p class="text-gray-500 dark:text-gray-400">
          {{ searchQuery ? 'Tente buscar por outro termo.' : 'Crie tags para organizar suas transações por projetos, viagens ou categorias especiais.' }}
        </p>
      </div>

      <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="tag in filteredTags"
          :key="tag.id"
          class="relative p-4 bg-gray-50 rounded-lg dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          <div class="flex items-center justify-between mb-2">
            <div class="flex items-center gap-2">
              <div 
                class="w-3 h-3 rounded-full"
                :style="{ backgroundColor: tag.color || '#6366f1' }"
              ></div>
              <h4 class="font-medium text-gray-900 dark:text-white">
                #{{ tag.name }}
              </h4>
            </div>
            
            <div class="flex items-center gap-1">
              <button
                @click="goToTransactions(tag)"
                class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                title="Ver lançamentos"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </button>

              <!-- Dropdown Ações -->
              <div class="relative">
                <button
                  @click="toggleActionsDropdown(tag.id)"
                  class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                  title="Mais ações"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                  </svg>
                </button>
                
                <!-- Dropdown Menu -->
                <div
                  v-if="activeActionsDropdown === tag.id"
                  class="absolute right-0 top-full mt-1 w-32 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-10"
                >
                  <button
                    @click="openEditModal(tag)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-t-lg flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                    Editar
                  </button>
                  <button
                    @click="confirmDelete(tag)"
                    class="w-full px-4 py-2 text-left text-sm text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-b-lg flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Excluir
                  </button>
                </div>
              </div>
            </div>
          </div>
          
          <div class="text-xs text-gray-400 flex items-center justify-between">
            <span>Criada em {{ formatDate(tag.created_at) }}</span>
            <span v-if="tag.usage_count !== undefined" class="text-brand-600 dark:text-brand-400">
              {{ tag.usage_count }} {{ tag.usage_count === 1 ? 'uso' : 'usos' }}
            </span>
          </div>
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
            {{ modal.isEdit ? 'Editar Tag' : 'Nova Tag' }}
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

        <form @submit.prevent="saveTag" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Nome da Tag
            </label>
            <div class="relative">
              <span class="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">#</span>
              <input
                v-model="modal.form.name"
                type="text"
                required
                placeholder="reembolso, viagem2025..."
                @input="sanitizeTagName"
                class="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>
            <p class="text-xs text-gray-500 mt-1">
              Apenas letras, números e hífen. Espaços serão removidos.
            </p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Cor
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
                placeholder="#6366f1"
                class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <button
              type="button"
              @click="closeModal"
              class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="modal.loading"
              class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50"
            >
              <svg v-if="!modal.loading" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
              </svg>
              <svg v-else class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar Tag') }}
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
            Excluir Tag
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
            Tem certeza que deseja excluir a tag:
          </p>
          <p class="font-semibold text-gray-900 dark:text-white">
            "#{{ deleteModal.tag?.name }}"
          </p>
          <p v-if="(deleteModal.tag?.usage_count ?? 0) > 0" class="text-sm text-amber-600 dark:text-amber-400 mt-2">
            ⚠️ Esta tag está sendo usada em {{ deleteModal.tag?.usage_count }} {{ deleteModal.tag?.usage_count === 1 ? 'transação' : 'transações' }}.
          </p>
          <p class="text-sm text-red-600 dark:text-red-400 mt-2">
            Esta ação não pode ser desfeita.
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
            @click="deleteTag"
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
    title="Nova Tag"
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
        <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">Lançamentos — #{{ transactionsModal.tag?.name }}</h3>
        <button @click="transactionsModal.show = false" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      </div>

      <div v-if="transactionsModal.loading" class="flex items-center justify-center py-10">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else-if="transactionsModal.transactions.length === 0" class="text-center py-10 text-sm text-gray-400">
        Nenhum lançamento com essa tag ainda.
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
import TransactionDetailsModal from "@/components/financial/TransactionDetailsModal.vue";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { storeToRefs } from 'pinia';

interface Tag {
  id: string;
  name: string;
  color: string;
  created_at: string;
  usage_count?: number;
}

const router = useRouter();
const route = useRoute();

const currentPageTitle = ref("Tags");
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success, error } = useNotification();

const loading = ref(false);
const tags = ref<Tag[]>([]);
const searchQuery = ref('');
const statusFilter = ref('all');
const activeActionsDropdown = ref<string | null>(null);

const filteredTags = computed(() => {
  let result = tags.value;

  // Filtro por busca
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase();
    result = result.filter(tag => 
      tag.name.toLowerCase().includes(query)
    );
  }

  // Filtro por status de uso
  if (statusFilter.value === 'used') {
    result = result.filter(tag => (tag.usage_count || 0) > 0);
  } else if (statusFilter.value === 'unused') {
    result = result.filter(tag => (tag.usage_count || 0) === 0);
  }

  return result;
});

const modal = ref<{
  show: boolean;
  loading: boolean;
  isEdit: boolean;
  tag: Tag | null;
  form: { name: string; color: string };
}>({
  show: false,
  loading: false,
  isEdit: false,
  tag: null,
  form: {
    name: '',
    color: '#6366f1'
  }
});

const sanitizeTagName = () => {
  // Remove espaços e caracteres especiais, mantém apenas letras, números e hífen
  modal.value.form.name = modal.value.form.name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/--+/g, '-') // Remove hífens duplos
    .replace(/^-|-$/g, ''); // Remove hífens no início e fim
};

const deleteModal = ref<{ show: boolean; loading: boolean; tag: Tag | null }>({
  show: false,
  loading: false,
  tag: null
});

const fetchTags = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('tags')
      .select(`
        *,
        transaction_tags(transaction_id)
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name', { ascending: true });

    if (error) throw error;

    // Processar contagem de uso
    const processedTags = (data || []).map(tag => ({
      ...tag,
      usage_count: tag.transaction_tags?.length || 0
    }));

    tags.value = processedTags;
  } catch (err) {
    console.error('Erro ao buscar tags:', err);
    error('Erro', 'Erro ao carregar tags. Tente recarregar a página.');
  } finally {
    loading.value = false;
  }
};

const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleDateString('pt-BR');
};

// Watcher para controlar modal via rotas
watch(() => route.path, (newPath) => {
  if (newPath === '/tags/new') {
    modal.value = {
      show: true,
      loading: false,
      isEdit: false,
      tag: null,
      form: {
        name: '',
        color: '#6366f1'
      }
    };
  } else if (newPath.startsWith('/tags/edit/')) {
    const tagId = newPath.split('/').pop();
    if (tagId && tags.value.length > 0) {
      const tag = tags.value.find(t => t.id === tagId);
      if (tag) {
        modal.value = {
          show: true,
          loading: false,
          isEdit: true,
          tag: tag,
          form: {
            name: tag.name,
            color: tag.color || '#6366f1'
          }
        };
      }
    }
  } else if (newPath === '/tags') {
    modal.value.show = false;
  }
}, { immediate: true });

// Watcher para processar rota de edição quando tags são carregadas
watch(tags, async () => {
  if (route.path.startsWith('/tags/edit/')) {
    const tagId = route.path.split('/').pop();
    if (tagId && tags.value.length > 0) {
      const tag = tags.value.find(t => t.id === tagId);
      if (tag) {
        modal.value = {
          show: true,
          loading: false,
          isEdit: true,
          tag: tag,
          form: {
            name: tag.name,
            color: tag.color || '#6366f1'
          }
        };
      }
    } else if (tagId && tags.value.length === 0) {
      // Aguardar tags serem carregadas
      await fetchTags();
    }
  }
});

const openCreateModal = () => {
  router.push('/tags/new');
};

const openEditModal = (tag: any) => {
  activeActionsDropdown.value = null;
  router.push(`/tags/edit/${tag.id}`);
};

const toggleActionsDropdown = (tagId: string) => {
  activeActionsDropdown.value = activeActionsDropdown.value === tagId ? null : tagId;
};

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
const formatShortDate = (value: string) => {
  if (!value) return '';
  const d = new Date(value);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

const transactionsModal = ref<{ show: boolean; loading: boolean; tag: any; transactions: any[] }>({
  show: false,
  loading: false,
  tag: null,
  transactions: [],
});

// Tag vale tanto pra conta quanto cartão (e qualquer tipo — receita, despesa,
// transferência), então não filtra por account_id/credit_card_id nem type,
// só pela tag mesmo, em vez de separar em 4 botões por tipo como antes.
const goToTransactions = async (tag: any) => {
  activeActionsDropdown.value = null;
  transactionsModal.value = { show: true, loading: true, tag, transactions: [] };
  try {
    const { data: tagRows, error: tagErr } = await supabase.from('transaction_tags').select('transaction_id').eq('tag_id', tag.id);
    if (tagErr) throw tagErr;
    const ids = (tagRows || []).map((r: any) => r.transaction_id);
    if (!ids.length) {
      transactionsModal.value.transactions = [];
      return;
    }
    const { data, error: err } = await supabase
      .from('transactions')
      .select('id, date, merchant_name, amount, type, account_id, credit_card_id')
      .in('id', ids)
      .order('date', { ascending: false })
      .limit(200);
    if (err) throw err;
    transactionsModal.value.transactions = data || [];
  } catch (err: any) {
    console.error('Erro ao buscar lançamentos da tag:', err);
    error('Erro', 'Erro ao carregar lançamentos.');
  } finally {
    transactionsModal.value.loading = false;
  }
};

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

const confirmDelete = (tag: any) => {
  activeActionsDropdown.value = null;
  deleteModal.value.tag = tag;
  deleteModal.value.show = true;
};

const closeModal = () => {
  router.push('/tags');
};

const saveTag = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;
  try {
    const tagData = {
      name: modal.value.form.name,
      color: modal.value.form.color,
      workspace_id: currentWorkspace.value.id
    };

    if (modal.value.isEdit && modal.value.tag) {
      const { error: updateError } = await supabase
        .from('tags')
        .update(tagData)
        .eq('id', modal.value.tag.id);

      if (updateError) throw updateError;
      success('Sucesso', 'Tag atualizada com sucesso!');
    } else {
      const { error: insertError } = await supabase
        .from('tags')
        .insert(tagData);

      if (insertError) throw insertError;
      success('Sucesso', 'Tag criada com sucesso!');
    }

    await fetchTags();
    closeModal();
  } catch (err: any) {
    console.error('Erro ao salvar tag:', err);
    
    // Verificar se é erro de duplicação de nome
    if (err.code === '23505' && err.message?.includes('tags_workspace_id_name_key')) {
      error('Erro', 'Já existe uma tag com este nome. Escolha um nome diferente.');
    } else {
      error('Erro', 'Erro ao salvar tag. Tente novamente.');
    }
  } finally {
    modal.value.loading = false;
  }
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.tag = null;
};

const deleteTag = async () => {
  if (!deleteModal.value.tag) return;

  deleteModal.value.loading = true;
  try {
    // Verificar se a tag está sendo usada
    const { data: usageData, error: usageError } = await supabase
      .from('transaction_tags')
      .select('tag_id')
      .eq('tag_id', deleteModal.value.tag.id)
      .limit(1);

    if (usageError) throw usageError;

    if (usageData && usageData.length > 0) {
      error('Erro', 'Esta tag não pode ser excluída pois está sendo usada em transações. Remova-a das transações primeiro.');
      closeDeleteModal();
      return;
    }

    const { error: deleteError } = await supabase
      .from('tags')
      .delete()
      .eq('id', deleteModal.value.tag.id);

    if (deleteError) throw deleteError;

    success('Sucesso', 'Tag excluída com sucesso!');
    await fetchTags();
    closeDeleteModal();
  } catch (err) {
    console.error('Erro ao excluir tag:', err);
    error('Erro', 'Erro ao excluir tag. Tente novamente.');
  } finally {
    deleteModal.value.loading = false;
  }
};

onMounted(() => {
  if (currentWorkspace.value) {
    fetchTags();
  }
  
  // Fechar dropdowns ao clicar fora
  document.addEventListener('click', (event) => {
    const target = event.target as Element;
    if (!target.closest('.relative')) {
      activeActionsDropdown.value = null;
    }
  });
});
</script>
