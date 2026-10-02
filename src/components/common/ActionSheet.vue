<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-200"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150"
      leave-to-class="opacity-0"
    >
      <div
        v-if="show"
        class="fixed inset-0 z-[99999] bg-black/60 sm:hidden"
        @click="$emit('close')"
      ></div>
    </Transition>
    <Transition
      enter-active-class="transition-transform duration-200 ease-out"
      enter-from-class="translate-y-full"
      leave-active-class="transition-transform duration-150 ease-in"
      leave-to-class="translate-y-full"
    >
      <div
        v-if="show"
        class="fixed inset-x-0 bottom-0 z-[100000] rounded-t-2xl border-t border-gray-200 bg-white pb-[calc(env(safe-area-inset-bottom,0px)+8px)] shadow-theme-lg dark:border-gray-800 dark:bg-gray-900 sm:hidden"
        @click.stop
      >
        <div class="mx-auto mt-2.5 h-1 w-10 rounded-full bg-gray-200 dark:bg-gray-700"></div>
        <div v-if="title" class="px-5 pt-3 pb-1 text-sm font-semibold text-gray-800 dark:text-white/90">
          {{ title }}
        </div>
        <div class="flex flex-col gap-1 p-2">
          <slot></slot>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useOverlayHistory } from '@/composables/useOverlayHistory'

const props = defineProps<{
  show: boolean
  title?: string
}>()

const emit = defineEmits<{
  close: []
}>()

// Só aparece no celular (sm:hidden) — no desktop não vira entrada de histórico.
const mobileOpen = computed(() => props.show && window.matchMedia('(max-width: 639px)').matches)
useOverlayHistory(mobileOpen, () => emit('close'))
</script>
