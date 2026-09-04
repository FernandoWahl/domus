<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <div
      class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6"
    >
      <div class="mb-6 flex items-center justify-between">
        <div>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie seus espaços de trabalho.
          </p>
        </div>
        <div class="text-sm text-gray-500 dark:text-gray-400">
          {{ ownedWorkspaces }}/3 espaços próprios
        </div>
      </div>

      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="workspace in workspaces"
          :key="workspace.id"
          class="relative p-6 bg-white border border-gray-200 rounded-xl hover:shadow-md transition-shadow dark:bg-gray-800 dark:border-gray-700"
        >
          <div class="flex items-start justify-between mb-4">
            <div class="flex-1">
              <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-1">
                {{ workspace.name }}
              </h4>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                Criado em {{ formatDate(workspace.created_at) }}
              </p>
            </div>
            <div class="flex items-center gap-2">
              <span
                v-if="workspace.is_current"
                class="px-2 py-1 text-xs font-medium text-green-700 bg-green-100 rounded-full dark:text-green-400 dark:bg-green-900/20"
              >
                Atual
              </span>
              <button
                v-if="workspace.user_role === 'owner'"
                class="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                @click="openEditModal(workspace)"
                title="Editar espaço"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              <button
                v-if="workspaces.length > 1 && workspace.user_role === 'owner'"
                :disabled="workspace.is_current"
                class="p-2 text-red-400 hover:text-red-600 dark:hover:text-red-300 disabled:opacity-30 disabled:cursor-not-allowed"
                @click="confirmDelete(workspace)"
                :title="workspace.is_current ? 'Não é possível excluir o espaço atual' : 'Excluir espaço'"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>

          <div class="space-y-2 text-sm text-gray-600 dark:text-gray-400">
            <div class="flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
              <span>{{ workspace.member_count || 1 }} membro(s)</span>
            </div>
            <div class="flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 00-2-2z" />
              </svg>
              <span>{{ translateCatoMode(workspace.cato_mode) }}</span>
            </div>
          </div>

          <div class="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
            <button
              @click="selectWorkspace(workspace)"
              :disabled="workspace.is_current || workspace.selecting"
              class="w-full px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <div v-if="workspace.selecting" class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              {{ workspace.selecting ? 'Selecionando...' : workspace.is_current ? 'Workspace Atual' : 'Selecionar' }}
            </button>
          </div>
        </div>

        <!-- Card para criar novo workspace -->
        <div
          v-if="ownedWorkspaces < 3"
          class="relative p-6 bg-gray-50 border-2 border-dashed border-gray-300 rounded-xl hover:border-gray-400 transition-colors dark:bg-gray-800/50 dark:border-gray-600 dark:hover:border-gray-500 cursor-pointer"
          @click="openCreateModal"
        >
          <div class="flex flex-col items-center justify-center text-center py-8">
            <svg class="w-12 h-12 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
            <h4 class="text-lg font-semibold text-gray-600 dark:text-gray-300 mb-2">
              Novo Espaço
            </h4>
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Criar um novo workspace
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal de Edição -->
    <div
      v-if="editModal.show"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        aria-hidden="true"
        @click="closeEditModal"
      ></div>
      <div
        class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10"
      >
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            Editar Workspace
          </h3>
          <button
            @click="closeEditModal"
            class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form @submit.prevent="saveWorkspace" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Nome do Workspace
            </label>
            <input
              v-model="editModal.form.name"
              type="text"
              required
              maxlength="50"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <p class="text-xs text-gray-500 mt-1">{{ editModal.form.name.length }}/50 caracteres</p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Modo do Cato
            </label>
            <select
              v-model="editModal.form.cato_mode"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            >
              <option value="standard">Padrão</option>
              <option value="sarcastic">Sarcástico</option>
              <option value="mentor">Mentor</option>
            </select>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Objetivos Financeiros
            </label>
            <textarea
              v-model="editModal.form.financial_goals"
              rows="3"
              placeholder="Descreva seus objetivos financeiros..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            ></textarea>
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <button
              type="button"
              @click="closeEditModal"
              class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="editModal.loading"
              class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50"
            >
              {{ editModal.loading ? 'Salvando...' : 'Salvar' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal de Criação -->
    <div
      v-if="createModal.show"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        aria-hidden="true"
        @click="closeCreateModal"
      ></div>
      <div
        class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10"
      >
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            Novo Workspace
          </h3>
          <button
            @click="closeCreateModal"
            class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form @submit.prevent="createWorkspace" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Nome do Workspace
            </label>
            <input
              v-model="createModal.form.name"
              type="text"
              required
              maxlength="50"
              placeholder="Ex: Casa, Trabalho, Família..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <p class="text-xs text-gray-500 mt-1">{{ createModal.form.name.length }}/50 caracteres</p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Modo do Cato
            </label>
            <select
              v-model="createModal.form.cato_mode"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            >
              <option value="standard">Padrão</option>
              <option value="sarcastic">Sarcástico</option>
              <option value="mentor">Mentor</option>
            </select>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Objetivos Financeiros
            </label>
            <textarea
              v-model="createModal.form.financial_goals"
              rows="3"
              placeholder="Descreva seus objetivos financeiros..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            ></textarea>
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <button
              type="button"
              @click="closeCreateModal"
              class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="createModal.loading"
              class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50"
            >
              {{ createModal.loading ? 'Criando...' : 'Criar Workspace' }}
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
            Excluir Workspace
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
            Tem certeza que deseja excluir o workspace:
          </p>
          <p class="font-semibold text-gray-900 dark:text-white">
            "{{ deleteModal.workspace?.name }}"
          </p>
          <p class="text-sm text-red-600 dark:text-red-400 mt-2">
            Esta ação não pode ser desfeita e todos os dados serão perdidos.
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
            @click="deleteWorkspace"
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
import { ref, onMounted } from "vue";
import { useRouter } from 'vue-router';
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/composables/useAuth";
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from 'pinia';

interface Workspace {
  id: string;
  name: string;
  created_at: string;
  cato_mode?: string;
  financial_goals?: string;
  member_count?: number;
  user_role?: string;
  is_current?: boolean;
  selecting?: boolean;
}

const currentPageTitle = ref("Meus Espaços");
const { user } = useAuth();
const router = useRouter();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { warning: showWarning, error: showError, success: showSuccess } = useToast();
const loading = ref(false);
const workspaces = ref<Workspace[]>([]);
const ownedWorkspaces = ref(0);

const editModal = ref<{
  show: boolean;
  loading: boolean;
  workspace: Workspace | null;
  form: { name: string; cato_mode: string; financial_goals: string };
}>({
  show: false,
  loading: false,
  workspace: null,
  form: {
    name: '',
    cato_mode: 'standard',
    financial_goals: ''
  }
});

const createModal = ref<{
  show: boolean;
  loading: boolean;
  form: { name: string; cato_mode: string; financial_goals: string };
}>({
  show: false,
  loading: false,
  form: {
    name: '',
    cato_mode: 'standard',
    financial_goals: ''
  }
});

const deleteModal = ref<{ show: boolean; loading: boolean; workspace: Workspace | null }>({
  show: false,
  loading: false,
  workspace: null
});

const fetchWorkspaces = async () => {
  if (!user.value) return;

  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('workspace_members')
      .select(`
        workspace:workspaces(*),
        role
      `)
      .eq('user_id', user.value.id)
      .order('workspace(name)', { ascending: true });

    if (error) throw error;

    // Marcar workspace atual baseado na store
    // supabase-js sem Database types tipa o embed workspace:workspaces(*) como
    // array por padrão (não sabe que é FK many-to-one) — na prática é 1 objeto.
    workspaces.value = ((data ?? []).map((item: any) => ({
      ...item.workspace,
      user_role: item.role,
      is_current: currentWorkspace.value?.id === item.workspace.id
    })) || []) as Workspace[];
    
    // Contar apenas workspaces onde é owner
    ownedWorkspaces.value = workspaces.value.filter(w => w.user_role === 'owner').length;
    
    console.log('Workspaces carregados:', workspaces.value.length, 'Próprios:', ownedWorkspaces.value);
  } catch (err) {
    console.error('Erro ao buscar workspaces:', err);
    showError('Erro ao carregar workspaces');
  } finally {
    loading.value = false;
  }
};

const translateCatoMode = (mode: string | undefined) => {
  const translations: Record<string, string> = {
    'standard': 'Padrão',
    'sarcastic': 'Sarcástico',
    'mentor': 'Mentor'
  };
  return (mode && translations[mode]) || 'Padrão';
};

const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleDateString('pt-BR');
};

const selectWorkspace = (workspace: any) => {
  // Adicionar estado de loading
  workspace.selecting = true;
  
  // 1. Guarda no estado global + LocalStorage
  workspaceStore.setWorkspace(workspace);
  
  // 2. Atualiza a lista para mostrar o novo workspace atual
  workspaces.value = workspaces.value.map(ws => ({
    ...ws,
    is_current: ws.id === workspace.id,
    selecting: false // Remove loading de todos
  }));
  
  showSuccess(`Workspace "${workspace.name}" selecionado!`);
  console.log('Workspace selecionado:', workspace.name);
  // 3. Redireciona para o dashboard
  router.push('/dashboard');
};

const openEditModal = (workspace: any) => {
  editModal.value.workspace = workspace;
  editModal.value.form = {
    name: workspace.name,
    cato_mode: workspace.cato_mode || 'standard',
    financial_goals: workspace.financial_goals || ''
  };
  editModal.value.show = true;
};

const closeEditModal = () => {
  editModal.value.show = false;
  editModal.value.workspace = null;
  editModal.value.form = {
    name: '',
    cato_mode: 'standard',
    financial_goals: ''
  };
};

const saveWorkspace = async () => {
  const workspace = editModal.value.workspace;
  if (!workspace) return;

  // Validação de nome duplicado
  const duplicateName = workspaces.value.find(ws =>
    ws.name.toLowerCase() === editModal.value.form.name.toLowerCase() &&
    ws.id !== workspace.id
  );

  if (duplicateName) {
    showError('Já existe um workspace com este nome');
    return;
  }

  const isCurrentWorkspace = currentWorkspace.value?.id === workspace.id;

  editModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('workspaces')
      .update({
        name: editModal.value.form.name,
        cato_mode: editModal.value.form.cato_mode,
        financial_goals: editModal.value.form.financial_goals
      })
      .eq('id', workspace.id);

    if (error) throw error;

    // Atualizar lista local
    await fetchWorkspaces();
    closeEditModal();
    
    showSuccess('Workspace atualizado com sucesso!');
    
    // Se editou o workspace atual, vai para home
    if (isCurrentWorkspace) {
      router.push('/');
    }
  } catch (err) {
    console.error('Erro ao salvar workspace:', err);
    showError('Erro ao salvar workspace');
    editModal.value.loading = false;
  }
};

const openCreateModal = () => {
  if (workspaces.value.length >= 3) {
    showWarning('Você já atingiu o limite de 3 workspaces.');
    return;
  }
  createModal.value.show = true;
};

const closeCreateModal = () => {
  createModal.value.show = false;
  createModal.value.form = {
    name: '',
    cato_mode: 'standard',
    financial_goals: ''
  };
};

const createWorkspace = async () => {
  if (!user.value) return;

  // Validação de nome duplicado
  const duplicateName = workspaces.value.find(ws => 
    ws.name.toLowerCase() === createModal.value.form.name.toLowerCase()
  );
  
  if (duplicateName) {
    showError('Já existe um workspace com este nome');
    return;
  }

  createModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('workspaces')
      .insert({
        name: createModal.value.form.name,
        owner_id: user.value.id,
        cato_mode: createModal.value.form.cato_mode,
        financial_goals: createModal.value.form.financial_goals
      });

    if (error) throw error;

    // Atualizar lista
    await fetchWorkspaces();
    closeCreateModal();
    showSuccess('Workspace criado com sucesso!');
  } catch (err) {
    console.error('Erro ao criar workspace:', err);
    showError('Erro ao criar workspace');
  } finally {
    createModal.value.loading = false;
  }
};

const confirmDelete = (workspace: any) => {
  if (workspace.is_current) {
    showWarning('Não é possível excluir o workspace atual. Selecione outro workspace primeiro.');
    return;
  }
  deleteModal.value.workspace = workspace;
  deleteModal.value.show = true;
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.workspace = null;
};

const deleteWorkspace = async () => {
  const workspace = deleteModal.value.workspace;
  if (!workspace) return;

  const isCurrentWorkspace = currentWorkspace.value?.id === workspace.id;

  deleteModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('workspaces')
      .delete()
      .eq('id', workspace.id);

    if (error) throw error;

    // Se o workspace excluído era o atual, limpa da store e vai para home
    if (isCurrentWorkspace) {
      workspaceStore.clearWorkspace();
      router.push('/');
      return;
    }

    // Atualizar lista
    await fetchWorkspaces();
    closeDeleteModal();
    showSuccess('Workspace excluído com sucesso!');
  } catch (err) {
    console.error('Erro ao excluir workspace:', err);
    showError('Erro ao excluir workspace');
    deleteModal.value.loading = false;
  }
};

onMounted(() => {
  fetchWorkspaces();
});
</script>
