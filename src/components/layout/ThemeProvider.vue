<template>
  <slot></slot>
</template>

<script setup lang="ts">
import { ref, provide, onMounted, computed } from 'vue'

type Theme = 'dark'

const theme = ref<Theme>('dark')
const isInitialized = ref(false)

const isDarkMode = computed(() => true) // Sempre dark

const toggleTheme = () => {
  // Não faz nada - tema fixo em dark
}

onMounted(() => {
  // Força dark mode sempre
  document.documentElement.classList.add('dark')
  isInitialized.value = true
})

provide('theme', {
  isDarkMode,
  toggleTheme,
})
</script>

<script lang="ts">
import { inject } from 'vue'

export function useTheme() {
  const theme = inject('theme')
  if (!theme) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return theme
}
</script>
