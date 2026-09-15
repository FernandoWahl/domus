import { watch, onUnmounted, type Ref } from 'vue';

// Contador de módulo — compartilhado por TODO modal que use este composable
// (BaseModal, TransactionDetailsModal, etc), não só entre instâncias do mesmo
// componente. Sem isso, fechar um modal destravaria o scroll do body mesmo
// com outro ainda aberto por baixo dele.
let lockCount = 0;

const lock = () => {
  if (lockCount === 0) document.body.style.overflow = 'hidden';
  lockCount++;
};

const unlock = () => {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) document.body.style.overflow = '';
};

// Trava o scroll da página por trás enquanto `isOpen` for true — sem isso,
// arrastar dentro de um modal fullscreen no mobile também rola a tela de
// baixo junto.
export function useScrollLock(isOpen: Ref<boolean>) {
  watch(isOpen, (open) => (open ? lock() : unlock()), { immediate: true });
  onUnmounted(() => {
    if (isOpen.value) unlock();
  });
}
