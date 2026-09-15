import { onMounted, onUnmounted, ref } from 'vue'

const isOnline = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
let listeners = 0

const setOnline = () => { isOnline.value = true }
const setOffline = () => { isOnline.value = false }

// Compartilhado entre todos os componentes que chamam useOnlineStatus() —
// um único par de listeners window, independente de quantas vezes o
// composable é usado na árvore.
export function useOnlineStatus() {
  onMounted(() => {
    if (listeners === 0) {
      window.addEventListener('online', setOnline)
      window.addEventListener('offline', setOffline)
    }
    listeners++
  })

  onUnmounted(() => {
    listeners--
    if (listeners === 0) {
      window.removeEventListener('online', setOnline)
      window.removeEventListener('offline', setOffline)
    }
  })

  return { isOnline }
}
