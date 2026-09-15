<template>
  <div
    v-if="isMobileOpen"
    class="fixed inset-x-0 bottom-0 top-[var(--app-header-offset)] bg-gray-900/50 z-99998 lg:hidden"
    @click="toggleMobileSidebar"
  ></div>
</template>

<script setup lang="ts">
import { useSidebar } from '@/composables/useSidebar'
const { toggleMobileSidebar, isMobileOpen } = useSidebar()
</script>
