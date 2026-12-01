<template>
  <!-- Ação de criar da tela (substitui o antigo FAB). Vive no slot "actions"
       do PageBreadcrumb, à esquerda do "ocultar saldos".
       - Sem `items`: botão direto, emite `click`.
       - Com `items`: menu suspenso no desktop, ActionSheet no celular.
       No celular vira só o ícone "+" (44px); o rótulo fica no aria-label. -->
  <div v-if="visible" ref="rootRef" class="relative">
    <button
      type="button"
      class="flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 text-sm font-semibold text-gray-900 transition-colors hover:bg-brand-600 max-sm:h-11 max-sm:w-11 sm:px-3.5"
      :aria-label="label"
      :aria-haspopup="hasMenu ? 'menu' : undefined"
      :aria-expanded="hasMenu ? open : undefined"
      @click="handleClick"
    >
      <svg class="size-4 shrink-0 max-sm:size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
        <path d="M12 5v14M5 12h14" />
      </svg>
      <span class="hidden whitespace-nowrap sm:inline">{{ label }}</span>
      <svg
        v-if="hasMenu"
        class="hidden size-3.5 shrink-0 transition-transform sm:block"
        :class="{ 'rotate-180': open }"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>

    <!-- Desktop: menu suspenso -->
    <div
      v-if="open && hasMenu"
      role="menu"
      class="absolute right-0 top-full z-50 mt-2 hidden w-60 flex-col rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900 sm:flex"
    >
      <template v-for="item in items" :key="item.label">
        <div v-if="item.separatorBefore" role="separator" class="mx-2.5 my-1 h-px bg-gray-200 dark:bg-gray-700"></div>
        <button
          type="button"
          role="menuitem"
          class="flex h-10 items-center gap-3 rounded-lg px-2.5 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/5"
          @click="select(item)"
        >
          <span class="flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-bold" :class="TONE_CLASS[item.tone ?? 'neutral']" aria-hidden="true">
            {{ TONE_GLYPH[item.tone ?? 'neutral'] }}
          </span>
          {{ item.label }}
        </button>
      </template>
    </div>

    <!-- Celular: folha inferior (o ActionSheet já é sm:hidden) -->
    <ActionSheet :show="open && hasMenu" :title="sheetTitle ?? label" @close="open = false">
      <template v-for="item in items" :key="item.label">
        <div v-if="item.separatorBefore" role="separator" class="mx-3 my-1.5 h-px bg-gray-200 dark:bg-white/10"></div>
        <button
          type="button"
          class="flex h-14 items-center gap-4 rounded-xl px-3 text-left text-base text-gray-800 hover:bg-gray-100 dark:text-white/90 dark:hover:bg-white/5"
          @click="select(item)"
        >
          <span class="flex size-9 shrink-0 items-center justify-center rounded-full text-lg font-bold" :class="TONE_CLASS[item.tone ?? 'neutral']" aria-hidden="true">
            {{ TONE_GLYPH[item.tone ?? 'neutral'] }}
          </span>
          {{ item.label }}
        </button>
      </template>
    </ActionSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import ActionSheet from '@/components/common/ActionSheet.vue'
import { useWorkspaceRole } from '@/composables/useWorkspaceRole'
import { isFinanceRoute } from '@/navigation/sections'

export type PageAddTone = 'income' | 'expense' | 'transfer' | 'neutral'

export interface PageAddItem {
  label: string
  tone?: PageAddTone
  /** Linha separadora antes do item (ex.: entre lançamentos de conta e de cartão). */
  separatorBefore?: boolean
  action: () => void
}

const props = defineProps<{
  label: string
  items?: PageAddItem[]
  sheetTitle?: string
}>()

// Visualizador não cria nada nas telas de finanças (docs/13).
const route = useRoute()
const { isViewer } = useWorkspaceRole()
const visible = computed(() => !(isViewer.value && isFinanceRoute(route.path)))

const emit = defineEmits<{
  click: []
}>()

const TONE_CLASS: Record<PageAddTone, string> = {
  income: 'bg-green-500/15 text-green-600 dark:text-green-400',
  expense: 'bg-red-500/15 text-red-600 dark:text-red-400',
  transfer: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  neutral: 'bg-gray-500/15 text-gray-600 dark:text-gray-300',
}

const TONE_GLYPH: Record<PageAddTone, string> = {
  income: '+',
  expense: '−',
  transfer: '⇄',
  neutral: '+',
}

const open = ref(false)
const rootRef = ref<HTMLElement | null>(null)
const hasMenu = computed(() => (props.items?.length ?? 0) > 0)

const handleClick = () => {
  if (hasMenu.value) {
    open.value = !open.value
    return
  }
  emit('click')
}

const select = (item: PageAddItem) => {
  open.value = false
  item.action()
}

// O ActionSheet é teleportado pro body, então um clique nele também conta
// como "fora" — tudo bem: select() já rodou antes (o listener do document
// dispara depois do handler do item).
const handleClickOutside = (event: MouseEvent) => {
  if (!open.value || !rootRef.value) return
  if (!rootRef.value.contains(event.target as Node)) open.value = false
}

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') open.value = false
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  document.removeEventListener('keydown', handleKeydown)
})
</script>
