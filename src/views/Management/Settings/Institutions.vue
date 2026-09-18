<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <div class="mb-6">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Gerencie as instituições bancárias disponíveis no sistema.
        </p>
      </div>

      <div class="mb-6 max-w-md">
        <div class="relative">
          <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Buscar instituição..."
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

      <LoadingSpinner v-if="loading" />

      <template v-else-if="filteredInstitutions.length > 0">
        <div v-if="customInstitutions.length > 0" class="mb-8">
          <h3 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
            Criadas por você
          </h3>
          <CardGrid>
            <ListCard
              v-for="institution in customInstitutions"
              :key="institution.id"
              class="cursor-pointer hover:ring-2 hover:ring-brand-500/30 transition-shadow"
              @click="openViewModal(institution)"
            >
              <div class="flex items-start justify-between">
                <div class="flex items-center gap-3 flex-1">
                  <div class="w-12 h-12 rounded-lg bg-white flex items-center justify-center p-2">
                    <img :src="institution.logo_base64" :alt="institution.name" class="w-full h-full object-contain" />
                  </div>
                  <div class="flex-1">
                    <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-1">
                      {{ institution.name }}
                    </h4>
                    <p class="text-sm text-gray-500 dark:text-gray-400">
                      {{ institution.slug }}
                    </p>
                    <p class="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                      {{ getUsage(institution.id).accounts }} conta(s) · {{ getUsage(institution.id).cards }} cartão(ões)
                    </p>
                  </div>
                </div>
                <div v-if="institution.created_by === user?.id" class="flex items-center gap-1" @click.stop>
                  <IconButton icon="edit" title="Editar instituição" @click="router.push(`/settings/institutions/${institution.id}/edit`)" />
                  <IconButton icon="delete" variant="danger" title="Excluir instituição" @click="confirmDelete(institution)" />
                </div>
              </div>
            </ListCard>
          </CardGrid>
        </div>

        <div v-if="globalInstitutions.length > 0">
          <h3 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
            Globais
          </h3>
          <CardGrid>
            <ListCard
              v-for="institution in globalInstitutions"
              :key="institution.id"
              class="cursor-pointer hover:ring-2 hover:ring-brand-500/30 transition-shadow"
              @click="openViewModal(institution)"
            >
              <div class="flex items-center gap-3 flex-1">
                <div class="w-12 h-12 rounded-lg bg-white flex items-center justify-center p-2">
                  <img :src="institution.logo_base64" :alt="institution.name" class="w-full h-full object-contain" />
                </div>
                <div class="flex-1">
                  <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-1">
                    {{ institution.name }}
                  </h4>
                  <p class="text-sm text-gray-500 dark:text-gray-400">
                    {{ institution.slug }}
                  </p>
                  <p class="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                    {{ getUsage(institution.id).accounts }} conta(s) · {{ getUsage(institution.id).cards }} cartão(ões)
                  </p>
                </div>
              </div>
            </ListCard>
          </CardGrid>
        </div>
      </template>

      <EmptyState
        v-else
        :title="searchQuery ? 'Nenhuma instituição encontrada' : 'Nenhuma instituição cadastrada'"
        :description="searchQuery ? 'Tente buscar por outro nome.' : 'Crie a primeira instituição bancária'"
      />
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="lg" :title="modal.isEdit ? 'Editar Instituição' : 'Nova Instituição'" @close="closeModal" :footer-close="false">
        <form id="institution-form" @submit.prevent="saveInstitution" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
            <input
              v-model="modal.form.name"
              type="text"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Logo SVG</label>
            <textarea
              v-model="modal.form.svg"
              rows="6"
              required
              placeholder="Cole aqui o código SVG..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white font-mono text-sm"
            ></textarea>
          </div>

          <div v-if="modal.form.svg" class="p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
            <p class="text-sm text-gray-600 dark:text-gray-400 mb-2">Preview:</p>
            <div class="w-16 h-16 bg-white rounded-lg flex items-center justify-center p-2 overflow-hidden">
              <div v-html="sanitizedSvgPreview" class="svg-preview w-full h-full"></div>
            </div>
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="institution-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Detalhes -->
    <BaseModal :show="viewModal.show" size="lg" title="Detalhes da Instituição" @close="closeViewModal" :footer-close="false">
        <div v-if="viewModal.institution" class="space-y-4">
          <!-- Header com Logo e Nome -->
          <div class="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
            <div class="w-14 h-14 rounded-lg bg-white flex items-center justify-center p-2 shadow-sm shrink-0">
              <img :src="viewModal.institution.logo_base64" :alt="viewModal.institution.name" class="w-full h-full object-contain" />
            </div>
            <div class="flex-1 min-w-0">
              <h2 class="text-lg font-bold text-gray-900 dark:text-white truncate">{{ viewModal.institution.name }}</h2>
              <span
                class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium mt-0.5"
                :class="viewModal.institution.workspace_id
                  ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/30 dark:text-brand-300'
                  : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300'"
              >
                {{ viewModal.institution.workspace_id ? 'Personalizada' : 'Global' }}
              </span>
            </div>
          </div>

          <!-- Detalhes -->
          <div class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
            <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Slug</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white font-mono">{{ viewModal.institution.slug }}</span>
            </div>
            <div v-if="viewModal.institution.created_at" class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Criada em</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ formatDate(viewModal.institution.created_at) }}</span>
            </div>
            <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Contas vinculadas</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ getUsage(viewModal.institution.id).accounts }}</span>
            </div>
            <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Cartões vinculados</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ getUsage(viewModal.institution.id).cards }}</span>
            </div>
          </div>
        </div>

        <template #footer>
          <div class="flex justify-end gap-3">
            <template v-if="viewModal.institution?.created_by === user?.id">
              <Button
                variant="danger"
                size="sm"
                icon="delete"
                :on-click="() => { confirmDelete(viewModal.institution); closeViewModal(); }"
              >
                Excluir
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon="edit"
                :on-click="() => { const inst = viewModal.institution; closeViewModal(); router.push(`/settings/institutions/${inst.id}/edit`); }"
              >
                Editar
              </Button>
            </template>
            <Button variant="outline" size="sm" icon="cancel" :on-click="closeViewModal">Fechar</Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Instituição"
      :message="`Tem certeza que deseja excluir a instituição: &quot;${deleteModal.institution?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteInstitution"
    />
  </AdminLayout>

  <!-- Floating Action Button -->
  <button
    @click="router.push('/settings/institutions/new')"
    class="fixed bottom-6 right-6 w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50 group"
    title="Nova Instituição"
  >
    <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
    </svg>
  </button>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DOMPurify from 'dompurify';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import ListCard from '@/components/ui/ListCard.vue';
import IconButton from '@/components/ui/IconButton.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';

const { user } = useAuth();
const { error: showError } = useToast();
const workspaceStore = useWorkspaceStore();
const route = useRoute();
const router = useRouter();
const currentPageTitle = ref('Instituições');
const loading = ref(false);
const institutions = ref<any[]>([]);

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  institutionId: null as string | null,
  form: {
    name: '',
    svg: ''
  }
});

const deleteModal = ref({
  show: false,
  loading: false,
  institution: null as any
});

const viewModal = ref({
  show: false,
  institution: null as any
});

// institution_id -> { accounts, cards }. Carregado 1x pra toda a lista
// (mostrado nos cards e reaproveitado no modal de detalhes) em vez de uma
// consulta por instituição.
const institutionUsage = ref<Record<string, { accounts: number; cards: number }>>({});

const getUsage = (institutionId: string) =>
  institutionUsage.value[institutionId] || { accounts: 0, cards: 0 };

const generateSlug = (name: string): string => {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
};

const searchQuery = ref('');

const filteredInstitutions = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  if (!query) return institutions.value;
  return institutions.value.filter((institution: any) => institution.name.toLowerCase().includes(query));
});

const customInstitutions = computed(() =>
  filteredInstitutions.value.filter((institution: any) => institution.workspace_id)
);

const globalInstitutions = computed(() =>
  filteredInstitutions.value.filter((institution: any) => !institution.workspace_id)
);

const sanitizedSvgPreview = computed(() =>
  DOMPurify.sanitize(modal.value.form.svg, { USE_PROFILES: { svg: true, svgFilters: true } })
);

const svgToBase64 = (svg: string): string => {
  const base64 = btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${base64}`;
};

const fetchInstitutions = async () => {
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('institutions')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    institutions.value = data || [];
    await fetchInstitutionUsage();
  } catch (err) {
    console.error('Erro ao buscar instituições:', err);
  } finally {
    loading.value = false;
  }
};

const fetchInstitutionUsage = async () => {
  const ids = institutions.value.map((institution: any) => institution.id);
  if (ids.length === 0) {
    institutionUsage.value = {};
    return;
  }

  const [accountsResult, cardsResult] = await Promise.all([
    supabase.from('accounts').select('institution_id').in('institution_id', ids),
    supabase.from('credit_cards').select('institution_id').in('institution_id', ids)
  ]);

  const usage: Record<string, { accounts: number; cards: number }> = {};
  for (const row of accountsResult.data || []) {
    const id = row.institution_id;
    usage[id] = usage[id] || { accounts: 0, cards: 0 };
    usage[id].accounts++;
  }
  for (const row of cardsResult.data || []) {
    const id = row.institution_id;
    usage[id] = usage[id] || { accounts: 0, cards: 0 };
    usage[id].cards++;
  }
  institutionUsage.value = usage;
};

const openCreateModal = () => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: false,
    institutionId: null as string | null,
    form: {
      name: '',
      svg: ''
    }
  };
};

const openEditModal = (institution: any) => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    institutionId: institution.id,
    form: {
      name: institution.name,
      svg: institution.logo_base64.replace('data:image/svg+xml;base64,', '')
    }
  };
  // Decode base64 back to SVG for editing
  try {
    modal.value.form.svg = atob(modal.value.form.svg);
  } catch (e) {
    console.error('Erro ao decodificar SVG:', e);
  }
};

const closeModal = () => {
  modal.value.show = false;
  if (route.name === 'InstitutionsNew' || route.name === 'InstitutionsEdit') {
    router.push('/settings/institutions');
  }
};

// Abre o modal certo com base na rota — cobre link direto (a lista já
// carregada ou ainda carregando, por isso reage a `institutions` também).
watch(
  [() => route.name, () => route.params.id, institutions],
  () => {
    if (route.name === 'InstitutionsNew') {
      openCreateModal();
    } else if (route.name === 'InstitutionsEdit' && route.params.id) {
      const institution = institutions.value.find((i: any) => i.id === route.params.id);
      if (institution) openEditModal(institution);
    }
  },
  { immediate: true }
);

const saveInstitution = async () => {
  modal.value.loading = true;
  try {
    const slug = generateSlug(modal.value.form.name);
    const logoBase64 = svgToBase64(modal.value.form.svg);

    if (modal.value.isEdit) {
      const { data, error } = await supabase
        .from('institutions')
        .update({
          name: modal.value.form.name,
          slug,
          logo_base64: logoBase64
        })
        .eq('id', modal.value.institutionId)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        showError('Você não tem permissão para editar esta instituição.');
        return;
      }
    } else {
      const { error } = await supabase
        .from('institutions')
        .insert({
          name: modal.value.form.name,
          slug,
          logo_base64: logoBase64,
          created_by: user.value?.id,
          workspace_id: workspaceStore.currentWorkspace?.id
        });

      if (error) throw error;
    }

    await fetchInstitutions();
    closeModal();
  } catch (err) {
    console.error('Erro ao salvar instituição:', err);
  } finally {
    modal.value.loading = false;
  }
};

const formatDate = (isoDate: string): string => {
  return new Date(isoDate).toLocaleDateString('pt-BR');
};

const openViewModal = (institution: any) => {
  viewModal.value = { show: true, institution };
};

const closeViewModal = () => {
  viewModal.value.show = false;
  viewModal.value.institution = null;
};

const confirmDelete = (institution: any) => {
  deleteModal.value = {
    show: true,
    loading: false,
    institution
  };
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.institution = null;
};

const deleteInstitution = async () => {
  if (!deleteModal.value.institution) return;

  deleteModal.value.loading = true;
  try {
    const { data, error } = await supabase
      .from('institutions')
      .delete()
      .eq('id', deleteModal.value.institution.id)
      .select();

    if (error) throw error;
    if (!data || data.length === 0) {
      showError('Você não tem permissão para excluir esta instituição.');
      return;
    }

    await fetchInstitutions();
    closeDeleteModal();
  } catch (err) {
    console.error('Erro ao excluir instituição:', err);
  } finally {
    deleteModal.value.loading = false;
  }
};

onMounted(() => {
  fetchInstitutions();
});
</script>

<style scoped>
/* SVG colado pelo usuário costuma trazer width/height próprios no atributo,
   que sobrepõem o w-full/h-full do wrapper — força o <svg> real a respeitar
   a caixa de preview em vez de estourar. */
.svg-preview :deep(svg) {
  width: 100%;
  height: 100%;
}
</style>
