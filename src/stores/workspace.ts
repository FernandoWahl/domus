import { defineStore } from 'pinia'
import { ref } from 'vue'
import { supabase } from '@/lib/supabase'

export const useWorkspaceStore = defineStore('workspace', () => {
  // Estado: Tenta pegar do LocalStorage primeiro, se não tiver, começa null
  const currentWorkspace = ref(
    JSON.parse(localStorage.getItem('activeWorkspace') || 'null')
  )

  const showModal = ref(false)

  // Ação: Define o workspace e salva no navegador
  function setWorkspace(workspace: any) {
    currentWorkspace.value = workspace
    showModal.value = false
    // Salva no LocalStorage para persistir após refresh (F5)
    localStorage.setItem('activeWorkspace', JSON.stringify(workspace))
  }

  // Ação: Abre modal de seleção
  function openModal() {
    showModal.value = true
  }

  // Ação: Limpa (útil para logout)
  function clearWorkspace() {
    currentWorkspace.value = null
    localStorage.removeItem('activeWorkspace')
  }

  // Ação: Verifica se o workspace atual ainda existe
  async function validateCurrentWorkspace(userId: string) {
    if (!currentWorkspace.value) return

    try {
      // Verificar se o usuário ainda tem acesso ao workspace (como owner ou membro)
      const { data, error } = await supabase
        .from('workspace_members')
        .select(`
          workspace:workspaces(*)
        `)
        .eq('workspace_id', currentWorkspace.value.id)
        .eq('user_id', userId)
        .single()

      if (error || !data?.workspace) {
        // Usuário não tem mais acesso, limpa
        clearWorkspace()
      } else {
        // Atualiza com dados mais recentes
        setWorkspace(data.workspace)
      }
    } catch (err) {
      console.error('Erro ao validar workspace:', err)
      clearWorkspace()
    }
  }

  return { currentWorkspace, showModal, setWorkspace, openModal, clearWorkspace, validateCurrentWorkspace }
})
