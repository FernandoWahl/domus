import { ref, computed } from 'vue'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'
import md5 from 'md5'

export function useProfile() {
  const { user } = useAuth()
  const loading = ref(false)
  const error = ref<string | null>(null)
  
  // Dados do perfil
  const profile = ref({
    id: '',
    full_name: '',
    email: '',
    avatar_url: ''
  })

  // Computed para separar primeiro nome e sobrenome
  const firstName = computed(() => {
    if (!profile.value.full_name) return ''
    return profile.value.full_name.split(' ')[0] || ''
  })

  const lastName = computed(() => {
    if (!profile.value.full_name) return ''
    const parts = profile.value.full_name.split(' ')
    return parts.slice(1).join(' ') || ''
  })

  // Gerar URL do Gravatar
  const gravatarUrl = computed(() => {
    if (!profile.value.email) return '/images/user/owner.jpg'
    const hash = md5(profile.value.email.toLowerCase().trim())
    return `https://www.gravatar.com/avatar/${hash}?d=identicon&s=80`
  })

  // Buscar dados do perfil
  const fetchProfile = async () => {
    if (!user.value) return

    loading.value = true
    error.value = null

    try {
      const { data, error: fetchError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.value.id)
        .single()

      if (fetchError) throw fetchError

      if (data) {
        profile.value = {
          id: data.id,
          full_name: data.full_name || '',
          email: data.email || user.value.email || '',
          avatar_url: data.avatar_url || ''
        }
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Erro ao carregar perfil'
      console.error('Erro ao buscar perfil:', err)
    } finally {
      loading.value = false
    }
  }

  // Atualizar perfil
  const updateProfile = async (updates: { full_name?: string; avatar_url?: string }) => {
    if (!user.value) return false

    loading.value = true
    error.value = null

    try {
      const { error: updateError } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.value.id)

      if (updateError) throw updateError

      // Atualizar dados locais imediatamente
      profile.value = { ...profile.value, ...updates }
      
      loading.value = false
      
      // Recarregar dados do servidor para garantir sincronização
      await fetchProfile()
      return true
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Erro ao atualizar perfil'
      console.error('Erro ao atualizar perfil:', err)
      loading.value = false
      return false
    }
  }

  return {
    profile,
    firstName,
    lastName,
    gravatarUrl,
    loading,
    error,
    fetchProfile,
    updateProfile
  }
}
