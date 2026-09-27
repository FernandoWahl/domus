<template>
  <!-- Cabeçalho padrão de tela: título + seletor de período (slot, ex.:
       MonthCarousel) + "ocultar saldos" à direita. No celular o seletor
       desce pra uma linha própria de largura total (order-3 + w-full). -->
  <div class="mb-6 flex flex-wrap items-center gap-3">
    <h2 class="order-1 min-w-0 truncate text-xl font-semibold text-gray-800 dark:text-white/90">
      {{ pageTitle }}
    </h2>
    <div v-if="$slots.default" class="order-3 flex w-full min-w-0 items-center gap-3 sm:order-1 sm:w-auto">
      <slot></slot>
    </div>
    <span class="order-2 flex-1"></span>
    <!-- Ações da tela (ex.: PageAddButton), sempre à esquerda do olho. -->
    <div v-if="$slots.actions" class="order-2 flex items-center gap-2">
      <slot name="actions"></slot>
    </div>
    <BalanceVisibilityToggle class="order-2" />
  </div>
</template>

<script setup lang="ts">
import BalanceVisibilityToggle from '@/components/layout/header/BalanceVisibilityToggle.vue'

interface BreadcrumbProps {
  pageTitle: string
}

defineProps<BreadcrumbProps>()
</script>
