<template>
  <button
    type="button"
    class="flex h-11 min-w-0 items-center gap-2.5 rounded-[10px] text-gray-900 transition-colors hover:bg-gray-100 dark:text-gray-50 dark:hover:bg-white/5"
    :class="compact ? 'w-11 justify-center' : 'flex-1 px-2 text-left'"
    :title="compact ? `${workspaceName} · trocar espaço` : undefined"
    :aria-label="`Trocar espaço (atual: ${workspaceName})`"
    @click="openWorkspaceModal"
  >
    <span class="flex size-[30px] shrink-0 items-center justify-center rounded-lg bg-brand-500 text-[13px] font-bold text-gray-950">{{ initial }}</span>
    <template v-if="!compact">
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-sm font-semibold">{{ workspaceName }}</span>
        <span class="text-[11px] text-gray-500 dark:text-gray-400">Trocar espaço</span>
      </span>
      <svg class="shrink-0 text-gray-400" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 9l4-4 4 4M8 15l4 4 4-4" /></svg>
    </template>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useWorkspaceStore } from '@/stores/workspace'
import { storeToRefs } from 'pinia'

defineProps<{ compact?: boolean }>()

const workspaceStore = useWorkspaceStore()
const { currentWorkspace } = storeToRefs(workspaceStore)

const workspaceName = computed(() => currentWorkspace.value?.name || 'Selecionar Espaço')
const initial = computed(() => (currentWorkspace.value?.name?.trim()?.[0] || 'D').toUpperCase())

const openWorkspaceModal = () => {
  workspaceStore.openModal()
}
</script>
