// "+" do menu lateral (e ações da busca rápida): a tela é aberta com
// ?novo=<valor> e chama o próprio formulário de criação. Roda depois de montar
// (as funções da tela já existem) e quando o parâmetro muda com a tela aberta;
// em seguida tira o parâmetro da URL para um F5 não abrir de novo.
import { nextTick, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

export function useQuickCreate(handler: (value: string) => void) {
  const route = useRoute();
  const router = useRouter();

  const run = async () => {
    const raw = route.query.novo;
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value) return;
    const query = { ...route.query };
    delete query.novo;
    await router.replace({ path: route.path, query });
    await nextTick();
    try {
      handler(String(value));
    } catch (err) {
      console.error('Não foi possível abrir o formulário de criação:', err);
    }
  };

  onMounted(run);
  watch(() => route.query.novo, (value, previous) => {
    if (value && value !== previous) void run();
  });
}
