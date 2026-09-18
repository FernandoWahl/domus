<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Cadastros de Estoque" />
    <PageCard bare>
      <div class="mb-6 space-y-4">
        <div class="flex flex-row gap-3 sm:gap-4 items-center justify-between">
          <FilterPillSelector
            v-model="activeTab"
            sheet-title="Cadastro"
            :options="[
              { value: 'locations', label: 'Localizações', count: locations.length },
              { value: 'brands', label: 'Marcas', count: brands.length },
            ]"
          />

          <div class="flex-1 max-w-md w-full">
            <div class="relative">
              <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                v-model="searchQuery"
                type="text"
                :placeholder="activeTab === 'locations' ? 'Buscar localizações...' : 'Buscar marcas...'"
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
        v-else-if="filteredList.length === 0"
        :title="searchQuery ? 'Nenhum registro encontrado' : (activeTab === 'locations' ? 'Nenhuma localização criada' : 'Nenhuma marca criada')"
        :description="searchQuery ? 'Tente buscar por outro termo.' : (activeTab === 'locations' ? 'Crie localizações pra saber onde cada item do estoque fica guardado.' : 'Crie marcas pra organizar os itens do estoque.')"
      />

      <CardGrid v-else>
        <ListCard v-for="row in filteredList" :key="row.id" class="cursor-pointer" @click="router.push(`/inventory/catalogs/${row.id}/edit`)">
          <div class="flex items-center justify-between mb-2">
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-3 h-3 rounded-full shrink-0" :style="{ backgroundColor: row.color || '#6366f1' }"></div>
              <h4 class="font-medium text-gray-900 dark:text-white truncate">{{ row.name }}</h4>
            </div>

            <div class="flex items-center gap-1 shrink-0" @click.stop>
              <IconButton icon="edit" title="Editar" @click="router.push(`/inventory/catalogs/${row.id}/edit`)" />
              <IconButton icon="delete" variant="danger" title="Excluir" @click="confirmDelete(row)" />
            </div>
          </div>

          <div class="text-xs text-gray-400 flex items-center justify-between">
            <span>Criado em {{ formatDate(row.created_at) }}</span>
            <span class="text-brand-600 dark:text-brand-400">
              {{ row.usage_count }} {{ row.usage_count === 1 ? 'item' : 'itens' }}
            </span>
          </div>
        </ListCard>
      </CardGrid>
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="sm" :title="modalTitle" @close="closeModal" :footer-close="false">
      <form id="catalog-form" @submit.prevent="handleSave" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
          <input
            v-model="modal.form.name"
            type="text"
            required
            :placeholder="activeTab === 'locations' ? 'Ex: Geladeira, Gaveta, Armário...' : 'Ex: Nestlé, Ypê, Coca-Cola...'"
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cor</label>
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

      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
          <Button type="submit" form="catalog-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
            {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar') }}
          </Button>
        </div>
      </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      :title="activeTab === 'locations' ? 'Excluir Localização' : 'Excluir Marca'"
      message="Tem certeza que deseja excluir:"
      :loading="deleteModal.loading"
      @cancel="deleteModal.show = false"
      @confirm="handleDelete"
    >
      <template #extra>
        <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.row?.name }}"</p>
        <p v-if="(deleteModal.row?.usage_count ?? 0) > 0" class="text-sm text-amber-600 dark:text-amber-400 mt-2">
          ⚠️ Usado em {{ deleteModal.row?.usage_count }} {{ deleteModal.row?.usage_count === 1 ? 'item' : 'itens' }} — eles ficam sem essa informação, sem serem apagados.
        </p>
      </template>
    </ConfirmModal>
  </AdminLayout>

  <!-- Floating Action Button -->
  <button
    @click="router.push('/inventory/catalogs/new')"
    class="fixed bottom-6 right-6 w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50 group"
    :title="activeTab === 'locations' ? 'Nova Localização' : 'Nova Marca'"
  >
    <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
    </svg>
  </button>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import FilterPillSelector from '@/components/ui/FilterPillSelector.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import ListCard from '@/components/ui/ListCard.vue';
import IconButton from '@/components/ui/IconButton.vue';
import Button from '@/components/ui/Button.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success: toastSuccess, error: toastError } = useToast();
const route = useRoute();
const router = useRouter();

interface Row { id: string; name: string; color: string | null; created_at: string; usage_count: number }

const activeTab = ref<'locations' | 'brands'>('locations');
const tableName = computed(() => (activeTab.value === 'locations' ? 'estoque_locations' : 'estoque_brands'));

const loading = ref(false);
const locations = ref<Row[]>([]);
const brands = ref<Row[]>([]);
const currentList = computed(() => (activeTab.value === 'locations' ? locations.value : brands.value));
const searchQuery = ref('');

const filteredList = computed(() => {
  if (!searchQuery.value) return currentList.value;
  const q = searchQuery.value.toLowerCase();
  return currentList.value.filter((row) => row.name.toLowerCase().includes(q));
});

const modal = ref<{ show: boolean; loading: boolean; isEdit: boolean; row: Row | null; form: { name: string; color: string } }>({
  show: false,
  loading: false,
  isEdit: false,
  row: null,
  form: { name: '', color: '#6366f1' },
});
const modalTitle = computed(() => {
  const noun = activeTab.value === 'locations' ? 'Localização' : 'Marca';
  return modal.value.isEdit ? `Editar ${noun}` : `Nova ${noun}`;
});

const deleteModal = ref<{ show: boolean; loading: boolean; row: Row | null }>({ show: false, loading: false, row: null });

const formatDate = (dateString: string) => new Date(dateString).toLocaleDateString('pt-BR');

const fetchAll = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const [locRes, brandRes] = await Promise.all([
      supabase
        .from('estoque_locations')
        .select('id, name, color, created_at, estoque_items!estoque_items_location_id_fkey(id)')
        .eq('workspace_id', currentWorkspace.value.id)
        .order('name'),
      supabase
        .from('estoque_brands')
        .select('id, name, color, created_at, estoque_items!estoque_items_brand_id_fkey(id)')
        .eq('workspace_id', currentWorkspace.value.id)
        .order('name'),
    ]);
    if (locRes.error) throw locRes.error;
    if (brandRes.error) throw brandRes.error;
    locations.value = (locRes.data || []).map((r: any) => ({ ...r, usage_count: r.estoque_items?.length || 0 }));
    brands.value = (brandRes.data || []).map((r: any) => ({ ...r, usage_count: r.estoque_items?.length || 0 }));
  } catch (err: any) {
    toastError(err?.message || 'Erro ao carregar cadastros.');
  } finally {
    loading.value = false;
  }
};

const openCreateModal = () => {
  modal.value = { show: true, loading: false, isEdit: false, row: null, form: { name: '', color: '#6366f1' } };
};

const openEditModal = (row: Row) => {
  modal.value = { show: true, loading: false, isEdit: true, row, form: { name: row.name, color: row.color || '#6366f1' } };
};

const closeModal = () => {
  modal.value.show = false;
  if (route.name === 'InventoryCatalogsNew' || route.name === 'InventoryCatalogsEdit') {
    router.push('/inventory/catalogs');
  }
};

// Abre o modal certo com base na rota — cobre link direto (a lista já
// carregada ou ainda carregando, por isso reage a `locations`/`brands`).
watch(
  [() => route.name, () => route.params.id, locations, brands],
  () => {
    if (route.name === 'InventoryCatalogsNew') {
      openCreateModal();
    } else if (route.name === 'InventoryCatalogsEdit' && route.params.id) {
      const row = [...locations.value, ...brands.value].find((r) => r.id === route.params.id);
      if (row) openEditModal(row);
    }
  },
  { immediate: true }
);

const handleSave = async () => {
  if (!currentWorkspace.value || !modal.value.form.name.trim()) return;
  modal.value.loading = true;
  try {
    const payload = { workspace_id: currentWorkspace.value.id, name: modal.value.form.name.trim(), color: modal.value.form.color || null };
    const { error } = modal.value.isEdit && modal.value.row
      ? await supabase.from(tableName.value).update(payload).eq('id', modal.value.row.id)
      : await supabase.from(tableName.value).insert(payload);
    if (error) throw error;
    toastSuccess(modal.value.isEdit ? 'Atualizado com sucesso.' : 'Criado com sucesso.');
    await fetchAll();
    closeModal();
  } catch (err: any) {
    toastError(err?.code === '23505' ? 'Já existe um registro com esse nome.' : (err?.message || 'Não foi possível salvar.'));
  } finally {
    modal.value.loading = false;
  }
};

const confirmDelete = (row: Row) => { deleteModal.value = { show: true, loading: false, row }; };
const handleDelete = async () => {
  const row = deleteModal.value.row;
  if (!row) return;
  deleteModal.value.loading = true;
  try {
    const { error } = await supabase.from(tableName.value).delete().eq('id', row.id);
    if (error) throw error;
    toastSuccess('Excluído com sucesso.');
    deleteModal.value.show = false;
    await fetchAll();
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível excluir.');
  } finally {
    deleteModal.value.loading = false;
  }
};

watch(activeTab, () => { searchQuery.value = ''; });
watch(currentWorkspace, fetchAll, { immediate: true });
</script>
