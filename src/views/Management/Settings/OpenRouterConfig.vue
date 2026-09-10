<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <div class="space-y-6">
      <PageCard title="Sua chave de IA">
        <LoadingSpinner v-if="loadingStatus" size="md" />

        <div v-else-if="configured && !editing" class="flex items-center justify-between">
          <div>
            <p class="text-sm font-medium text-gray-800 dark:text-white/90">
              <span class="mr-2 inline-block h-2 w-2 rounded-full bg-success-500 align-middle"></span>
              Configurado
            </p>
            <p v-if="updatedAt" class="mt-1 text-sm text-gray-500 dark:text-gray-400">Desde {{ formatDate(updatedAt) }}</p>
          </div>
          <div class="flex gap-3">
            <Button v-if="canManage" variant="outline" size="sm" :on-click="() => (editing = true)">Reconfigurar</Button>
            <Button v-if="canManage" variant="outline" size="sm" :on-click="() => (confirmRemove = true)">Remover</Button>
          </div>
        </div>

        <p v-else-if="configured && !canManage" class="text-sm text-gray-500 dark:text-gray-400">
          Configurada por outro membro do workspace. Só owner/admin pode reconfigurar ou remover.
        </p>

        <form v-else-if="canManage" @submit.prevent="saveKey" class="space-y-4">
          <div>
            <label class="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">Chave da OpenRouter</label>
            <div class="relative">
              <input
                v-model="form.apiKey"
                :type="showKey ? 'text' : 'password'"
                required
                placeholder="sk-or-v1-..."
                class="w-full rounded-lg border border-gray-300 px-3 py-2 pr-10 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              />
              <button
                type="button"
                @click="showKey = !showKey"
                class="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              >
                {{ showKey ? 'Ocultar' : 'Mostrar' }}
              </button>
            </div>
          </div>

          <div class="flex justify-end gap-3 pt-2">
            <Button v-if="configured" type="button" variant="outline" size="sm" icon="cancel" :on-click="() => (editing = false)">Cancelar</Button>
            <Button type="submit" variant="primary" size="sm" icon="save" :disabled="saving">
              {{ saving ? 'Validando e salvando...' : 'Salvar' }}
            </Button>
          </div>
        </form>

        <p v-else class="text-sm text-gray-500 dark:text-gray-400">
          Sem chave configurada. Só owner/admin do workspace pode cadastrar.
        </p>
      </PageCard>

      <PageCard v-if="configured" title="Uso e custos">
        <AiUsagePanel :workspace-id="currentWorkspace?.id" />
      </PageCard>

      <PageCard title="Como obter sua chave">
        <ol class="space-y-4">
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">1</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Crie uma conta na OpenRouter.</strong> Acesse
              <a href="https://openrouter.ai" target="_blank" rel="noopener noreferrer" class="font-medium text-brand-500 hover:underline">openrouter.ai</a>
              e cadastre e-mail e senha (ou entre com Google/GitHub).
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">2</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Adicione créditos (opcional, mas recomendado).</strong> Em
              <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noopener noreferrer" class="font-medium text-brand-500 hover:underline">Settings → Credits</a>,
              um valor pequeno já libera limites diários bem maiores nos modelos gratuitos.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">3</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Crie uma chave de API.</strong> Em
              <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer" class="font-medium text-brand-500 hover:underline">openrouter.ai/keys</a>,
              clique em "Create Key" e dê um nome (ex: "Domus").
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">4</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Copie a chave e cole no formulário acima.</strong> Ela só é mostrada uma vez pela OpenRouter —
              se perder, é só criar outra e reconfigurar aqui.
            </p>
          </li>
        </ol>
      </PageCard>

      <PageCard title="Por que preciso da minha própria chave?">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Cato, categorização automática no import e insights do dashboard rodam via
          <strong>OpenRouter</strong> — um gateway que dá acesso a vários modelos de IA. Cada workspace usa a própria
          chave: assim você controla o gasto e escolhe se quer ligar essas funcionalidades. Sem chave configurada,
          elas ficam desativadas — o resto do Domus continua funcionando normalmente.
        </p>
      </PageCard>
    </div>

    <ConfirmModal
      :show="confirmRemove"
      title="Remover chave de IA"
      message="Cato, categorização automática e insights do dashboard ficam desativados até cadastrar uma chave nova."
      confirm-label="Remover"
      confirming-label="Removendo..."
      :loading="removing"
      @cancel="confirmRemove = false"
      @confirm="removeKey"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import AiUsagePanel from '@/components/settings/AiUsagePanel.vue';
import { supabase } from '@/lib/supabase';
import { useNotification } from '@/composables/useNotification';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';

const currentPageTitle = ref('Chave de IA');
const { success, error: notifyError } = useNotification();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);

const loadingStatus = ref(true);
const configured = ref(false);
const editing = ref(false);
const updatedAt = ref<string | null>(null);
const showKey = ref(false);
const saving = ref(false);
const removing = ref(false);
const confirmRemove = ref(false);
const canManage = ref(false);

const form = ref({ apiKey: '' });

const formatDate = (value: string) => new Date(value).toLocaleDateString('pt-BR');

const callOpenRouterCredentials = (body: Record<string, unknown>) =>
  callEdgeFunction('openrouter-credentials', { ...body, workspaceId: currentWorkspace.value?.id });

const fetchStatus = async () => {
  if (!currentWorkspace.value) return;
  loadingStatus.value = true;
  try {
    const result = await callOpenRouterCredentials({ action: 'status' });
    configured.value = result.configured;
    updatedAt.value = result.updated_at;
    editing.value = !result.configured;
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar o status da chave.');
  } finally {
    loadingStatus.value = false;
  }
};

const fetchRole = async () => {
  if (!currentWorkspace.value) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { data } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('user_id', user.id)
    .maybeSingle();
  canManage.value = data?.role === 'owner' || data?.role === 'admin';
};

const saveKey = async () => {
  saving.value = true;
  try {
    await callOpenRouterCredentials({ action: 'save', apiKey: form.value.apiKey });
    success('Salvo!', 'Chave de IA validada e salva com sucesso.');
    form.value = { apiKey: '' };
    await fetchStatus();
    await workspaceStore.refreshOpenRouterKeyStatus();
  } catch (err: unknown) {
    notifyError('Erro ao salvar', err instanceof Error ? err.message : 'Não foi possível salvar a chave.');
  } finally {
    saving.value = false;
  }
};

const removeKey = async () => {
  removing.value = true;
  try {
    await callOpenRouterCredentials({ action: 'delete' });
    success('Removida', 'Chave de IA removida.');
    confirmRemove.value = false;
    await fetchStatus();
    await workspaceStore.refreshOpenRouterKeyStatus();
  } catch (err: unknown) {
    notifyError('Erro ao remover', err instanceof Error ? err.message : 'Não foi possível remover a chave.');
  } finally {
    removing.value = false;
  }
};

onMounted(() => {
  fetchStatus();
  fetchRole();
});
</script>
