import { nextTick, onUnmounted, watch, type Ref } from 'vue';

// Faz um overlay (modal, sheet, scanner) se comportar como uma "tela": ao abrir
// empilha uma entrada no histórico do navegador, então o botão/gesto de voltar
// (navegador, PWA ou Android via WebView) fecha o overlay do topo em vez de
// sair da página. Fechar pela UI desfaz a entrada que o overlay criou.
//
// Também avisa o shell nativo (Flutter, canal `DomusNative`) quando há
// overlay aberto, pra ele esconder header/bottom nav e deixar o overlay ocupar
// a tela toda.

type Entry = { id: number; close: () => void };

const stack: Entry[] = [];
let nextId = 1;
// Quantos popstate ainda são consequência de um history.back() nosso (fechar
// pela UI) e não de um "voltar" do usuário.
let ignorePops = 0;
let listening = false;
let lastNotified = false;

const STATE_KEY = '__domusOverlay';

function notifyNative() {
  const open = stack.length > 0;
  // Estado real exposto pra o shell nativo conferir quando o WebView dispara
  // onPageFinished (no Android isso também acontece em history.pushState, e
  // zerar o aviso às cegas escondia o modal da lógica do shell).
  (window as unknown as { __domusOverlayOpen?: boolean }).__domusOverlayOpen = open;
  if (open === lastNotified) return;
  lastNotified = open;
  try {
    const bridge = (window as unknown as { DomusNative?: { postMessage: (m: string) => void } }).DomusNative;
    bridge?.postMessage(JSON.stringify({ action: 'overlay', open }));
  } catch {
    // fora do app nativo não existe canal — ignora
  }
}

function onPopState() {
  if (ignorePops > 0) {
    ignorePops--;
    return;
  }
  const top = stack.pop();
  if (!top) return;
  top.close();
  notifyNative();
}

function ensureListener() {
  if (listening) return;
  window.addEventListener('popstate', onPopState);
  listening = true;
}

export function useOverlayHistory(isOpen: Ref<boolean>, close: () => void) {
  let entry: Entry | null = null;

  const attach = () => {
    if (entry) return;
    ensureListener();
    const mine: Entry = {
      id: nextId++,
      close: () => {
        entry = null;
        close();
        // Dono pode recusar o fechamento (ex: confirmação de descarte) — se
        // continuar aberto, recria a entrada pra "voltar" seguir funcionando.
        nextTick(() => {
          if (isOpen.value && !entry) attach();
        });
      },
    };
    entry = mine;
    // Empilha e atualiza o estado ANTES do pushState: o onPageFinished que o
    // Android dispara por causa dele já encontra __domusOverlayOpen = true.
    stack.push(mine);
    notifyNative();
    try {
      // Preserva o state do vue-router (position/back/current) pra ele não
      // estranhar a entrada extra.
      history.pushState({ ...(history.state ?? {}), [STATE_KEY]: mine.id }, '');
    } catch {
      // history indisponível — overlay segue funcionando, só sem "voltar"
    }
  };

  const detach = () => {
    if (!entry) return;
    const mine = entry;
    entry = null;
    const idx = stack.indexOf(mine);
    if (idx === -1) return;
    const wasTop = idx === stack.length - 1;
    stack.splice(idx, 1);
    // Só desfaz a entrada se ela ainda é a atual — se o overlay fechou por
    // causa de uma navegação (router.push), voltar desfaria a navegação.
    if (wasTop && history.state?.[STATE_KEY] === mine.id) {
      ignorePops++;
      history.back();
    }
    notifyNative();
  };

  watch(isOpen, (open) => (open ? attach() : detach()), { immediate: true });
  onUnmounted(detach);
}
