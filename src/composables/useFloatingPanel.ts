import { onBeforeUnmount, ref, watch, type Ref } from 'vue';

// Painel flutuante que escapa de qualquer overflow-hidden/overflow-y-auto
// ancestral (ex.: o corpo com scroll de um BaseModal) — em vez de
// `position: absolute` preso ao container pai (que corta o painel quando o
// ancestral tem scroll e é curto), teleporta pro <body> e se posiciona com
// `position: fixed`, calculado a partir do retângulo do gatilho. Usado por
// CategoryPicker/AccountPicker (o combo de categoria/conta dentro de
// TransactionModal e afins cortava/sumia atrás do scroll do modal).
export function useFloatingPanel(
  triggerRef: Ref<HTMLElement | null>,
  panelRef: Ref<HTMLElement | null>,
  isOpen: Ref<boolean>,
  options: { gap?: number; matchWidth?: boolean; align?: 'left' | 'right' } = {},
) {
  const gap = options.gap ?? 4;
  const matchWidth = options.matchWidth ?? true;
  const align = options.align ?? 'left';
  const style = ref<Record<string, string>>({});

  const reposition = () => {
    const trigger = triggerRef.value;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const panelHeight = panelRef.value?.offsetHeight ?? 240;
    // Sem espaço embaixo (modal curto, combo perto do fim): abre pra cima.
    const openUp = rect.bottom + gap + panelHeight > window.innerHeight && rect.top - gap - panelHeight > 0;
    style.value = {
      position: 'fixed',
      ...(align === 'right' ? { right: `${window.innerWidth - rect.right}px` } : { left: `${rect.left}px` }),
      width: matchWidth ? `${rect.width}px` : 'auto',
      ...(openUp ? { bottom: `${window.innerHeight - rect.top + gap}px` } : { top: `${rect.bottom + gap}px` }),
    };
  };

  // Complementa (não substitui) o fechamento por blur/click-fora que cada
  // combo já tem: um clique dentro do painel teleportado não conta como
  // "fora" mesmo ele não estando mais dentro do `trigger` original no DOM.
  const onOutside = (event: MouseEvent) => {
    const target = event.target as Node;
    if (triggerRef.value?.contains(target) || panelRef.value?.contains(target)) return;
    isOpen.value = false;
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') isOpen.value = false;
  };
  const onScrollOrResize = () => reposition();

  watch(isOpen, (open) => {
    if (open) {
      reposition();
      // Depois do painel montar, já dá pra medir a altura real (offsetHeight
      // acima usa o valor de antes, senão nunca decide abrir pra cima).
      requestAnimationFrame(reposition);
      document.addEventListener('mousedown', onOutside, true);
      document.addEventListener('keydown', onKey);
      window.addEventListener('scroll', onScrollOrResize, true);
      window.addEventListener('resize', onScrollOrResize);
    } else {
      document.removeEventListener('mousedown', onOutside, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    }
  });

  onBeforeUnmount(() => {
    document.removeEventListener('mousedown', onOutside, true);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('scroll', onScrollOrResize, true);
    window.removeEventListener('resize', onScrollOrResize);
  });

  return { style };
}
