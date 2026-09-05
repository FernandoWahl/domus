<template>
  <div class="relative" ref="dropdownRef">
    <button
      class="flex h-11 items-center gap-2 rounded-lg border border-gray-200 bg-transparent px-3 text-sm text-gray-700 transition-colors hover:bg-gray-50 hover:text-gray-900 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-300 dark:hover:bg-white/[0.05] dark:hover:text-white"
      @click="openWorkspaceModal"
    >
      <HomeIcon class="size-4 shrink-0 text-gray-500 dark:text-gray-400" />
      <span class="hidden sm:inline">{{ workspaceName }}</span>
      <ChevronDownIcon class="size-4 shrink-0 text-gray-500 dark:text-gray-400" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { HomeIcon, ChevronDownIcon } from '@/icons'
import { useWorkspaceStore } from '@/stores/workspace'
import { storeToRefs } from 'pinia'

const workspaceStore = useWorkspaceStore()
const { currentWorkspace } = storeToRefs(workspaceStore)

const workspaceName = computed(() => {
  return currentWorkspace.value?.name || 'Selecionar Espaço'
})

const openWorkspaceModal = () => {
  workspaceStore.openModal()
}
</script>
