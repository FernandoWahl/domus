<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <!-- Sem sentido pra estoque/objetivo: não tem "gasto do mês". -->
      <MonthCarousel v-if="showSpending" v-model="selectedMonth" full-width />
      <template #actions>
        <PageAddButton label="Nova categoria" @click="openCreateModal" />
      </template>
    </PageBreadcrumb>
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

          <!-- Busca + IA juntos (IA colada na busca, não na ponta da linha) -->
          <div class="flex flex-1 max-w-md w-full items-center gap-2">
            <div class="relative flex-1 min-w-0">
              <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Buscar categorias..."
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

            <!-- IA — ações em lote na aba atual (mesmo padrão de Tags/Cadastros) -->
            <DropdownMenu v-role="'finance'"
              v-if="hasOpenRouterKey !== false && typeFilter !== 'hidden' && visibleOfType.length > 0"
              root-class="relative shrink-0"
              :buttonClass="AI_TRIGGER_CLASS"
              menuClass="absolute right-0 top-full mt-2 z-40 w-64 p-2 space-y-1 bg-white border border-gray-200 rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
            >
              <template #icon>
                <ActionIcon name="ai" />
                <span>IA</span>
                <svg class="w-3 h-3 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </template>
              <template #menu>
                <button
                  :disabled="enriching !== null || withoutDescription === 0"
                  @click="handleFillDescriptions"
                  class="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-left text-gray-700 rounded-lg hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  <VIcon name="fa-file-alt" class="w-4 h-4 shrink-0 text-gray-400" />
                  <span class="flex-1">{{ enriching === 'descriptions' ? 'Preenchendo...' : 'Preencher descrições' }}</span>
                  <span v-if="withoutDescription > 0" class="text-xs text-gray-400">{{ withoutDescription }}</span>
                </button>
                <button
                  :disabled="enriching !== null"
                  @click="colorsConfirm = true"
                  class="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-left text-gray-700 rounded-lg hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  <VIcon name="md-palette" class="w-4 h-4 shrink-0 text-gray-400" />
                  {{ enriching === 'colors' ? 'Escolhendo cores...' : 'Escolher cores' }}
                </button>
              </template>
            </DropdownMenu>
          </div>
        </div>
      </div>

      <!-- Total do mês (o seletor de mês fica no PageBreadcrumb) — sem sentido pra categoria de estoque/objetivo (não
           tem "gasto do mês", é só um dicionário de nome/ícone/cor). -->
      <div v-if="showSpending" class="mb-4 space-y-2">
        <div class="flex items-baseline justify-between gap-3">
          <!-- Nome da fatia sob o mouse/foco; clicar abre a categoria. -->
          <p class="min-w-0 truncate text-sm text-gray-500 dark:text-gray-400" aria-live="polite">
            <template v-if="hoveredSlice">
              <span class="font-semibold text-gray-900 dark:text-white">{{ hoveredSlice.label }}</span>
              · {{ formatCurrency(hoveredSlice.value) }} · {{ hoveredSlice.pctLabel }}
            </template>
            <template v-else-if="spendingSlices.length">Passe o mouse na barra para ver a categoria; clique para abrir.</template>
          </p>
          <span class="flex shrink-0 items-baseline gap-3">
            <span class="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">Total do mês</span>
            <span class="text-lg font-semibold text-gray-900 dark:text-white tabular-nums">{{ formatCurrency(typeTotal) }}</span>
          </span>
        </div>
        <div
          v-if="spendingSlices.length"
          class="flex h-3 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.06]"
          role="group"
          aria-label="Divisão do total do mês por categoria"
          @mouseleave="hoveredSliceId = null"
        >
          <button
            v-for="slice in spendingSlices"
            :key="slice.id"
            type="button"
            class="h-full border-r border-white last:border-r-0 transition-opacity focus-visible:outline-none dark:border-gray-900"
            :class="hoveredSliceId && hoveredSliceId !== slice.id ? 'opacity-40' : ''"
            :style="{ flexGrow: slice.value, flexBasis: 0, minWidth: '4px', background: slice.color }"
            :title="`${slice.label} · ${formatCurrency(slice.value)} · ${slice.pctLabel}`"
            :aria-label="`${slice.label}, ${formatCurrency(slice.value)}, ${slice.pctLabel}. Abrir categoria`"
            @mouseenter="hoveredSliceId = slice.id"
            @focus="hoveredSliceId = slice.id"
            @blur="hoveredSliceId = null"
            @click="router.push(`/categories/${slice.id}`)"
          ></button>
        </div>
      </div>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="categoriesTree.length === 0"
        :title="typeFilter === 'hidden' ? 'Nenhuma categoria oculta' : 'Nenhuma categoria encontrada'"
        :description="searchQuery ? 'Tente buscar por outro termo.' : (typeFilter === 'hidden' ? 'Categorias padrão que você ocultar aparecem aqui pra restaurar.' : 'Crie categorias para organizar suas transações.')"
      />

      <!-- Cabeçalho de colunas — desktop only, larguras batem com CategoryItem.vue -->
      <div
        v-else-if="showSpending"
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
          :expanded="isSearching"
          :hidden-mode="typeFilter === 'hidden'"
          @restore-default="confirmRestoreDefault"
          @unhide="unhideCategory"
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
              :disabled="isSystemCategory"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 disabled:opacity-60 disabled:cursor-not-allowed dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <p v-if="isSystemCategory" class="text-xs text-gray-500 mt-1">
              Categoria de sistema: o nome é usado pelo app (fatura, transferência, ajuste de saldo) e não pode ser alterado.
            </p>
            <p v-else-if="modal.category?.is_global" class="text-xs text-gray-500 mt-1">
              Categoria padrão: as alterações valem só neste espaço — dá pra voltar ao original em "Restaurar padrão".
            </p>
          </div>

          <IconSelector v-model="modal.form.icon_slug" />

          <div v-if="!modal.parentCategory && !modal.category?.is_global && !editingParent">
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

          <ColorSwatchPicker v-if="isRootForm" v-model="modal.form.color" optional hint="Se não definir, será usada a cor padrão do tipo. As subcategorias usam esta cor." />
          <div v-else class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
            <span class="w-3 h-3 rounded-full shrink-0" :style="{ backgroundColor: formParent?.color || '#6b7280' }"></span>
            Herda a cor de {{ formParent?.name || 'categoria principal' }}.
          </div>

          <div>
            <div class="flex items-center justify-between mb-2">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Instruções pra IA (opcional)
              </label>
              <AiButton
                v-if="hasOpenRouterKey !== false"
                :loading="generatingInstructions"
                :disabled="!modal.form.name"
                @click="handleGenerateCategoryInstructions"
              >
                {{ generatingInstructions ? 'Gerando...' : 'Gerar com IA' }}
              </AiButton>
            </div>
            <textarea
              v-model="modal.form.ai_instructions"
              rows="2"
              placeholder="Ex: Uber, 99, combustível, estacionamento"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white text-sm"
            ></textarea>
            <p class="text-xs text-gray-500 mt-1">
              Contexto extra pra IA de categorização automática (import, "Categorizar pendentes", Cato) usar além do nome — nunca é obrigatório.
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
      :title="deleteModal.category?.is_global ? 'Ocultar categoria' : 'Excluir Categoria'"
      :message="deleteModal.category?.is_global ? 'Ocultar neste espaço a categoria padrão:' : 'Tem certeza que deseja excluir a categoria:'"
      :confirm-label="deleteModal.category?.is_global ? 'Ocultar' : 'Excluir'"
      :confirming-label="deleteModal.category?.is_global ? 'Ocultando...' : 'Excluindo...'"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteCategory"
    >
      <template #extra>
        <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.category?.name }}"</p>
        <p v-if="deleteModal.category?.is_global" class="text-sm text-gray-600 dark:text-gray-400 mt-2">
          Ela e as subcategorias somem das listas e das sugestões da IA só neste espaço. Nada é apagado: lançamentos antigos continuam com ela, e dá pra restaurar em "Ocultas".
        </p>
        <p v-else class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita e todas as subcategorias também serão excluídas.</p>
      </template>
    </ConfirmModal>

    <ConfirmModal
      :show="restoreModal.show"
      title="Restaurar padrão"
      message="Voltar ao original (nome, cor, ícone e instrução de IA) a categoria:"
      confirm-label="Restaurar"
      confirming-label="Restaurando..."
      variant="default"
      :loading="restoreModal.loading"
      @cancel="restoreModal.show = false"
      @confirm="restoreDefault"
    >
      <template #extra>
        <p class="font-semibold text-gray-900 dark:text-white">"{{ restoreModal.category?.name }}"</p>
      </template>
    </ConfirmModal>

    <ConfirmModal
      :show="colorsConfirm"
      title="Escolher cores com IA"
      :message="`A IA vai escolher a cor das ${rootsOfType.length} categorias principais de ${typeLabel(currentType).toLowerCase()}, pelo nome, tipo e descrição. As subcategorias herdam a cor da principal. As cores atuais serão substituídas.`"
      confirm-label="Escolher cores"
      confirming-label="Escolhendo..."
      variant="default"
      :loading="enriching === 'colors'"
      @cancel="colorsConfirm = false"
      @confirm="handleChooseColors"
    />
  </AdminLayout>


  <!-- Modal de Detalhes (Detalhes / Transações) -->
  <EntityDetailModal
      requires="finance"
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
import PageAddButton from '@/components/common/PageAddButton.vue';
import CategoryItem from "@/components/categories/CategoryItem.vue";
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import IconSelector from "@/components/common/IconSelector.vue";
import ColorSwatchPicker from "@/components/common/ColorSwatchPicker.vue";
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
import AiButton from "@/components/ui/AiButton.vue";
import ActionIcon from "@/components/ui/ActionIcon.vue";
import DropdownMenu from "@/components/common/DropdownMenu.vue";
import { AI_TRIGGER_CLASS } from "@/components/ui/aiStyles";
import { useCatalogEnrich, describeFillResult, describeColorsResult, type CatalogEnrichMode } from "@/composables/useCatalogEnrich";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { callEdgeFunction } from "@/composables/useEdgeFunction";
import { storeToRefs } from 'pinia';
import { countsAsSpending, spendingShare } from '@/utils/categorySpending';

const router = useRouter();
const route = useRoute();

const currentPageTitle = ref("Categorias");
const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
const { success, error } = useNotification();


type CategoryType = 'income' | 'expense' | 'estoque' | 'goal';
// Filtro da tela: um tipo, ou a lista de categorias padrão ocultas.
type CategoryFilter = CategoryType | 'hidden';

// Linha de categories_resolved (categoria padrão já com a personalização do
// workspace aplicada — ver migration 20260926050000_category_overrides.sql).
interface Category {
  id: string;
  name: string;
  type: CategoryType;
  parent_id: string | null;
  is_essential: boolean;
  color: string | null;
  icon_slug: string | null;
  ai_instructions: string | null;
  is_global: boolean;
  is_customized: boolean;
  is_hidden: boolean;
  hidden_at: string | null;
  system_key: string | null;
  inherits_color: boolean;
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
const typeFilter = ref<CategoryFilter>('expense');
// Tipo "de verdade" da aba (a aba Ocultas não tem tipo): default de criação.
const currentType = computed<CategoryType>(() => (typeFilter.value === 'hidden' ? 'expense' : typeFilter.value));
const showSpending = computed(() => typeFilter.value === 'expense' || typeFilter.value === 'income');
const visibleCategories = computed(() => categories.value.filter(c => !c.is_hidden));
const visibleOfType = computed(() => visibleCategories.value.filter(c => c.type === typeFilter.value));
const rootsOfType = computed(() => visibleOfType.value.filter(c => !c.parent_id));
const withoutDescription = computed(() => visibleOfType.value.filter(c => !c.ai_instructions?.trim()).length);
// Oculta "na raiz" do ocultamento: a própria foi ocultada (pai visível) —
// filhas de uma principal oculta voltam junto quando ela é restaurada.
const hiddenRoots = computed(() => categories.value.filter(c => {
  if (!c.is_hidden) return false;
  const parent = c.parent_id ? categories.value.find(p => p.id === c.parent_id) : null;
  return !parent?.is_hidden;
}));
const selectedMonth = ref(new Date());
const categorySpending = ref<Record<string, number>>({});

const typeOptions = computed(() => [
  { value: 'expense' as CategoryFilter, label: 'Despesas', activeColor: 'text-red-500', count: visibleCategories.value.filter(c => c.type === 'expense').length },
  { value: 'income' as CategoryFilter, label: 'Receitas', activeColor: 'text-green-600', count: visibleCategories.value.filter(c => c.type === 'income').length },
  { value: 'estoque' as CategoryFilter, label: 'Estoque', activeColor: 'text-amber-600', count: visibleCategories.value.filter(c => c.type === 'estoque').length },
  { value: 'goal' as CategoryFilter, label: 'Objetivos', activeColor: 'text-violet-600', count: visibleCategories.value.filter(c => c.type === 'goal').length },
  ...(hiddenRoots.value.length ? [{ value: 'hidden' as CategoryFilter, label: 'Ocultas', activeColor: 'text-gray-600', count: hiddenRoots.value.length }] : []),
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
const restoreModal = ref({ show: false, loading: false, category: null as Category | null });

// Form: categoria de sistema tem nome travado; cor só na principal
// (subcategoria herda a do pai — categories_resolved já aplica).
const isSystemCategory = computed(() => !!modal.value.category?.system_key);
const editingParent = computed(() => (modal.value.category?.parent_id ? categories.value.find(c => c.id === modal.value.category!.parent_id) ?? null : null));
const formParent = computed(() => modal.value.parentCategory || editingParent.value);
const isRootForm = computed(() => !formParent.value);

// Total do mês do tipo selecionado — soma o gasto/recebido próprio de TODA
// categoria (raiz + subcategoria) desse tipo, ignorando a busca (senão o
// total mudaria ao digitar, o que não faz sentido pro cabeçalho "Total do
// mês"). Cada categoria (raiz ou sub) já tem seu próprio total independente
// vindo da RPC — não soma filho dentro do pai, evita duplicar.
// Pagamento de fatura fica de fora (countsAsSpending): as compras do cartão já
// estão nas categorias delas.
const typeTotal = computed(() => {
  // Inclui categorias ocultas: o dinheiro foi gasto do mesmo jeito.
  return categories.value
    .filter(cat => cat.type === typeFilter.value && countsAsSpending(cat.system_key))
    .reduce((sum, cat) => sum + (categorySpending.value[cat.id] || 0), 0);
});

// Barra do topo: TODA categoria (raiz e sub) do tipo com valor no mês, na
// mesma base do typeTotal (inclui ocultas), da maior pra menor. Cada fatia
// leva "Pai › Filha" no rótulo; clicar abre a categoria.
const spendingSlices = computed(() => {
  const total = typeTotal.value;
  if (total <= 0) return [];
  const byId = new Map(categories.value.map(cat => [cat.id, cat]));
  return categories.value
    .filter(cat => cat.type === typeFilter.value && countsAsSpending(cat.system_key) && (categorySpending.value[cat.id] || 0) > 0)
    .map((cat) => {
      const value = categorySpending.value[cat.id] || 0;
      const parent = cat.parent_id ? byId.get(cat.parent_id) : null;
      const pct = (value / total) * 100;
      return {
        id: cat.id,
        label: parent ? `${parent.name} › ${cat.name}` : cat.name,
        value,
        color: cat.color || '#6b7280',
        pctLabel: pct < 1 ? '<1%' : `${Math.round(pct)}%`,
      };
    })
    .sort((a, b) => b.value - a.value);
});
const hoveredSliceId = ref<string | null>(null);
const hoveredSlice = computed(() => spendingSlices.value.find(s => s.id === hoveredSliceId.value) ?? null);

// Busca sem caixa nem acento ("alimentacao" acha "Alimentação").
const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const isSearching = computed(() => !!searchQuery.value.trim());

// Árvore (máx. 2 níveis). Na busca: categoria que bate aparece com todas as
// subcategorias; subcategoria que bate aparece dentro da categoria-pai (antes
// a pai era filtrada e a subcategoria sumia junto).
const categoriesTree = computed(() => {
  const term = normalizeSearch(searchQuery.value);
  const matches = (cat: Category) => !term || normalizeSearch(cat.name).includes(term);

  if (typeFilter.value === 'hidden') {
    return hiddenRoots.value
      .filter(matches)
      .map(cat => ({ ...cat, children: [] }));
  }

  const ofType = visibleCategories.value.filter(cat => cat.type === typeFilter.value);
  const withSpending = (cat: Category) => {
    const spending = categorySpending.value[cat.id] || 0;
    return {
      ...cat,
      current_spending: spending,
      share: spendingShare(spending, typeTotal.value, countsAsSpending(cat.system_key)),
      children: [] as Category[],
    };
  };

  return ofType
    .filter(cat => !cat.parent_id)
    .flatMap((root) => {
      const children = ofType.filter(cat => cat.parent_id === root.id);
      const rootMatches = matches(root);
      const shownChildren = rootMatches ? children : children.filter(matches);
      if (!rootMatches && !shownChildren.length) return [];
      // Fechada, a linha mostra o grupo (ela + todas as subcategorias, mesmo
      // as fora da busca); aberta, o valor próprio — ver CategoryItem.
      const group = [root, ...children];
      const groupSpending = group.reduce((sum, cat) => sum + (categorySpending.value[cat.id] || 0), 0);
      // % do grupo só com o que é gasto de verdade; grupo que só tem
      // pagamento de fatura fica sem % ("—").
      const countedSpending = group
        .filter(cat => countsAsSpending(cat.system_key))
        .reduce((sum, cat) => sum + (categorySpending.value[cat.id] || 0), 0);
      return [{
        ...withSpending(root),
        group_spending: groupSpending,
        group_share: spendingShare(countedSpending, typeTotal.value, countedSpending > 0 || groupSpending === 0),
        children: shownChildren.map(withSpending),
      }];
    });
});

const fetchCategories = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const { data, error: fetchError } = await supabase
      .from('categories_resolved')
      .select('*, icon_slug, color')
      .eq('workspace_id', currentWorkspace.value.id)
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
        categories:category_resolved(id, name, color, icon_slug),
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

const closeModal = () => {
  router.push('/categories');
};

// Só preenche o textarea — usuário ainda revisa/edita antes de "Salvar" (só
// grava de fato quando o form for enviado, igual qualquer outro campo).
const handleGenerateCategoryInstructions = async () => {
  if (!currentWorkspace.value || !modal.value.form.name) return;
  generatingInstructions.value = true;
  try {
    const finalType = formParent.value?.type || modal.value.form.type;
    // Transferência: a própria categoria ou a principal é de sistema de
    // transferência (system_key transfer_*).
    const isTransfer = [modal.value.category?.system_key, formParent.value?.system_key].some(k => k?.startsWith('transfer_'));
    const result = await callEdgeFunction<{ instructions: string }>('suggest-category-instructions', {
      workspaceId: currentWorkspace.value.id,
      name: modal.value.form.name,
      type: finalType,
      parentName: formParent.value?.name || null,
      isTransfer,
    });
    if (result.instructions) modal.value.form.ai_instructions = result.instructions;
  } catch (err) {
    error('Erro', err instanceof Error ? err.message : 'Não foi possível gerar as instruções.');
  } finally {
    generatingInstructions.value = false;
  }
};

// Categoria padrão (global): a alteração vira personalização deste espaço
// (category_overrides) — só os campos que mudaram. Própria: update direto.
const saveGlobalOverride = async (category: Category) => {
  const form = modal.value.form;
  const changes: Record<string, unknown> = {};
  if (!category.system_key && form.name.trim() !== category.name) changes.name = form.name.trim();
  if (isRootForm.value && (form.color || null) !== (category.color || null)) changes.color = form.color || null;
  if ((form.icon_slug || null) !== (category.icon_slug || null)) changes.icon_slug = form.icon_slug || null;
  if (form.is_essential !== !!category.is_essential) changes.is_essential = form.is_essential;
  if ((form.ai_instructions.trim() || null) !== (category.ai_instructions?.trim() || null)) changes.ai_instructions = form.ai_instructions.trim() || null;
  if (Object.keys(changes).length === 0) return;

  const { error: upsertError } = await supabase
    .from('category_overrides')
    .upsert({ workspace_id: currentWorkspace.value!.id, category_id: category.id, ...changes }, { onConflict: 'workspace_id,category_id' });
  if (upsertError) throw upsertError;
};

const saveCategory = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;
  try {
    if (modal.value.isEdit && modal.value.category?.is_global) {
      await saveGlobalOverride(modal.value.category);
      success('Sucesso', 'Categoria personalizada neste espaço!');
      await fetchCategories();
      closeModal();
      return;
    }

    // Garantir que subcategorias tenham o mesmo tipo do pai
    const finalType = formParent.value ? formParent.value.type : modal.value.form.type;

    const categoryData = {
      name: modal.value.form.name,
      type: finalType,
      is_essential: modal.value.form.is_essential,
      // Subcategoria herda a cor da principal (categories_resolved).
      color: isRootForm.value ? (modal.value.form.color || null) : null,
      icon_slug: modal.value.form.icon_slug || null,
      ai_instructions: modal.value.form.ai_instructions || null,
      workspace_id: currentWorkspace.value.id,
      parent_id: formParent.value?.id || null
    };

    if (modal.value.isEdit && modal.value.category) {
      const { error: updateError } = await supabase
        .from('categories')
        .update(categoryData)
        .eq('id', modal.value.category.id)
        .eq('workspace_id', currentWorkspace.value.id);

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
    const message = err instanceof Error ? err.message : (err as { message?: string })?.message;
    error('Erro', message || 'Erro ao salvar categoria. Tente novamente.');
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
  const category = deleteModal.value.category;
  try {
    if (category.is_global) {
      // Padrão: só oculta neste espaço (reversível em "Ocultas").
      const { error: hideError } = await supabase
        .from('category_overrides')
        .upsert({ workspace_id: currentWorkspace.value!.id, category_id: category.id, hidden_at: new Date().toISOString() }, { onConflict: 'workspace_id,category_id' });
      if (hideError) throw hideError;
      success('Categoria ocultada', `"${category.name}" não aparece mais neste espaço. Dá pra restaurar em "Ocultas".`);
    } else {
      const { error: deleteError } = await supabase
        .from('categories')
        .delete()
        .eq('id', category.id)
        .eq('workspace_id', currentWorkspace.value!.id);
      if (deleteError) throw deleteError;
      success('Sucesso', 'Categoria excluída com sucesso!');
    }

    await fetchCategories();
    closeDeleteModal();
  } catch (err) {
    console.error('Erro ao excluir/ocultar categoria:', err);
    const message = (err as { message?: string })?.message;
    error('Erro', message || 'Não foi possível concluir. Tente novamente.');
  } finally {
    deleteModal.value.loading = false;
  }
};

// Restaurar padrão = apagar a personalização (a categoria volta a mostrar
// o original). Só em categoria visível, então não há ocultação a perder.
const confirmRestoreDefault = (category: Category) => {
  restoreModal.value = { show: true, loading: false, category };
};

const restoreDefault = async () => {
  const category = restoreModal.value.category;
  if (!category || !currentWorkspace.value) return;
  restoreModal.value.loading = true;
  try {
    const { error: restoreError } = await supabase
      .from('category_overrides')
      .delete()
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('category_id', category.id);
    if (restoreError) throw restoreError;
    success('Padrão restaurado', `"${category.name}" voltou ao original.`);
    restoreModal.value.show = false;
    await fetchCategories();
  } catch (err) {
    error('Erro', (err as { message?: string })?.message || 'Não foi possível restaurar.');
  } finally {
    restoreModal.value.loading = false;
  }
};

// Tira da lista de ocultas (mantém o resto da personalização, se houver).
const unhideCategory = async (category: Category) => {
  if (!currentWorkspace.value) return;
  const { error: unhideError } = await supabase
    .from('category_overrides')
    .update({ hidden_at: null })
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('category_id', category.id);
  if (unhideError) {
    error('Erro', unhideError.message || 'Não foi possível restaurar a categoria.');
    return;
  }
  success('Categoria restaurada', `"${category.name}" voltou a aparecer neste espaço.`);
  await fetchCategories();
  if (hiddenRoots.value.length === 0) typeFilter.value = category.type;
};

// IA em lote (enrich-catalog, entity 'categories') na aba atual.
const CATEGORY_NOUN = { singular: 'categoria', plural: 'categorias' };
const { enriching, enrich } = useCatalogEnrich();
const colorsConfirm = ref(false);

const runEnrich = async (mode: CatalogEnrichMode) => {
  if (!currentWorkspace.value || enriching.value || typeFilter.value === 'hidden') return null;
  try {
    return await enrich(currentWorkspace.value.id, 'categories', mode, typeFilter.value);
  } catch (err) {
    error('Erro', err instanceof Error ? err.message : 'Não foi possível falar com a IA agora.');
    return null;
  }
};

const handleFillDescriptions = async () => {
  const r = await runEnrich('descriptions');
  if (!r) return;
  await fetchCategories();
  const message = describeFillResult(r, CATEGORY_NOUN);
  if (message) success('Descrições preenchidas', message);
  else error('Nenhuma descrição preenchida', 'A IA não devolveu descrições desta vez. Tente de novo.');
};

const handleChooseColors = async () => {
  const r = await runEnrich('colors');
  colorsConfirm.value = false;
  if (!r) return;
  await fetchCategories();
  success('Cores escolhidas', describeColorsResult(r, CATEGORY_NOUN) + ' As subcategorias seguem a cor da principal.');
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
        type: parentCategory?.type || currentType.value,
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
