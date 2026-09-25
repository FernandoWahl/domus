<template>
  <BaseModal :show="show" size="md" title="Conectar meu 9Router" :footer-close="false" @close="$emit('close')">
    <form class="space-y-4" @submit.prevent="save">
      <div class="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 text-sm leading-relaxed text-blue-700 dark:text-blue-200">
        <strong>Precisa estar publicado na internet.</strong> O Domus chama o 9Router a partir da nuvem —
        <code>localhost</code> não funciona. Publique em um VPS, Docker, Cloudflare Workers ou um túnel (ex.: cloudflared) e
        ative <code>REQUIRE_API_KEY=true</code>.
        <a href="https://github.com/decolua/9router#-deploy-anywhere" target="_blank" rel="noopener noreferrer" class="font-medium underline">Como publicar</a>
      </div>

      <div>
        <label for="router-url" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Endereço (termina em /v1)</label>
        <input
          id="router-url"
          v-model="baseUrl"
          type="url"
          required
          placeholder="https://ia.seudominio.com/v1"
          class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
      </div>
      <div>
        <label for="router-key" class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Chave de API (copie do painel do 9Router)</label>
        <input
          id="router-key"
          v-model="apiKey"
          type="password"
          :required="!hasSavedKey"
          :placeholder="hasSavedKey ? 'Deixe em branco para manter a chave salva' : 'sk_…'"
          autocomplete="off"
          class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
        <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">Guardada criptografada no cofre do Supabase, como a chave do OpenRouter.</p>
      </div>

      <Button type="button" variant="outline" size="sm" :disabled="testing || !baseUrl" :on-click="test">
        {{ testing ? 'Testando…' : 'Testar conexão' }}
      </Button>

      <div
        v-if="result"
        class="rounded-xl border p-3 text-sm leading-relaxed"
        :class="result.ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200' : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-200'"
      >
        <template v-if="result.ok">
          ✓ Conectado em {{ result.latencyMs }} ms · <strong>{{ result.modelCount }} modelos</strong> e
          <strong>{{ result.comboCount }} combos</strong>. Economizadores de tokens do 9Router ficam desligados nas chamadas do Domus.
        </template>
        <template v-else>✗ {{ result.message }}</template>
      </div>
      <div
        v-for="warning in result?.warnings || []"
        :key="warning"
        class="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-200"
      >
        ! {{ warning }}
      </div>
    </form>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" :disabled="saving || !result?.ok" :on-click="save">
          {{ saving ? 'Salvando…' : 'Salvar e escolher modelos' }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Conexão com o 9Router do usuário (github.com/decolua/9router). Testa via
// edge function ai-provider-settings — é ela (na nuvem) que precisa alcançar o
// endereço, e é lá que ficam as validações de segurança da URL.
import { ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useNotification } from '@/composables/useNotification';

interface TestResult {
  ok: boolean;
  message?: string;
  latencyMs?: number;
  modelCount?: number;
  comboCount?: number;
  warnings?: string[];
}

const props = defineProps<{
  show: boolean;
  workspaceId: string | null;
  initialBaseUrl?: string | null;
  hasSavedKey?: boolean;
  // Mantém provedor/modelos/plano B atuais ao salvar a conexão.
  currentSettings: { provider: string; taskModels: Record<string, string | null>; fallbackToOpenRouter: boolean };
}>();
const emit = defineEmits<{ close: []; saved: [] }>();

const { success, error: notifyError } = useNotification();

const baseUrl = ref('');
const apiKey = ref('');
const testing = ref(false);
const saving = ref(false);
const result = ref<TestResult | null>(null);

watch(() => props.show, (isShown) => {
  if (!isShown) return;
  baseUrl.value = props.initialBaseUrl || '';
  apiKey.value = '';
  result.value = null;
});
watch([baseUrl, apiKey], () => { result.value = null; });

const test = async () => {
  testing.value = true;
  try {
    result.value = await callEdgeFunction<TestResult>('ai-provider-settings', {
      action: 'test-connection',
      workspaceId: props.workspaceId,
      baseUrl: baseUrl.value,
      apiKey: apiKey.value || undefined,
    });
  } catch (err) {
    result.value = { ok: false, message: err instanceof Error ? err.message : 'Falha ao testar a conexão.' };
  } finally {
    testing.value = false;
  }
};

const save = async () => {
  if (!result.value?.ok) return;
  saving.value = true;
  try {
    await callEdgeFunction('ai-provider-settings', {
      action: 'save',
      workspaceId: props.workspaceId,
      baseUrl: baseUrl.value,
      apiKey: apiKey.value || undefined,
      provider: '9router',
      taskModels: props.currentSettings.taskModels,
      fallbackToOpenRouter: props.currentSettings.fallbackToOpenRouter,
    });
    success('Conectado', '9Router salvo. Agora escolha o modelo de cada tarefa.');
    emit('saved');
  } catch (err) {
    notifyError('Erro ao salvar', err instanceof Error ? err.message : 'Não foi possível salvar a conexão.');
  } finally {
    saving.value = false;
  }
};
</script>
