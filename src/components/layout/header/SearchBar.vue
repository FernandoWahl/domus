<template>
  <!-- Gatilho do Cato na sidebar: abre o spotlight com a conversa atual
       (o atalho ⌘K/Ctrl+K é tratado no próprio CatoSpotlight). -->
  <button
    type="button"
    class="relative flex h-11 items-center gap-3 rounded-lg border text-theme-sm transition-colors"
    :class="[
      compact ? 'w-11 justify-center' : 'w-full px-3',
      isOpen
        ? 'border-brand-500/50 bg-brand-500/10 text-brand-400'
        : 'border-gray-200 text-gray-400 hover:bg-gray-50 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-500 dark:hover:bg-white/5',
    ]"
    :title="compact ? 'Pergunte ao Cato' : undefined"
    :aria-label="hasUnread ? 'Pergunte ao Cato (nova resposta)' : 'Pergunte ao Cato'"
    :aria-pressed="isOpen"
    @click="handleClick"
  >
    <VIcon name="fa-comments" class="size-4 shrink-0 text-brand-500" />
    <template v-if="!compact">
      <span class="flex-1 truncate text-left">Pergunte ao Cato</span>
      <span class="text-xs">{{ isMac ? '⌘' : 'Ctrl' }} K</span>
    </template>
    <span
      v-if="hasUnread"
      class="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-white bg-brand-500 dark:border-gray-900"
      aria-hidden="true"
    ></span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useCatoConversation } from '@/composables/useCatoConversation'
import { useSidebar } from '@/composables/useSidebar'

defineProps<{ compact?: boolean }>()

const route = useRoute()
const { isOpen, hasUnread, toggle } = useCatoConversation()
const { isMobileOpen } = useSidebar()

const isMac = computed(() => {
  return typeof navigator !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0
})

// Na tela do Chat a conversa já está aberta em tela cheia. No celular o
// botão vive na gaveta lateral: fecha a gaveta para mostrar o spotlight.
const handleClick = () => {
  if (route.path === '/chat') return
  isMobileOpen.value = false
  toggle()
}
</script>
