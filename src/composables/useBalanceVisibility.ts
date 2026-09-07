import { ref } from 'vue'
import { supabase } from '@/lib/supabase'

const showBalances = ref(true)

export function useBalanceVisibility() {
  const loadBalanceVisibility = async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('show_balances')
      .eq('id', userId)
      .single()

    if (error) {
      console.error('Erro ao carregar preferência de exibição de saldo:', error)
      return
    }

    showBalances.value = data?.show_balances ?? true
  }

  const toggleBalanceVisibility = async (userId: string) => {
    const previous = showBalances.value
    showBalances.value = !previous

    const { error } = await supabase
      .from('profiles')
      .update({ show_balances: showBalances.value })
      .eq('id', userId)

    if (error) {
      console.error('Erro ao salvar preferência de exibição de saldo:', error)
      showBalances.value = previous
    }
  }

  return {
    showBalances,
    loadBalanceVisibility,
    toggleBalanceVisibility,
  }
}
