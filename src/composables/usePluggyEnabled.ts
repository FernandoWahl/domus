import { computed, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { useWorkspaceStore } from '@/stores/workspace';

// O Open Finance (Pluggy) está liberado neste espaço? Só é verdadeiro depois da
// resposta do banco (enquanto carrega ou se falhar, conta como desligado, para
// não piscar a tela e não liberar por engano). O back confere sozinho: isto só
// esconde o que não pode ser usado.
export function usePluggyEnabled() {
  const store = useWorkspaceStore();
  const { pluggyEnabled } = storeToRefs(store);
  onMounted(() => { void store.ensurePluggyEnabled(); });
  return { pluggyEnabled: computed(() => pluggyEnabled.value === true) };
}
