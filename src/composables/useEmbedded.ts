import { ref } from 'vue';

// "Modo embed" — quando o app roda dentro de um WebView de um app nativo
// (ex: o shell Flutter do repositório domus-app), o header/sidebar web ficam redundantes
// porque o nativo já tem seu próprio app bar + menu. O nativo carrega
// qualquer URL com `?embed=1` uma vez; a partir daí guardamos em
// localStorage pra sobreviver a navegações internas do Vue Router, que não
// recarregam a página (e portanto perderiam a query string).
const STORAGE_KEY = 'domus_embedded';

const isEmbedded = ref(isEmbeddedNow());

// Função pura (sem depender de contexto de componente Vue) — exportada
// separadamente pra `src/lib/supabase.ts` poder checar o mesmo estado no
// module-scope, antes de qualquer componente existir (decide se o client
// Supabase liga ou não o autoRefreshToken próprio: dentro do WebView do app
// Flutter, o client nativo é o único dono do refresh — ver o README.md do domus-app).
export function isEmbeddedNow(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('embed') === '1') {
      localStorage.setItem(STORAGE_KEY, '1');
      return true;
    }
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function useEmbedded() {
  return { isEmbedded };
}
