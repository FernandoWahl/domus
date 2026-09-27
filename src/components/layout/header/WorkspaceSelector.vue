<template>
  <button
    class="flex h-11 min-w-0 items-center gap-2.5 rounded-lg text-gray-800 transition-colors hover:bg-gray-100 dark:text-white/90 dark:hover:bg-white/5"
    :class="compact ? 'w-11 justify-center' : 'w-full px-2'"
    :title="compact ? workspaceName : undefined"
    :aria-label="`Trocar espaço (atual: ${workspaceName})`"
    @click="openWorkspaceModal"
  >
    <!-- Ícone do Domus faz as vezes de logo no desktop (a sidebar não tem outro). -->
    <img src="/images/logo/logo-icon.svg" alt="" width="28" height="28" class="size-7 shrink-0" />
    <template v-if="!compact">
      <span class="min-w-0 flex-1 truncate text-left text-theme-sm font-semibold">{{ workspaceName }}</span>
      <ChevronDownIcon class="size-4 shrink-0 text-gray-500 dark:text-gray-400" />
    </template>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ChevronDownIcon } from '@/icons'
import { useWorkspaceStore } from '@/stores/workspace'
import { storeToRefs } from 'pinia'

defineProps<{ compact?: boolean }>()

const workspaceStore = useWorkspaceStore()
const { currentWorkspace } = storeToRefs(workspaceStore)

const workspaceName = computed(() => {
  return currentWorkspace.value?.name || 'Selecionar Espaço'
})

const openWorkspaceModal = () => {
  workspaceStore.openModal()
}
</script>
