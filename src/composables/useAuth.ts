import { ref, computed } from 'vue'
import { supabase } from '@/lib/supabase'
import { useBalanceVisibility } from './useBalanceVisibility'
import { useThemePreference } from '@/composables/useThemePreference'
import { useAppLock } from './useAppLock'
import { clearPrivateCaches } from '@/lib/pwa'
import { dropBrowserSubscription, releaseDevicePush, syncPushSubscription } from '@/lib/pushDevice'
import type { User, Session } from '@supabase/supabase-js'

const user = ref<User | null>(null)
const session = ref<Session | null>(null)
const loading = ref(true)
// Conta cuja inscrição de push já foi conferida neste carregamento da página
// (o SIGNED_IN do supabase-js se repete ao voltar pra aba).
let pushSyncedFor: string | null = null

const syncDevicePush = (userId: string) => {
  if (pushSyncedFor === userId) return
  pushSyncedFor = userId
  // Fora do callback do onAuthStateChange: chamada ao Supabase lá dentro
  // disputa o lock de auth do supabase-js.
  setTimeout(() => void syncPushSubscription(userId), 0)
}

// O SW avisa quando o navegador trocou a inscrição de push.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'PUSH_SUBSCRIPTION_CHANGED' && user.value) void syncPushSubscription(user.value.id)
  })
}

interface SignUpData {
  email: string
  password: string
  fullName: string
  familyName: string
}

export const useAuth = () => {
  const isAuthenticated = computed(() => !!user.value)

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    
    if (error) throw error
    return data
  }

  const signUp = async (signUpData: SignUpData) => {
    const { data, error } = await supabase.auth.signUp({
      email: signUpData.email,
      password: signUpData.password,
      options: {
        data: {
          full_name: signUpData.fullName,
          family_name: signUpData.familyName,
        },
      },
    })
    
    if (error) throw error
    return data
  }

  const signInWithGoogle = async () => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/signin` },
    })

    if (error) throw error
    return data
  }

  const signOut = async () => {
    // Antes do signOut: apagar a inscrição de push exige a sessão.
    await releaseDevicePush()
    try {
      const { error } = await supabase.auth.signOut()
      if (error && error.status !== 403) throw error
    } catch (err: any) {
      // Se der erro 403 ou session missing, apenas limpar estado local
      if (err?.status === 403 || err?.message?.includes('session')) {
        console.warn('Sessão já expirada, limpando estado local')
      } else {
        throw err
      }
    }
    // O PIN é desta sessão: sair apaga (é assim que se recupera um PIN esquecido).
    useAppLock().wipeCurrentUser()
    // Sempre limpar estado local (isAuthenticated é computed, deriva sozinho de user)
    user.value = null
    pushSyncedFor = null
    await clearPrivateCaches()
  }

  const initialize = async () => {
    loading.value = true
    const { loadBalanceVisibility } = useBalanceVisibility()
    const { loadTheme } = useThemePreference()

    // Get initial session
    const { data: { session: initialSession } } = await supabase.auth.getSession()
    session.value = initialSession
    user.value = initialSession?.user ?? null
    if (user.value) {
      void loadBalanceVisibility(user.value.id)
      void loadTheme(user.value.id)
      syncDevicePush(user.value.id)
    }

    // Listen for auth changes
    supabase.auth.onAuthStateChange((event, newSession) => {
      session.value = newSession
      user.value = newSession?.user ?? null
      if (user.value) {
        void loadBalanceVisibility(user.value.id)
        void loadTheme(user.value.id)
        syncDevicePush(user.value.id)
      }
      if (event === 'SIGNED_OUT') {
        useAppLock().wipeCurrentUser()
        pushSyncedFor = null
        void dropBrowserSubscription()
        void clearPrivateCaches()
      }
    })

    loading.value = false
  }

  return {
    user: computed(() => user.value),
    session: computed(() => session.value),
    isAuthenticated,
    loading: computed(() => loading.value),
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
    initialize,
  }
}
