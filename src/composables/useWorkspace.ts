import { ref } from 'vue'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'

export function useWorkspace() {
  const { user } = useAuth()
  const currentWorkspace = ref('')
  const loading = ref(false)

  const fetchCurrentWorkspace = async () => {
    if (!user.value) return

    loading.value = true
    try {
      // Buscar workspaces onde o usuário é membro (incluindo owner)
      const { data, error } = await supabase
        .from('workspace_members')
        .select(`
          workspace:workspaces(name)
        `)
        .eq('user_id', user.value.id)
        .limit(1)
        .single()

      if (error) throw error

      currentWorkspace.value = (data as any)?.workspace?.name || 'Workspace'
    } catch (err) {
      console.error('Erro ao buscar workspace:', err)
      currentWorkspace.value = 'Workspace'
    } finally {
      loading.value = false
    }
  }

  return {
    currentWorkspace,
    loading,
    fetchCurrentWorkspace
  }
}
