<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <!-- Header com busca e filtros -->
      <div class="mb-6 space-y-4">
        <div class="flex items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Organize suas transações com tags personalizadas.
          </p>
        </div>

        <!-- Filtros em Tabs -->
        <div class="flex flex-row gap-3 sm:gap-4 items-center justify-between">
          <FilterPillSelector
            v-model="statusFilter"
            sheet-title="Status"
            :options="[
              { value: 'all', label: 'Todas', count: tags.length },
              { value: 'used', label: 'Em uso', count: tags.filter(t => (t.usage_count || 0) > 0).length },
              { value: 'unused', label: 'Sem uso', count: tags.filter(t => (t.usage_count || 0) === 0).length },
            ]"
          />

          <!-- Busca -->
          <div class="flex-1 max-w-md w-full">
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

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="filteredTags.length === 0"
        :title="searchQuery ? 'Nenhuma tag encontrada' : 'Nenhuma tag criada'"
        :description="searchQuery ? 'Tente buscar por outro termo.' : 'Crie tags para organizar suas transações por projetos, viagens ou categorias especiais.'"
      />

      <CardGrid v-else>
        <ListCard v-for="tag in filteredTags" :key="tag.id" class="cursor-pointer" @click="router.push(`/tags/${tag.id}`)">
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
              <IconButton icon="edit" title="Editar" @click.stop="openEditModal(tag)" />
              <IconButton icon="delete" variant="danger" title="Excluir" @click.stop="confirmDelete(tag)" />
            </div>
          </div>

          <div class="text-xs text-gray-400 flex items-center justify-between">
            <span>Criada em {{ formatDate(tag.created_at) }}</span>
            <span v-if="tag.usage_count !== undefined" class="text-brand-600 dark:text-brand-400">
              {{ tag.usage_count }} {{ tag.usage_count === 1 ? 'uso' : 'usos' }}
            </span>
          </div>
        </ListCard>
      </CardGrid>
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="sm" :title="modal.isEdit ? 'Editar Tag' : 'Nova Tag'" @close="closeModal" :footer-close="false">
        <form id="tag-form" @submit.prevent="saveTag" class="space-y-4">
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

          <div>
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
                :on-click="handleGenerateTagInstructions"
              >
                {{ generatingInstructions ? 'Gerando...' : 'Gerar com IA' }}
              </Button>
            </div>
            <textarea
              v-model="modal.form.ai_instructions"
              rows="2"
              placeholder="Ex: viagens, hospedagem, passagem aérea"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white text-sm"
            ></textarea>
            <p class="text-xs text-gray-500 mt-1">
              Contexto extra pra IA de tagueamento automático usar além do nome — nunca é obrigatório.
            </p>
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="tag-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar Tag') }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Tag"
      message="Tem certeza que deseja excluir a tag:"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteTag"
    >
      <template #extra>
        <p class="font-semibold text-gray-900 dark:text-white">"#{{ deleteModal.tag?.name }}"</p>
        <p v-if="(deleteModal.tag?.usage_count ?? 0) > 0" class="text-sm text-amber-600 dark:text-amber-400 mt-2">
          ⚠️ Esta tag está sendo usada em {{ deleteModal.tag?.usage_count }} {{ deleteModal.tag?.usage_count === 1 ? 'transação' : 'transações' }}.
        </p>
      </template>
    </ConfirmModal>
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

  <!-- Modal de Detalhes (Detalhes / Transações) -->
  <EntityDetailModal
    :show="transactionsModal.show"
    size="lg"
    :title="`#${transactionsModal.tag?.name || ''}`"
    :subtitle="transactionsModal.tag ? `Criada em ${formatDate(transactionsModal.tag.created_at)}` : ''"
    :avatar-color="transactionsModal.tag?.color"
    icon-slug="md-tag"
    :tabs="[
      { key: 'details', label: 'Detalhes' },
      { key: 'transactions', label: 'Transações', count: transactionsModal.transactions.length },
    ]"
    @close="router.push('/tags')"
    @edit="transactionsModal.tag && openEditModal(transactionsModal.tag)"
    @delete="deleteFromDetail"
  >
    <template #details>
      <div class="grid grid-cols-2 gap-3 text-sm">
        <div>
          <span class="block text-xs text-gray-400 uppercase tracking-wider">Cor</span>
          <div class="flex items-center gap-2 mt-0.5">
            <div class="w-3.5 h-3.5 rounded-full" :style="{ backgroundColor: transactionsModal.tag?.color || '#6366f1' }"></div>
            <span class="font-medium text-gray-800 dark:text-white">{{ transactionsModal.tag?.color || '#6366f1' }}</span>
          </div>
        </div>
        <div>
          <span class="block text-xs text-gray-400 uppercase tracking-wider">Usos</span>
          <span class="font-medium text-gray-800 dark:text-white">{{ transactionsModal.transactions.length }} lançamento(s) carregado(s)</span>
        </div>
      </div>
    </template>

    <template #chart>
      <div v-if="tagMonthlyChartSeries[0].data.some(v => v > 0)">
        <h4 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Gasto por mês (últimos 6 meses)</h4>
        <apexchart type="bar" height="220" :options="tagMonthlyChartOptions" :series="tagMonthlyChartSeries" />
      </div>
    </template>

    <template #transactions>
      <TransactionMiniList
        :transactions="transactionsModal.transactions"
        :loading="transactionsModal.loading"
        empty-message="Nenhum lançamento com essa tag ainda."
        @select="openTransactionDetail"
      />
    </template>
  </EntityDetailModal>

  <TransactionDetailsModal
    :show="showTransactionDetail"
    :transaction="selectedTransactionDetail"
    readonly
    @close="showTransactionDetail = false"
    @toggle-done="() => transactionsModal.tag && goToTransactions(transactionsModal.tag)"
    @switch-transaction="(tx: any) => selectedTransactionDetail = tx"
  />
</template>

<script setup lang="ts">
import { ref, onMounted, computed, watch } from "vue";
import { useRouter, useRoute } from 'vue-router';
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import TransactionDetailsModal from "@/components/financial/TransactionDetailsModal.vue";
import EntityDetailModal from "@/components/common/EntityDetailModal.vue";
import TransactionMiniList from "@/components/common/TransactionMiniList.vue";
import PageCard from "@/components/ui/PageCard.vue";
import FilterPillSelector from "@/components/ui/FilterPillSelector.vue";
import LoadingSpinner from "@/components/ui/LoadingSpinner.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import CardGrid from "@/components/ui/CardGrid.vue";
import ListCard from "@/components/ui/ListCard.vue";
import IconButton from "@/components/ui/IconButton.vue";
import BaseModal from "@/components/ui/BaseModal.vue";
import ConfirmModal from "@/components/ui/ConfirmModal.vue";
import Button from "@/components/ui/Button.vue";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { callEdgeFunction } from "@/composables/useEdgeFunction";
import { storeToRefs } from 'pinia';

interface Tag {
  id: string;
  name: string;
  color: string;
  created_at: string;
  ai_instructions?: string | null;
  usage_count?: number;
}

const router = useRouter();
const route = useRoute();

const currentPageTitle = ref("Tags");
const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
const { success, error } = useNotification();

const loading = ref(false);
const tags = ref<Tag[]>([]);
const searchQuery = ref('');
const statusFilter = ref('all');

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
  form: { name: string; color: string; ai_instructions: string };
}>({
  show: false,
  loading: false,
  isEdit: false,
  tag: null,
  form: {
    name: '',
    color: '#6366f1',
    ai_instructions: ''
  }
});
const generatingInstructions = ref(false);

const sanitizeTagName = () => {
  // Remove espaços e caracteres especiais, mantém apenas letras, números e hífen
  modal.value.form.name = modal.value.form.name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/--+/g, '-') // Remove hífens duplos
    .replace(/^-|-$/g, ''); // Remove hífens no início e fim
};

const handleGenerateTagInstructions = async () => {
  if (!currentWorkspace.value || !modal.value.form.name) return;
  generatingInstructions.value = true;
  try {
    const result = await callEdgeFunction<{ instructions: string }>('suggest-tag-instructions', {
      workspaceId: currentWorkspace.value.id,
      name: modal.value.form.name,
    });
    if (result.instructions) modal.value.form.ai_instructions = result.instructions;
  } catch (err) {
    error('Erro', err instanceof Error ? err.message : 'Não foi possível gerar as instruções.');
  } finally {
    generatingInstructions.value = false;
  }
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
// Rota /tags/:id (detalhe) — qualquer segmento único depois de /tags/ que não
// seja "new" nem comece com "edit/".
const detailIdFromPath = (path: string): string | null => {
  const m = path.match(/^\/tags\/([^/]+)$/);
  if (!m || m[1] === 'new') return null;
  return m[1];
};

const transactionsModal = ref<{ show: boolean; loading: boolean; tag: any; transactions: any[] }>({
  show: false,
  loading: false,
  tag: null,
  transactions: [],
});

// Gasto (despesas) por mês, últimos 6 meses — a partir dos lançamentos já
// carregados no modal (não busca de novo).
const tagMonthlyChartSeries = computed(() => {
  const months: string[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const totals: Record<string, number> = Object.fromEntries(months.map(m => [m, 0]));
  transactionsModal.value.transactions.forEach((tx: any) => {
    if (tx.type !== 'expense') return;
    const key = tx.date?.slice(0, 7);
    if (key in totals) totals[key] += Number(tx.amount) || 0;
  });
  return [{ name: 'Gasto', data: months.map(m => totals[m]) }];
});

const tagMonthlyChartOptions = computed(() => {
  const now = new Date();
  const labels: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    labels.push(d.toLocaleDateString('pt-BR', { month: 'short' }));
  }
  return {
    chart: { toolbar: { show: false }, fontFamily: 'inherit' },
    plotOptions: { bar: { borderRadius: 4, columnWidth: '50%' } },
    colors: ['#ef4444'],
    dataLabels: { enabled: false },
    xaxis: { categories: labels },
    yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
    grid: { strokeDashArray: 4 },
    tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
  };
});

// Tag vale tanto pra conta quanto cartão (e qualquer tipo — receita, despesa,
// transferência), então não filtra por account_id/credit_card_id nem type,
// só pela tag mesmo, em vez de separar em 4 botões por tipo como antes.
const goToTransactions = async (tag: any) => {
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
      .select(`
        id, date, merchant_name, amount, type, account_id, credit_card_id,
        categories (id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (name),
        credit_cards (name),
        transaction_tags ( tags (id, name, color) )
      `)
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

watch(() => route.path, (newPath) => {
  if (newPath === '/tags/new') {
    modal.value = {
      show: true,
      loading: false,
      isEdit: false,
      tag: null,
      form: {
        name: '',
        color: '#6366f1',
        ai_instructions: ''
      }
    };
    transactionsModal.value.show = false;
  } else if (newPath.startsWith('/tags/edit/')) {
    modal.value.show = false; // fecha o form antigo, reabre com o handler abaixo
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
            color: tag.color || '#6366f1',
            ai_instructions: tag.ai_instructions || ''
          }
        };
      }
    }
    transactionsModal.value.show = false;
  } else {
    modal.value.show = false;
    const tagId = detailIdFromPath(newPath);
    if (tagId) {
      const tag = tags.value.find(t => t.id === tagId);
      if (tag) goToTransactions(tag);
    } else {
      transactionsModal.value.show = false;
    }
  }
}, { immediate: true });

// Watcher pra processar rota de edição/detalhe quando tags são carregadas
// depois da navegação (ex: F5 direto na URL, antes do fetchTags terminar).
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
            color: tag.color || '#6366f1',
            ai_instructions: tag.ai_instructions || ''
          }
        };
      }
    } else if (tagId && tags.value.length === 0) {
      // Aguardar tags serem carregadas
      await fetchTags();
    }
    return;
  }

  const tagId = detailIdFromPath(route.path);
  if (tagId && !transactionsModal.value.show) {
    const tag = tags.value.find(t => t.id === tagId);
    if (tag) goToTransactions(tag);
  }
});

const openCreateModal = () => {
  router.push('/tags/new');
};

const openEditModal = (tag: any) => {
  router.push(`/tags/edit/${tag.id}`);
};

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
const formatShortDate = (value: string) => {
  if (!value) return '';
  const d = new Date(value);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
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

const confirmDelete = (tag: any) => {
  deleteModal.value.tag = tag;
  deleteModal.value.show = true;
};

// Excluir a partir do modal de detalhes: fecha o detalhe (volta a lista) e
// abre a confirmação por cima.
const deleteFromDetail = () => {
  const tag = transactionsModal.value.tag;
  if (!tag) return;
  router.push('/tags');
  confirmDelete(tag);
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
      ai_instructions: modal.value.form.ai_instructions || null,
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
    // Excluir a tag desassocia (ON DELETE CASCADE em transaction_tags.tag_id)
    // — não bloqueia mesmo com uso, nem apaga as transações.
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
});
</script>
