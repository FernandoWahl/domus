import { computed, onMounted, onUnmounted, ref } from 'vue'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null)
const isInstalled = ref(false)
let listenersBound = false

const handleBeforeInstallPrompt = (event: Event) => {
  event.preventDefault()
  deferredPrompt.value = event as BeforeInstallPromptEvent
}

const handleAppInstalled = () => {
  deferredPrompt.value = null
  isInstalled.value = true
}

// Estado compartilhado (module-level) — o evento beforeinstallprompt só
// dispara uma vez por carregamento de página, então qualquer componente
// que pergunte depois precisa do mesmo valor já capturado.
export function useInstallPrompt() {
  onMounted(() => {
    if (!listenersBound) {
      window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.addEventListener('appinstalled', handleAppInstalled)
      listenersBound = true
    }
    if (window.matchMedia?.('(display-mode: standalone)').matches) {
      isInstalled.value = true
    }
  })

  onUnmounted(() => {
    // Mantido global de propósito — não remove os listeners no unmount de
    // um componente específico, já que o evento é único por sessão.
  })

  const promptInstall = async () => {
    if (!deferredPrompt.value) return false
    await deferredPrompt.value.prompt()
    const { outcome } = await deferredPrompt.value.userChoice
    deferredPrompt.value = null
    return outcome === 'accepted'
  }

  const canInstall = computed(() => !!deferredPrompt.value && !isInstalled.value)

  return { canInstall, isInstalled, promptInstall }
}
