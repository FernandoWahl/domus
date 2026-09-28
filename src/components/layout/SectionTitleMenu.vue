<template>
  <!-- Título da tela que troca de aba (celular/tablet, onde a sidebar com os
       subitens fica escondida). No celular abre uma folha de baixo; no tablet,
       um menu suspenso. -->
  <div ref="rootRef" class="relative min-w-0">
    <button
      type="button"
      class="flex min-w-0 items-center gap-1.5 text-xl font-semibold text-gray-800 dark:text-white/90"
      :aria-expanded="open"
      aria-haspopup="menu"
      @click="open = !open"
    >
      <span class="truncate">{{ title }}</span>
      <svg class="size-5 shrink-0 text-brand-500 transition-transform" :class="open ? 'rotate-180' : ''" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <div
      v-if="open"
      role="menu"
      class="absolute left-0 top-full z-50 mt-2 hidden min-w-56 flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900 sm:flex"
    >
      <router-link
        v-for="tab in tabs"
        :key="tab.path"
        :to="tab.path"
        role="menuitem"
        :class="itemClass(tab)"
        @click="open = false"
      >
        <VIcon :name="tab.icon" class="size-4 shrink-0" />
        {{ tab.label }}
        <span v-if="tab.badge === 'bankFeed' && bankFeedCounts.pending" class="ml-auto rounded-full bg-brand-500 px-1.5 text-[10px] font-bold leading-4 text-gray-950">{{ bankFeedCounts.pending }}</span>
      </router-link>
    </div>

    <ActionSheet :show="open" :title="sectionName" @close="open = false">
      <router-link
        v-for="tab in tabs"
        :key="tab.path"
        :to="tab.path"
        :class="itemClass(tab)"
        @click="open = false"
      >
        <VIcon :name="tab.icon" class="size-4 shrink-0" />
        {{ tab.label }}
        <span v-if="tab.badge === 'bankFeed' && bankFeedCounts.pending" class="ml-auto rounded-full bg-brand-500 px-1.5 text-[10px] font-bold leading-4 text-gray-950">{{ bankFeedCounts.pending }}</span>
      </router-link>
    </ActionSheet>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import ActionSheet from '@/components/common/ActionSheet.vue'
import type { SectionTab } from '@/navigation/sections'
import { useBankFeedCounts } from '@/composables/useBankFeed'

const props = defineProps<{
  title: string
  sectionName: string
  tabs: SectionTab[]
  activePath?: string
}>()

const open = ref(false)
const { counts: bankFeedCounts } = useBankFeedCounts()
const rootRef = ref<HTMLElement | null>(null)

const itemClass = (tab: SectionTab) => [
  'flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium sm:py-2',
  props.activePath === tab.path
    ? 'bg-brand-500/10 text-brand-600 dark:text-brand-400'
    : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5',
]

// Menu suspenso (tablet) fecha ao clicar fora. A folha do celular é
// teleportada e já fecha pelo próprio fundo escuro.
const onDocumentClick = (event: MouseEvent) => {
  if (window.matchMedia('(max-width: 639px)').matches) return
  if (rootRef.value && !rootRef.value.contains(event.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('click', onDocumentClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick))
</script>
