<template>
  <!-- Desktop: campo inline sempre visível -->
  <div class="hidden lg:block">
    <form @submit.prevent="handleSubmit">
      <div class="relative">
        <button type="button" class="absolute -translate-y-1/2 left-4 top-1/2">
          <VIcon name="fa-comments" class="w-5 h-5 text-gray-500 dark:text-gray-400" />
        </button>
        <input
          ref="searchInput"
          v-model="searchQuery"
          type="text"
          placeholder="Pergunte ao Cato..."
          class="dark:bg-dark-900 h-11 w-full rounded-lg border border-gray-200 bg-transparent py-2.5 pl-12 pr-14 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-900 dark:bg-white/[0.03] dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800 xl:w-[430px]"
        />

        <button
          type="button"
          class="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-0.5 rounded-lg border border-gray-200 bg-gray-50 px-[7px] py-[4.5px] text-xs -tracking-[0.2px] text-gray-500 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-400"
        >
          <span>{{ isMac ? '⌘' : 'Ctrl' }}</span>
          <span>K</span>
        </button>
      </div>
    </form>
  </div>

  <!-- Mobile: ícone que abre a busca em overlay (F12 da auditoria PWA/mobile
       — antes a busca global só existia hidden lg:block, sem atalho mobile) -->
  <button
    type="button"
    class="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5 lg:hidden"
    aria-label="Buscar"
    @click="mobileOpen = true"
  >
    <VIcon name="fa-comments" class="w-5 h-5" />
  </button>

  <Teleport to="body">
    <div
      v-if="mobileOpen"
      class="fixed inset-0 z-[99999] bg-gray-900/50 lg:hidden"
      @click="mobileOpen = false"
    >
      <form
        class="fixed inset-x-4 top-[calc(env(safe-area-inset-top,0px)+1rem)]"
        @click.stop
        @submit.prevent="handleMobileSubmit"
      >
        <div class="relative">
          <VIcon name="fa-comments" class="absolute left-4 top-1/2 w-5 h-5 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
          <input
            ref="mobileSearchInput"
            v-model="mobileSearchQuery"
            type="text"
            placeholder="Pergunte ao Cato..."
            class="h-12 w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-12 pr-12 text-base text-gray-800 shadow-theme-lg placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30"
          />
          <button
            type="button"
            class="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5"
            aria-label="Fechar busca"
            @click="mobileOpen = false"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 4L4 12M4 4L12 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const searchInput = ref<HTMLInputElement>()
const searchQuery = ref('')

const mobileOpen = ref(false)
const mobileSearchInput = ref<HTMLInputElement>()
const mobileSearchQuery = ref('')

watch(mobileOpen, async (open) => {
  if (open) {
    await nextTick()
    mobileSearchInput.value?.focus()
  }
})

const isMac = computed(() => {
  return typeof navigator !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0
})

const handleSubmit = () => {
  if (searchQuery.value.trim()) {
    // Navegar para /chat com a query como parâmetro
    router.push({
      path: '/chat',
      query: { message: searchQuery.value.trim() }
    })
    searchQuery.value = '' // Limpar após enviar
  }
}

const handleMobileSubmit = () => {
  if (mobileSearchQuery.value.trim()) {
    router.push({
      path: '/chat',
      query: { message: mobileSearchQuery.value.trim() }
    })
    mobileSearchQuery.value = ''
    mobileOpen.value = false
  }
}

const handleKeydown = (event: KeyboardEvent) => {
  const isModifierPressed = isMac.value ? event.metaKey : event.ctrlKey
  
  if (isModifierPressed && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    searchInput.value?.focus()
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>
