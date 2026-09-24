<template>
  <div class="relative">
    <span class="absolute left-0 top-1/2 -translate-y-1/2 px-2.5 py-2 text-gray-500 dark:text-gray-400">
      <VIcon :name="getBrandIcon(selectedCard?.brand)" class="w-4 h-4" />
    </span>
    <input
      v-model="search"
      @focus="onFocus"
      @blur="onBlur"
      @input="filterCards"
      type="text"
      placeholder="Buscar cartão..."
      autocomplete="off"
      class="h-11 w-full rounded-lg border border-gray-300 bg-white pl-8 pr-2 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-1 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white/90"
    />

    <div
      v-if="showDropdown"
      class="absolute z-50 w-full min-w-[200px] mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
    >
      <div
        @mousedown="selectCard(null)"
        class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
      >
        <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
          <VIcon name="fa-credit-card" class="w-4 h-4 text-gray-400" />
        </div>
        <span class="text-gray-500 dark:text-gray-400">Nenhum cartão</span>
      </div>
      <div
        v-for="card in filteredCards"
        :key="card.id"
        @mousedown="selectCard(card)"
        class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
      >
        <div class="w-6 h-6 rounded-lg mr-3 flex items-center justify-center shrink-0">
          <VIcon :name="getBrandIcon(card.brand)" class="w-4 h-4 text-gray-600 dark:text-gray-300" />
        </div>
        <span class="text-gray-900 dark:text-white truncate">{{ card.name }}{{ card.last_4_digits ? ` •••• ${card.last_4_digits}` : '' }}</span>
        <span class="ml-1.5 text-xs text-gray-400 dark:text-gray-500 shrink-0">({{ invoiceLabel(card.id) }})</span>
      </div>
      <div v-if="filteredCards.length === 0" class="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">
        Nenhum cartão encontrado
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Único seletor de cartão do app (mesmo padrão do AccountPicker) — usado em
// todo formulário que escolhe cartão, em vez de cada tela ter seu próprio
// combo. Fatura atual no combo respeita a preferência global de exibição de
// saldos (useBalanceVisibility), igual ao saldo de conta no AccountPicker.
import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { useWorkspaceStore } from '@/stores/workspace'
import { useBalanceVisibility } from '@/composables/useBalanceVisibility'
import { storeToRefs } from 'pinia'

interface CreditCard {
  id: string
  name: string
  brand?: string | null
  last_4_digits?: string | null
  archived?: boolean
}

const props = defineProps<{
  modelValue: string | null | undefined
  cards: CreditCard[]
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string | null] }>()

const workspaceStore = useWorkspaceStore()
const { currentWorkspace } = storeToRefs(workspaceStore)
const { showBalances } = useBalanceVisibility()

const search = ref('')
const showDropdown = ref(false)
const filteredCards = ref<CreditCard[]>([])
const invoiceTotals = ref<Record<string, number>>({})

const BRAND_ICONS: Record<string, string> = {
  visa: 'fa-cc-visa',
  mastercard: 'fa-cc-mastercard',
  'american express': 'fa-cc-amex',
  elo: 'fa-credit-card',
  hipercard: 'fa-credit-card',
}
const getBrandIcon = (brand?: string | null) => BRAND_ICONS[brand?.toLowerCase() || ''] || 'fa-credit-card'

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0)
const invoiceLabel = (cardId: string) => (showBalances.value ? formatCurrency(invoiceTotals.value[cardId] || 0) : '••••••')

const fetchInvoiceTotals = async () => {
  if (!currentWorkspace.value) return
  const now = new Date()
  const { data } = await supabase
    .from('invoices')
    .select('credit_card_id, total_amount')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('month', now.getMonth() + 1)
    .eq('year', now.getFullYear())
  const map: Record<string, number> = {}
  ;(data || []).forEach((r: any) => { map[r.credit_card_id] = Number(r.total_amount) || 0 })
  invoiceTotals.value = map
}

watch(currentWorkspace, fetchInvoiceTotals, { immediate: true })

const availableCards = computed(() => props.cards.filter((c) => !c.archived || c.id === props.modelValue))

const selectedCard = computed(() => props.cards.find((c) => c.id === props.modelValue) ?? null)

watch(
  () => props.modelValue,
  () => {
    if (!showDropdown.value) search.value = selectedCard.value ? `${selectedCard.value.name}${selectedCard.value.last_4_digits ? ` •••• ${selectedCard.value.last_4_digits}` : ''}` : ''
  },
  { immediate: true },
)

const filterCards = () => {
  const term = search.value.toLowerCase()
  filteredCards.value = term
    ? availableCards.value.filter((c) => c.name.toLowerCase().includes(term))
    : availableCards.value
}

const onFocus = () => {
  search.value = ''
  showDropdown.value = true
  filterCards()
}

const onBlur = () => {
  // Espera o @mousedown do item processar antes de fechar (senão o clique
  // no item nunca chega a disparar).
  setTimeout(() => {
    showDropdown.value = false
    search.value = selectedCard.value ? `${selectedCard.value.name}${selectedCard.value.last_4_digits ? ` •••• ${selectedCard.value.last_4_digits}` : ''}` : ''
  }, 200)
}

const selectCard = (card: CreditCard | null) => {
  emit('update:modelValue', card?.id ?? null)
  search.value = card ? `${card.name}${card.last_4_digits ? ` •••• ${card.last_4_digits}` : ''}` : ''
  showDropdown.value = false
}
</script>
