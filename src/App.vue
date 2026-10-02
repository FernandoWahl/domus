<template>
  <ThemeProvider>
    <SidebarProvider>
      <OfflineBanner />
      <RouterView />
      <UpdatePrompt />
      <AppLockHost />
    </SidebarProvider>
  </ThemeProvider>
</template>

<script setup lang="ts">
import ThemeProvider from './components/layout/ThemeProvider.vue'
import SidebarProvider from './components/layout/SidebarProvider.vue'
import UpdatePrompt from './components/common/UpdatePrompt.vue'
import OfflineBanner from './components/common/OfflineBanner.vue'
import AppLockHost from './components/security/AppLockHost.vue'
import { onMounted, onUnmounted } from 'vue'

const logWindowSize = () => {
  console.log('Window Size:', {
    width: window.innerWidth,
    height: window.innerHeight,
    ratio: (window.innerWidth / window.innerHeight).toFixed(2)
  })
}

onMounted(() => {
  logWindowSize()
  window.addEventListener('resize', logWindowSize)
})

onUnmounted(() => {
  window.removeEventListener('resize', logWindowSize)
})
</script>
