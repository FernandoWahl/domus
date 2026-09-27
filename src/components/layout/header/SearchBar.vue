<template>
  <!-- Gatilho na sidebar: abre o campo do Cato em overlay (também via ⌘K/Ctrl+K). -->
  <button
    type="button"
    class="flex h-11 items-center gap-3 rounded-lg border border-gray-200 text-theme-sm text-gray-400 transition-colors hover:bg-gray-50 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-500 dark:hover:bg-white/5"
    :class="compact ? 'w-11 justify-center' : 'w-full px-3'"
    :title="compact ? 'Pergunte ao Cato' : undefined"
    aria-label="Pergunte ao Cato"
    @click="open = true"
  >
    <VIcon name="fa-comments" class="size-4 shrink-0 text-brand-500" />
    <template v-if="!compact">
      <span class="flex-1 truncate text-left">Pergunte ao Cato</span>
      <span class="text-xs">{{ isMac ? '⌘' : 'Ctrl' }} K</span>
    </template>
  </button>

  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[99999] bg-gray-900/50"
      @click="open = false"
    >
      <form
        class="fixed inset-x-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] mx-auto max-w-xl lg:top-24"
        @click.stop
        @submit.prevent="handleSubmit"
      >
        <div class="relative">
          <VIcon name="fa-comments" class="absolute left-4 top-1/2 w-5 h-5 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
          <input
            ref="searchInput"
            v-model="searchQuery"
            type="text"
            placeholder="Pergunte ao Cato..."
            class="h-12 w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-12 pr-12 text-base text-gray-800 shadow-theme-lg placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30"
            @keydown.esc="open = false"
          />
          <button
            type="button"
            class="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5"
            aria-label="Fechar"
            @click="open = false"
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

defineProps<{ compact?: boolean }>()

const router = useRouter()
const open = ref(false)
const searchInput = ref<HTMLInputElement>()
const searchQuery = ref('')

watch(open, async (isOpen) => {
  if (isOpen) {
    await nextTick()
    searchInput.value?.focus()
  }
})

const isMac = computed(() => {
  return typeof navigator !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0
})

const handleSubmit = () => {
  const message = searchQuery.value.trim()
  if (!message) return
  router.push({ path: '/chat', query: { message } })
  searchQuery.value = ''
  open.value = false
}

const handleKeydown = (event: KeyboardEvent) => {
  const isModifierPressed = isMac.value ? event.metaKey : event.ctrlKey
  if (isModifierPressed && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    open.value = true
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>
