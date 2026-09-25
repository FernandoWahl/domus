<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <div class="space-y-6">
      <PageCard title="Suas credenciais">
        <LoadingSpinner v-if="loadingStatus" size="md" />

        <div v-else-if="configured && !editing" class="flex items-center justify-between">
          <div>
            <p class="text-sm font-medium text-gray-800 dark:text-white/90">
              <span class="mr-2 inline-block h-2 w-2 rounded-full bg-success-500 align-middle"></span>
              Configurado
            </p>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Client ID: {{ clientId }}</p>
          </div>
          <div class="flex gap-3">
            <Button variant="outline" size="sm" :on-click="() => (editing = true)" icon="edit">Reconfigurar</Button>
            <Button variant="outline" size="sm" :on-click="() => (confirmRemove = true)" icon="delete">Remover</Button>
          </div>
        </div>

        <form v-else @submit.prevent="saveCredentials" class="space-y-4">
          <div>
            <label class="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">Client ID</label>
            <input
              v-model="form.clientId"
              type="text"
              required
              placeholder="Cole o Client ID da sua aplicação Pluggy"
              class="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
          </div>

          <div>
            <label class="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">Client Secret</label>
            <div class="relative">
              <input
                v-model="form.clientSecret"
                :type="showSecret ? 'text' : 'password'"
                required
                placeholder="Cole o Client Secret da sua aplicação Pluggy"
                class="w-full rounded-lg border border-gray-300 px-3 py-2 pr-10 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              />
              <button
                type="button"
                @click="showSecret = !showSecret"
                class="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              >
                {{ showSecret ? 'Ocultar' : 'Mostrar' }}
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
      </PageCard>

      <PageCard v-if="configured" title="Bancos conectados">
        <LoadingSpinner v-if="loadingItems" size="md" />

        <div v-else>
          <p v-if="items.length === 0" class="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Nenhum banco conectado ainda. Conecte um banco pra trazer contas, cartões de crédito e transações
            automaticamente (só leitura — nada é alterado no seu banco).
          </p>

          <div
            v-for="item in items"
            :key="item.id"
            class="flex items-center justify-between py-3 border-b border-gray-100 dark:border-gray-800 last:border-0"
          >
            <div class="flex items-center gap-3 min-w-0">
              <img
                v-if="item.connector_image_url"
                :src="item.connector_image_url"
                alt=""
                class="w-8 h-8 rounded object-contain shrink-0"
              />
              <div class="min-w-0">
                <p class="text-sm font-medium text-gray-800 dark:text-white/90 truncate">
                  {{ item.connector_name || 'Conexão bancária' }}
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                  <span class="inline-block h-1.5 w-1.5 rounded-full shrink-0" :class="statusDotClass(item.status)"></span>
                  {{ statusLabel(item.status) }}
                  <span v-if="item.last_synced_at"> · última sincronização: {{ formatDate(item.last_synced_at) }}</span>
                </p>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <Button variant="primary" size="sm" :disabled="syncingItemId === item.id" :on-click="() => syncItem(item.pluggy_item_id, item.id)">
                {{ syncingItemId === item.id ? 'Sincronizando...' : 'Sincronizar agora' }}
              </Button>
              <Button variant="outline" size="sm" :on-click="() => (confirmDisconnectItem = item)" icon="unlink">Desconectar</Button>
            </div>
          </div>

          <Button class="mt-4" variant="primary" size="sm" :disabled="connecting" :on-click="connectBank">
            {{ connecting ? 'Abrindo conexão...' : '+ Conectar banco' }}
          </Button>
        </div>
      </PageCard>

      <PageCard title="Por que preciso da minha própria chave?">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          A Pluggy tem um plano comercial pago, mas oferece um jeito gratuito e sem prazo de expiração pra uso
          pessoal: você conecta suas próprias contas bancárias no <strong>Meu Pluggy</strong> e usa uma aplicação
          própria no <strong>Dashboard</strong> pra ler esses dados. Por isso cada pessoa configura sua própria
          chave aqui — não é possível usar uma chave única do Domus pra conectar contas de CPFs diferentes fora do
          plano pago da Pluggy.
        </p>
      </PageCard>

      <PageCard title="Como gerar suas chaves">
        <ol class="space-y-4">
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">1</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Crie sua conta no Meu Pluggy.</strong> Acesse
              <a href="https://meu.pluggy.ai" target="_blank" rel="noopener noreferrer" class="font-medium text-brand-500 hover:underline">meu.pluggy.ai</a>
              e cadastre e-mail e senha.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">2</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Conecte suas contas bancárias.</strong> Dentro do Meu Pluggy, clique em "Conectar Minha Conta"
              e adicione cada banco que você quer acompanhar. Tem conta em mais de um banco? Repita para cada um.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">3</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Crie sua conta no Dashboard Pluggy.</strong> Acesse
              <a href="https://dashboard.pluggy.ai" target="_blank" rel="noopener noreferrer" class="font-medium text-brand-500 hover:underline">dashboard.pluggy.ai</a>
              e cadastre sua conta.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">4</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Crie uma aplicação no Dashboard.</strong> Uma única aplicação basta. Todas as contas que você
              conectou no Meu Pluggy entram dentro dela.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">5</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Copie o Client ID e o Client Secret.</strong> São as credenciais que este app vai usar para
              acessar os dados de todas as contas conectadas.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">6</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Conecte cada conta dentro dessa mesma aplicação.</strong> No Dashboard, abra a aplicação,
              escolha o conector <strong>Meu Pluggy</strong>, faça login com sua conta do Meu Pluggy e autorize o
              acesso. Tem mais de uma conta bancária? Repita para cada uma, sempre dentro da mesma aplicação.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">7</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Pronto: seus dados estão disponíveis.</strong> Com as credenciais em mãos, cole no formulário
              acima e conecte seus bancos por aqui.
            </p>
          </li>
        </ol>
        <div class="mt-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-400">
          Sempre que conectar um banco novo no Meu Pluggy, repita o passo 6 pra vincular a nova conta à sua
          aplicação — a Pluggy não faz isso automaticamente.
        </div>
      </PageCard>
    </div>

    <!-- Modal de Confirmação de Remoção -->
    <ConfirmModal
      :show="confirmRemove"
      title="Remover credenciais Pluggy"
      message="Você vai precisar configurar o Client ID e Client Secret de novo pra voltar a usar o Open Finance."
      confirm-label="Remover"
      confirming-label="Removendo..."
      :loading="removing"
      @cancel="confirmRemove = false"
      @confirm="removeCredentials"
    />

    <!-- Modal de Confirmação de Desconexão de Banco -->
    <ConfirmModal
      :show="!!confirmDisconnectItem"
      title="Desconectar banco"
      :message="`Isso desconecta &quot;${confirmDisconnectItem?.connector_name || 'esse banco'}&quot; na Pluggy — ele para de sincronizar. As contas/cartões já importados continuam existindo com todo o histórico, só deixam de ser atualizados automaticamente. Pra apagar de vez, exclua a conta/cartão normalmente depois.`"
      confirm-label="Desconectar"
      confirming-label="Desconectando..."
      :loading="disconnecting"
      @cancel="confirmDisconnectItem = null"
      @confirm="disconnectItem"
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
import { supabase } from '@/lib/supabase';
import { useNotification } from '@/composables/useNotification';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';

const currentPageTitle = ref('Open Finance');
const { success, error: notifyError } = useNotification();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const PLUGGY_CONNECT_SCRIPT_URL = 'https://cdn.pluggy.ai/pluggy-connect/v2.8.2/pluggy-connect.js';

const loadingStatus = ref(true);
const configured = ref(false);
const editing = ref(false);
const clientId = ref<string | null>(null);
const showSecret = ref(false);
const saving = ref(false);
const removing = ref(false);
const confirmRemove = ref(false);

const form = ref({
  clientId: '',
  clientSecret: ''
});

const callPluggyCredentials = (body: Record<string, unknown>) => callEdgeFunction('pluggy-credentials', body);

const fetchStatus = async () => {
  loadingStatus.value = true;
  try {
    const result = await callPluggyCredentials({ action: 'status' });
    configured.value = result.configured;
    clientId.value = result.client_id;
    editing.value = !result.configured;
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar suas credenciais.');
  } finally {
    loadingStatus.value = false;
  }
};

const saveCredentials = async () => {
  saving.value = true;
  try {
    await callPluggyCredentials({
      action: 'save',
      client_id: form.value.clientId,
      client_secret: form.value.clientSecret
    });
    success('Salvo!', 'Suas credenciais Pluggy foram validadas e salvas com sucesso.');
    form.value = { clientId: '', clientSecret: '' };
    await fetchStatus();
  } catch (err: unknown) {
    notifyError('Erro ao salvar', err instanceof Error ? err.message : 'Não foi possível salvar suas credenciais.');
  } finally {
    saving.value = false;
  }
};

const removeCredentials = async () => {
  removing.value = true;
  try {
    await callPluggyCredentials({ action: 'delete' });
    success('Removido', 'Suas credenciais Pluggy foram removidas.');
    confirmRemove.value = false;
    await fetchStatus();
  } catch (err: unknown) {
    notifyError('Erro ao remover', err instanceof Error ? err.message : 'Não foi possível remover suas credenciais.');
  } finally {
    removing.value = false;
  }
};

// --- Bancos conectados (Fase 2: contas/cartões/transações via Pluggy) ---

const items = ref<any[]>([]);
const loadingItems = ref(false);
const connecting = ref(false);
const syncingItemId = ref<string | null>(null);
const confirmDisconnectItem = ref<any>(null);
const disconnecting = ref(false);

const fetchItems = async () => {
  if (!currentWorkspace.value) return;
  loadingItems.value = true;
  try {
    const { data, error } = await supabase
      .from('pluggy_items')
      .select('*')
      .eq('workspace_id', currentWorkspace.value.id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    items.value = data ?? [];
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar os bancos conectados.');
  } finally {
    loadingItems.value = false;
  }
};

const formatDate = (value: string) => new Date(value).toLocaleString('pt-BR');

// Status do Item na Pluggy — nomes técnicos da API traduzidos pra algo que
// faça sentido pro usuário final. Qualquer status novo/desconhecido cai no
// fallback (mostra o valor cru, mas não quebra).
const PLUGGY_STATUS_LABELS: Record<string, string> = {
  UPDATED: 'Atualizado',
  UPDATING: 'Atualizando...',
  LOGIN_ERROR: 'Erro de login — reconecte esse banco',
  OUTDATED: 'Desatualizado',
  WAITING_USER_INPUT: 'Aguardando confirmação',
  MERGE_ERROR: 'Erro ao mesclar dados',
};

const statusLabel = (status: string) => PLUGGY_STATUS_LABELS[status] ?? status;

const statusDotClass = (status: string) => {
  if (status === 'UPDATED') return 'bg-success-500';
  if (status === 'UPDATING' || status === 'WAITING_USER_INPUT') return 'bg-amber-500';
  if (status === 'LOGIN_ERROR' || status === 'MERGE_ERROR') return 'bg-red-500';
  return 'bg-gray-400';
};

// Carrega o script do widget só quando precisa (na primeira conexão), em vez
// de sempre no index.html — essa é a única página que usa o Pluggy Connect.
let pluggyScriptPromise: Promise<void> | null = null;
const loadPluggyConnectScript = () => {
  if ((window as any).PluggyConnect) return Promise.resolve();
  if (pluggyScriptPromise) return pluggyScriptPromise;

  pluggyScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PLUGGY_CONNECT_SCRIPT_URL;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Não foi possível carregar o widget da Pluggy.'));
    document.head.appendChild(script);
  });
  return pluggyScriptPromise;
};

const syncItem = async (pluggyItemId: string, localItemId?: string) => {
  syncingItemId.value = localItemId ?? pluggyItemId;
  try {
    await callEdgeFunction('pluggy-sync', { itemId: pluggyItemId, workspaceId: currentWorkspace.value?.id });
    success('Sincronizado!', 'Contas e transações atualizadas.');
    await fetchItems();
  } catch (err: unknown) {
    notifyError('Erro ao sincronizar', err instanceof Error ? err.message : 'Não foi possível sincronizar esse banco.');
  } finally {
    syncingItemId.value = null;
  }
};

const disconnectItem = async () => {
  if (!confirmDisconnectItem.value) return;
  disconnecting.value = true;
  try {
    await callEdgeFunction('pluggy-disconnect-item', { itemId: confirmDisconnectItem.value.id });
    success('Desconectado', 'Banco desconectado. Contas e cartões já importados continuam disponíveis.');
    confirmDisconnectItem.value = null;
    await fetchItems();
  } catch (err: unknown) {
    notifyError('Erro ao desconectar', err instanceof Error ? err.message : 'Não foi possível desconectar esse banco.');
  } finally {
    disconnecting.value = false;
  }
};

const connectBank = async () => {
  if (!currentWorkspace.value) return;
  connecting.value = true;
  try {
    await loadPluggyConnectScript();
    const { accessToken } = await callEdgeFunction<{ accessToken: string }>('pluggy-connect-token');

    const pluggyConnect = new (window as any).PluggyConnect({
      connectToken: accessToken,
      includeSandbox: true, // TODO: desligar quando o app for pra produção com bancos reais
      onSuccess: async (itemData: any) => {
        const pluggyItemId = itemData?.item?.id ?? itemData?.itemId;
        if (!pluggyItemId) {
          notifyError('Erro', 'A Pluggy não retornou o identificador da conexão.');
          return;
        }
        await syncItem(pluggyItemId);
      },
      onError: (err: unknown) => {
        console.error('Pluggy Connect error:', err);
        notifyError('Erro', 'Falha ao conectar o banco. Tente novamente.');
      }
    });
    pluggyConnect.init();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível abrir a conexão com a Pluggy.');
  } finally {
    connecting.value = false;
  }
};

onMounted(() => {
  fetchStatus();
  fetchItems();
});
</script>
