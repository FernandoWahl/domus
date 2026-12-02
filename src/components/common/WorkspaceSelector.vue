<template>
  <div
    v-if="shouldShowModal"
    class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-[99999]"
  >
    <div class="fixed inset-0 h-full w-full bg-black/80 backdrop-blur-sm"></div>
    <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
      <div class="text-center mb-6">
        <h3 class="text-xl font-semibold text-gray-800 dark:text-white/90 mb-2">
          Selecione um Espaço
        </h3>
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Escolha o espaço para continuar
        </p>
      </div>

      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else class="space-y-3">
        <button
          v-for="workspace in workspaces"
          :key="workspace.id"
          @click="selectWorkspace(workspace)"
          class="w-full p-4 text-left border rounded-lg hover:border-brand-500 hover:bg-brand-50 transition-colors dark:hover:border-brand-500 dark:hover:bg-brand-900/20"
          :class="{
            'border-brand-500 bg-brand-50 dark:border-brand-500 dark:bg-brand-900/20': currentWorkspace?.id === workspace.id,
            'border-gray-200 dark:border-gray-700': currentWorkspace?.id !== workspace.id
          }"
        >
          <div class="flex items-center justify-between">
            <div>
              <h4 class="font-medium text-gray-800 dark:text-white/90">
                {{ workspace.name }}
              </h4>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                {{ getCatoDescription(workspace.cato_mode) }}
              </p>
            </div>
            <div class="flex items-center gap-2">
              <span
                v-if="currentWorkspace?.id === workspace.id"
                class="text-xs font-medium text-brand-600 dark:text-brand-400"
              >
                Atual
              </span>
              <svg class="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </div>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '@/stores/workspace'
import { useAuth } from '@/composables/useAuth'
import { supabase } from '@/lib/supabase'
import { storeToRefs } from 'pinia'

const { user } = useAuth()
const router = useRouter()
const workspaceStore = useWorkspaceStore()
const { currentWorkspace, showModal } = storeToRefs(workspaceStore)

const loading = ref(false)
const workspaces = ref<any[]>([])

const shouldShowModal = computed(() => {
  return showModal.value || (!currentWorkspace.value && workspaces.value.length > 0)
})

const translateCatoMode = (mode: string) => {
  const translations: Record<string, string> = {
    'standard': 'Padrão',
    'sarcastic': 'Sarcástico',
    'mentor': 'Mentor'
  }
  return translations[mode] || 'Padrão'
}

const getCatoDescription = (mode: string) => {
  const descriptions: Record<string, string> = {
    'standard': 'Padrão - Profissional e objetivo',
    'sarcastic': 'Sarcástico - Crítico e irônico',
    'mentor': 'Mentor - Educativo e paciente'
  }
  return descriptions[mode] || 'Padrão - Profissional e objetivo'
}

const fetchWorkspaces = async () => {
  if (!user.value) return

  loading.value = true
  try {
    const { data, error } = await supabase
      .from('workspace_members')
      .select(`
        workspace:workspaces(*),
        role
      `)
      .eq('user_id', user.value.id)
      .order('workspace(name)', { ascending: true })

    if (error) throw error

    workspaces.value = data?.map((item: any) => ({
      ...item.workspace,
      user_role: item.role
    })) || []

    // Se tiver apenas 1 workspace, seleciona automaticamente
    if (workspaces.value.length === 1 && !currentWorkspace.value) {
      selectWorkspace(workspaces.value[0])
    }
  } catch (err) {
    console.error('Erro ao buscar workspaces:', err)
  } finally {
    loading.value = false
  }
}

const selectWorkspace = (workspace: any) => {
  workspaceStore.setWorkspace(workspace)
  void router.push('/')
}

onMounted(async () => {
  if (user.value) {
    // Primeiro valida se o workspace atual ainda existe
    await workspaceStore.validateCurrentWorkspace(user.value.id)
    // Depois busca todos os workspaces
    await fetchWorkspaces()
  }
})
</script>
