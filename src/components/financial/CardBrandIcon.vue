<template>
  <VIcon :name="slug" :class="cls" />
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  brand?: string | null
  class?: string
}>()

const cls = computed(() => props.class || 'w-6 h-6')

// Mesmo ícone (oh-vue-icons fa-cc-*) já usado no combo de bandeira do
// formulário de edição (getBrandIcon/brands em CreditCards.vue) — só
// normaliza a caixa, já que credit_cards.brand não é padronizado
// ('mastercard' vs 'Mastercard' no array de bandeiras do formulário).
const brandIcons: Record<string, string> = {
  'visa': 'fa-cc-visa',
  'mastercard': 'fa-cc-mastercard',
  'american express': 'fa-cc-amex',
  'amex': 'fa-cc-amex',
  'elo': 'fa-credit-card',
  'hipercard': 'fa-credit-card',
}

const slug = computed(() => {
  const brand = (props.brand || '').trim().toLowerCase()
  return brandIcons[brand] || 'fa-credit-card'
})
</script>
