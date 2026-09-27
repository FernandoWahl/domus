<template>
  <!-- Só existe no mobile: no desktop (lg+) espaço, Cato, conta, saldos e
       notificações vivem na sidebar. Altura = --app-header-offset (main.css). -->
  <header
    class="sticky top-0 z-99999 flex w-full border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:hidden"
    style="padding-top: env(safe-area-inset-top, 0px)"
  >
    <div class="flex w-full items-center gap-2 px-3 py-3">
      <button
        @click="handleMenuClick"
        class="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 dark:text-gray-400"
        :class="isMobileOpen ? 'bg-gray-100 dark:bg-gray-800' : ''"
        :aria-label="isMobileOpen ? 'Fechar menu' : 'Abrir menu'"
      >
        <svg
          v-if="isMobileOpen"
          class="fill-current"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            fill-rule="evenodd"
            clip-rule="evenodd"
            d="M6.21967 7.28131C5.92678 6.98841 5.92678 6.51354 6.21967 6.22065C6.51256 5.92775 6.98744 5.92775 7.28033 6.22065L11.999 10.9393L16.7176 6.22078C17.0105 5.92789 17.4854 5.92788 17.7782 6.22078C18.0711 6.51367 18.0711 6.98855 17.7782 7.28144L13.0597 12L17.7782 16.7186C18.0711 17.0115 18.0711 17.4863 17.7782 17.7792C17.4854 18.0721 17.0105 18.0721 16.7176 17.7792L11.999 13.0607L7.28033 17.7794C6.98744 18.0722 6.51256 18.0722 6.21967 17.7794C5.92678 17.4865 5.92678 17.0116 6.21967 16.7187L10.9384 12L6.21967 7.28131Z"
            fill=""
          />
        </svg>
        <svg
          v-else
          width="16"
          height="12"
          viewBox="0 0 16 12"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            fill-rule="evenodd"
            clip-rule="evenodd"
            d="M0.583252 1C0.583252 0.585788 0.919038 0.25 1.33325 0.25H14.6666C15.0808 0.25 15.4166 0.585786 15.4166 1C15.4166 1.41421 15.0808 1.75 14.6666 1.75L1.33325 1.75C0.919038 1.75 0.583252 1.41422 0.583252 1ZM0.583252 11C0.583252 10.5858 0.919038 10.25 1.33325 10.25L14.6666 10.25C15.0808 10.25 15.4166 10.5858 15.4166 11C15.4166 11.4142 15.0808 11.75 14.6666 11.75L1.33325 11.75C0.919038 11.75 0.583252 11.4142 0.583252 11ZM1.33325 5.25C0.919038 5.25 0.583252 5.58579 0.583252 6C0.583252 6.41421 0.919038 6.75 1.33325 6.75L7.99992 6.75C8.41413 6.75 8.74992 6.41421 8.74992 6C8.74992 5.58579 8.41413 5.25 7.99992 5.25L1.33325 5.25Z"
            fill="currentColor"
          />
        </svg>
      </button>
      <HeaderLogo />
      <span class="flex-1"></span>
      <!-- Cato: abre o spotlight com a conversa atual; vira "fechar" quando aberto. -->
      <button
        v-if="!isChatPage"
        type="button"
        class="relative flex h-11 w-11 items-center justify-center rounded-lg transition-colors"
        :class="isCatoOpen ? 'bg-brand-500 text-gray-950' : 'bg-brand-500/10 text-brand-500'"
        :aria-label="isCatoOpen ? 'Fechar Cato' : hasUnread ? 'Pergunte ao Cato (nova resposta)' : 'Pergunte ao Cato'"
        :aria-expanded="isCatoOpen"
        @click="handleCatoClick"
      >
        <svg v-if="isCatoOpen" class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
        <VIcon v-else name="fa-comments" class="size-5" />
        <span
          v-if="hasUnread && !isCatoOpen"
          class="absolute right-1.5 top-1.5 size-2.5 rounded-full border-2 border-white bg-brand-500 dark:border-gray-900"
          aria-hidden="true"
        ></span>
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useSidebar } from '@/composables/useSidebar'
import { useCatoConversation } from '@/composables/useCatoConversation'
import HeaderLogo from './header/HeaderLogo.vue'

const route = useRoute()
const { toggleMobileSidebar, isMobileOpen } = useSidebar()
const { isOpen: isCatoOpen, hasUnread, toggle: toggleCato, close: closeCato } = useCatoConversation()

// Na tela do Chat a conversa já está em tela cheia.
const isChatPage = computed(() => route.path === '/chat')

const handleMenuClick = () => {
  closeCato()
  toggleMobileSidebar()
}

const handleCatoClick = () => {
  isMobileOpen.value = false
  toggleCato()
}
</script>
