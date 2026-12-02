<template>
  <div ref="triggerRef" class="relative">
    <span class="absolute left-0 top-1/2 -translate-y-1/2 px-2.5 py-2 text-gray-500 dark:text-gray-400">
      <div v-if="selectedAccount" class="w-4 h-4 rounded overflow-hidden flex items-center justify-center">
        <InstitutionLogo v-if="selectedAccount.institutions?.logo_base64" :src="selectedAccount.institutions.logo_base64" class="h-full w-full" />
        <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
        </svg>
      </div>
      <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
      </svg>
    </span>
    <input aria-label="Buscar conta"
      v-model="search"
      @focus="onFocus"
      @blur="onBlur"
      @input="filterAccounts"
      type="text"
      placeholder="Buscar conta..."
      autocomplete="off"
      :class="showSelectedBalance ? 'pr-28' : 'pr-2'"
      class="h-11 w-full rounded-lg border border-gray-300 bg-white pl-8 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-1 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white/90"
    />
    <!-- Saldo da conta escolhida, igual ao da lista aberta -->
    <span
      v-if="showSelectedBalance"
      class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 dark:text-gray-500"
    >
      {{ balanceLabel(selectedAccount!.id) }}
    </span>

    <Teleport to="body">
      <div
        v-if="showDropdown"
        ref="panelRef"
        :style="panelStyle"
        class="min-w-[200px] bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600 z-[100050]"
      >
        <div
          @mousedown="selectAccount(null)"
          class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
        >
          <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
            <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
            </svg>
          </div>
          <span class="text-gray-500 dark:text-gray-400">Nenhuma conta</span>
        </div>
        <div
          v-for="account in filteredAccounts"
          :key="account.id"
          @mousedown="selectAccount(account)"
          class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
        >
          <div class="w-6 h-6 rounded-lg overflow-hidden mr-3 shrink-0">
            <InstitutionLogo v-if="account.institutions?.logo_base64" :src="account.institutions.logo_base64" class="h-full w-full" />
            <svg v-else class="w-4 h-4 text-gray-600 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
            </svg>
          </div>
          <span class="text-gray-900 dark:text-white truncate">{{ account.name }}</span>
          <span class="ml-1.5 text-xs text-gray-400 dark:text-gray-500 shrink-0">({{ balanceLabel(account.id) }})</span>
        </div>
        <div v-if="filteredAccounts.length === 0" class="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">
          Nenhuma conta encontrada
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import InstitutionLogo from '@/components/financial/InstitutionLogo.vue';
// Único seletor de conta do app (input com busca + logo da instituição) —
// usado em todo formulário que escolhe conta, em vez de cada tela ter seu
// próprio <select>. Saldo no combo respeita a preferência global de
// exibição de saldos (useBalanceVisibility) — some mesmo com o valor
// mascarado, não deixa passar batido pra quem escondeu saldo no resto do app.
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { useWorkspaceStore } from '@/stores/workspace'
import { useBalanceVisibility } from '@/composables/useBalanceVisibility'
import { useFloatingPanel } from '@/composables/useFloatingPanel'
import { storeToRefs } from 'pinia'

interface Account {
  id: string
  name: string
  archived?: boolean
  institutions?: { logo_base64?: string | null } | null
}

const props = defineProps<{
  modelValue: string | null | undefined
  accounts: Account[]
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string | null] }>()

const workspaceStore = useWorkspaceStore()
const { currentWorkspace } = storeToRefs(workspaceStore)
const { showBalances } = useBalanceVisibility()

const search = ref('')
const showDropdown = ref(false)
const filteredAccounts = ref<Account[]>([])
const balances = ref<Record<string, number>>({})
const triggerRef = ref<HTMLElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const { style: panelStyle } = useFloatingPanel(triggerRef, panelRef, showDropdown)

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0)
const balanceLabel = (accountId: string) => (showBalances.value ? formatCurrency(balances.value[accountId] || 0) : '••••••')

const fetchBalances = async () => {
  if (!currentWorkspace.value) return
  const now = new Date()
  const monthDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  const { data } = await supabase.rpc('get_balances_for_month', { p_month: monthDate, p_workspace_id: currentWorkspace.value.id })
  const map: Record<string, number> = {}
  ;(data || []).forEach((r: any) => { map[r.account_id] = Number(r.saldo_atual) || 0 })
  balances.value = map
}

watch(currentWorkspace, fetchBalances, { immediate: true })

const availableAccounts = computed(() => props.accounts.filter((a) => !a.archived || a.id === props.modelValue))

const selectedAccount = computed(() => props.accounts.find((a) => a.id === props.modelValue) ?? null)
const showSelectedBalance = computed(() => !!selectedAccount.value && !showDropdown.value)

watch(
  () => props.modelValue,
  () => {
    if (!showDropdown.value) search.value = selectedAccount.value?.name ?? ''
  },
  { immediate: true },
)

const filterAccounts = () => {
  const term = search.value.toLowerCase()
  filteredAccounts.value = term
    ? availableAccounts.value.filter((a) => a.name.toLowerCase().includes(term))
    : availableAccounts.value
}

const onFocus = () => {
  search.value = ''
  showDropdown.value = true
  filterAccounts()
}

const onBlur = () => {
  // Espera o @mousedown do item processar antes de fechar (senão o clique
  // no item nunca chega a disparar).
  setTimeout(() => {
    showDropdown.value = false
    search.value = selectedAccount.value?.name ?? ''
  }, 200)
}

const selectAccount = (account: Account | null) => {
  emit('update:modelValue', account?.id ?? null)
  search.value = account?.name ?? ''
  showDropdown.value = false
}
</script>
