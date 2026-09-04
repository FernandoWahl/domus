<template>
  <div class="relative" ref="dropdownRef">
    <button
      class="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 transition-colors bg-white border border-gray-200 rounded-lg hover:bg-gray-50 hover:text-gray-900 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
      @click="openWorkspaceModal"
    >
      <svg
        class="fill-current w-4 h-4"
        viewBox="0 0 20 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          fill-rule="evenodd"
          clip-rule="evenodd"
          d="M3 4C3 3.44772 3.44772 3 4 3H16C16.5523 3 17 3.44772 17 4V6C17 6.55228 16.5523 7 16 7H4C3.44772 7 3 6.55228 3 6V4ZM3 10C3 9.44772 3.44772 9 4 9H16C16.5523 9 17 9.44772 17 10V12C17 12.5523 16.5523 13 16 13H4C3.44772 13 3 12.5523 3 12V10ZM4 15C3.44772 15 3 15.4477 3 16V18C3 18.5523 3.44772 19 4 19H16C16.5523 19 17 18.5523 17 18V16C17 15.4477 16.5523 15 16 15H4Z"
          fill=""
        />
      </svg>
      <span class="hidden sm:inline">{{ workspaceName }}</span>
      <svg
        class="fill-current w-4 h-4"
        viewBox="0 0 20 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          fill-rule="evenodd"
          clip-rule="evenodd"
          d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
          fill=""
        />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useWorkspaceStore } from '@/stores/workspace'
import { storeToRefs } from 'pinia'

const workspaceStore = useWorkspaceStore()
const { currentWorkspace } = storeToRefs(workspaceStore)

// Nome do workspace atual ou fallback
const workspaceName = computed(() => {
  return currentWorkspace.value?.name || 'Selecionar Espaço'
})

const openWorkspaceModal = () => {
  workspaceStore.openModal()
}
</script>
