<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <div class="mb-6 flex items-center justify-between">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Gerencie as instituições bancárias disponíveis no sistema.
        </p>
        <button
          @click="router.push('/settings/institutions/new')"
          class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600"
        >
          Nova Instituição
        </button>
      </div>

      <LoadingSpinner v-if="loading" />

      <template v-else-if="institutions.length > 0">
        <div v-if="customInstitutions.length > 0" class="mb-8">
          <h3 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
            Criadas por você
          </h3>
          <CardGrid>
            <ListCard v-for="institution in customInstitutions" :key="institution.id">
              <div class="flex items-start justify-between">
                <div class="flex items-center gap-3 flex-1">
                  <div class="w-12 h-12 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center p-2">
                    <img :src="institution.logo_base64" :alt="institution.name" class="w-full h-full object-contain" />
                  </div>
                  <div class="flex-1">
                    <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-1">
                      {{ institution.name }}
                    </h4>
                    <p class="text-sm text-gray-500 dark:text-gray-400">
                      {{ institution.slug }}
                    </p>
                  </div>
                </div>
                <div v-if="institution.created_by === user?.id" class="flex items-center gap-1">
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
            <ListCard v-for="institution in globalInstitutions" :key="institution.id">
              <div class="flex items-center gap-3 flex-1">
                <div class="w-12 h-12 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center p-2">
                  <img :src="institution.logo_base64" :alt="institution.name" class="w-full h-full object-contain" />
                </div>
                <div class="flex-1">
                  <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-1">
                    {{ institution.name }}
                  </h4>
                  <p class="text-sm text-gray-500 dark:text-gray-400">
                    {{ institution.slug }}
                  </p>
                </div>
              </div>
            </ListCard>
          </CardGrid>
        </div>
      </template>

      <EmptyState
        v-else
        title="Nenhuma instituição cadastrada"
        description="Crie a primeira instituição bancária"
      />
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="sm" :title="modal.isEdit ? 'Editar Instituição' : 'Nova Instituição'" @close="closeModal" :footer-close="false">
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
            <div class="w-16 h-16 bg-white dark:bg-gray-700 rounded-lg flex items-center justify-center p-2">
              <div v-html="sanitizedSvgPreview" class="w-full h-full"></div>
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

const customInstitutions = computed(() =>
  institutions.value.filter((institution: any) => institution.workspace_id)
);

const globalInstitutions = computed(() =>
  institutions.value.filter((institution: any) => !institution.workspace_id)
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
  } catch (err) {
    console.error('Erro ao buscar instituições:', err);
  } finally {
    loading.value = false;
  }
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
