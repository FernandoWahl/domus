<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <div class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6">
      <div class="mb-6 flex items-center justify-between">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Gerencie as instituições bancárias disponíveis no sistema.
        </p>
        <button
          @click="openCreateModal"
          class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600"
        >
          Nova Instituição
        </button>
      </div>

      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else-if="institutions.length > 0" class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="institution in institutions"
          :key="institution.id"
          class="relative p-6 bg-white border border-gray-200 rounded-xl hover:shadow-md transition-shadow dark:bg-gray-800 dark:border-gray-700"
        >
          <div class="flex items-start justify-between mb-4">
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
            <div class="flex items-center gap-2">
              <button
                class="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                @click="openEditModal(institution)"
                title="Editar instituição"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              <button
                class="p-2 text-red-400 hover:text-red-600 dark:hover:text-red-300"
                @click="confirmDelete(institution)"
                title="Excluir instituição"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="flex flex-col items-center justify-center py-12 text-center">
        <svg class="w-16 h-16 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
        </svg>
        <h3 class="text-lg font-semibold text-gray-600 dark:text-gray-300 mb-2">
          Nenhuma instituição cadastrada
        </h3>
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Crie a primeira instituição bancária
        </p>
      </div>
    </div>

    <!-- Modal de Criação/Edição -->
    <div
      v-if="modal.show"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999"
    >
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" @click="closeModal"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            {{ modal.isEdit ? 'Editar Instituição' : 'Nova Instituição' }}
          </h3>
          <button @click="closeModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form @submit.prevent="saveInstitution" class="space-y-4">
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

          <div class="flex justify-end gap-3 pt-4">
            <button
              type="button"
              @click="closeModal"
              class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="modal.loading"
              class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50"
            >
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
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
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" @click="closeDeleteModal"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-red-600 dark:text-red-400">Excluir Instituição</h3>
          <button @click="closeDeleteModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="mb-6">
          <p class="text-gray-700 dark:text-gray-300 mb-2">Tem certeza que deseja excluir a instituição:</p>
          <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.institution?.name }}"</p>
          <p class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita.</p>
        </div>

        <div class="flex justify-end gap-3">
          <button
            @click="closeDeleteModal"
            class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
          >
            Cancelar
          </button>
          <button
            @click="deleteInstitution"
            :disabled="deleteModal.loading"
            class="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
          >
            {{ deleteModal.loading ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import DOMPurify from 'dompurify';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/composables/useAuth';

const { user } = useAuth();
const currentPageTitle = ref('Instituições');
const loading = ref(false);
const institutions = ref([]);

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  institutionId: null,
  form: {
    name: '',
    svg: ''
  }
});

const deleteModal = ref({
  show: false,
  loading: false,
  institution: null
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
    institutionId: null,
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
};

const saveInstitution = async () => {
  modal.value.loading = true;
  try {
    const slug = generateSlug(modal.value.form.name);
    const logoBase64 = svgToBase64(modal.value.form.svg);

    if (modal.value.isEdit) {
      const { error } = await supabase
        .from('institutions')
        .update({
          name: modal.value.form.name,
          slug,
          logo_base64: logoBase64
        })
        .eq('id', modal.value.institutionId);

      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('institutions')
        .insert({
          name: modal.value.form.name,
          slug,
          logo_base64: logoBase64,
          created_by: user.value?.id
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
    const { error } = await supabase
      .from('institutions')
      .delete()
      .eq('id', deleteModal.value.institution.id);

    if (error) throw error;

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
