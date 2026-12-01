<template>
  <!-- Cabeçalho padrão de tela: título + seletor de período (slot, ex.:
       MonthCarousel) + "ocultar saldos" (com o botão de tema ao lado) à direita. No celular o seletor
       desce pra uma linha própria de largura total (order-3 + w-full). -->
  <div class="mb-6 flex flex-wrap items-center gap-3">
    <h2
      :class="[
        'order-1 min-w-0 truncate text-xl font-semibold text-gray-800 dark:text-white/90',
        section ? 'hidden lg:block' : '',
      ]"
    >
      {{ pageTitle }}
    </h2>
    <!-- Abaixo de lg a sidebar (com as abas como subitens) fica escondida:
         o título vira o seletor de aba da seção. -->
    <SectionTitleMenu
      v-if="section"
      class="order-1 lg:hidden"
      :title="pageTitle"
      :section-name="section.name"
      :tabs="section.tabs"
      :active-path="section.activePath"
    />
    <div v-if="$slots.default" class="order-3 flex w-full min-w-0 items-center gap-3 sm:order-1 sm:w-auto">
      <slot></slot>
    </div>
    <span class="order-2 flex-1"></span>
    <!-- Ações da tela (ex.: PageAddButton), sempre à esquerda do olho. -->
    <div v-if="$slots.actions" class="order-2 flex items-center gap-2">
      <slot name="actions"></slot>
    </div>
    <ThemeToggle class="order-2" />
    <BalanceVisibilityToggle class="order-2" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import BalanceVisibilityToggle from '@/components/layout/header/BalanceVisibilityToggle.vue'
import ThemeToggle from '@/components/layout/header/ThemeToggle.vue'
import SectionTitleMenu from '@/components/layout/SectionTitleMenu.vue'
import { useEmbedded } from '@/composables/useEmbedded'
import { findActiveTab, findDestination } from '@/navigation/sections'

interface BreadcrumbProps {
  pageTitle: string
}

defineProps<BreadcrumbProps>()

const route = useRoute()
const { isEmbedded } = useEmbedded()

// Só nas telas que são uma aba (Extrato, Receitas, Cartões...). Telas
// filhas como Faturas do cartão (meta.parent) mantêm o título normal, e o
// app Android tem navegação própria.
const section = computed(() => {
  if (isEmbedded.value || route.meta.parent) return null
  const dest = findDestination(route.path)
  const active = dest?.tabs ? findActiveTab(dest.tabs, route.path) : undefined
  if (!dest?.tabs || !active) return null
  return { name: dest.name, tabs: dest.tabs, activePath: active.path }
})
</script>
