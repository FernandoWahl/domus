// Busca rápida (⌘K): estado compartilhado entre o botão do menu lateral e a
// janela (CommandPalette.vue, montada no AdminLayout).
import { ref } from 'vue';

const isOpen = ref(false);

export function useCommandPalette() {
  return {
    isOpen,
    open: () => { isOpen.value = true; },
    close: () => { isOpen.value = false; },
    toggle: () => { isOpen.value = !isOpen.value; },
  };
}
