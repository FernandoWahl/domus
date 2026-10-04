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

      <!-- Webhook: a Pluggy avisa o Domus quando chega algo novo -->
      <PageCard v-if="configured" title="Recebimento automático">
        <div class="flex flex-wrap items-center gap-3 text-sm">
          <span
            :class="[
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
              webhook?.webhook_registered ? 'bg-green-500/10 text-green-700 dark:text-green-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
            ]"
          >
            <span :class="['size-1.5 rounded-full', webhook?.webhook_registered ? 'bg-green-500' : 'bg-amber-500']"></span>
            {{ webhook?.webhook_registered ? 'Webhook ativo' : 'Webhook desligado' }}
          </span>
          <span v-if="webhook?.last_event_at" class="text-gray-500 dark:text-gray-400">
            Último evento: <strong class="text-gray-700 dark:text-gray-200">{{ formatDate(webhook.last_event_at) }}</strong> · {{ webhook.last_event }}
            <span v-if="webhook.last_error" class="text-red-500"> · {{ webhook.last_error }}</span>
          </span>
          <span v-else-if="webhook?.webhook_registered" class="text-gray-500 dark:text-gray-400">Nenhum evento recebido ainda.</span>
          <span class="flex-1"></span>
          <router-link to="/transactions/bank-feed" class="text-sm font-semibold text-brand-500 hover:underline">
            A conferir{{ bankFeedCounts.pending ? ` (${bankFeedCounts.pending})` : '' }} →
          </router-link>
        </div>
        <p v-if="webhook?.webhook_error" class="mt-3 text-sm text-amber-700 dark:text-amber-300">{{ webhook.webhook_error }}</p>
        <div v-if="!webhook?.webhook_registered" class="mt-3">
          <Button variant="outline" size="sm" :disabled="registeringWebhook" :on-click="registerWebhook">
            {{ registeringWebhook ? 'Registrando…' : 'Registrar webhook' }}
          </Button>
        </div>
        <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
          Nada entra direto nos seus lançamentos: o que o banco mandar vai pra Lançamentos › A conferir, e você decide conta, categoria e tags.
        </p>

        <details class="group mt-4 rounded-xl border border-gray-200 dark:border-gray-800" :open="!webhook?.webhook_registered">
          <summary class="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-gray-800 dark:text-white/90">
            Como configurar o webhook
            <svg class="size-4 shrink-0 text-gray-400 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </summary>
          <div class="flex flex-col gap-4 border-t border-gray-200 px-4 py-4 text-sm text-gray-600 dark:border-gray-800 dark:text-gray-300">
            <p>
              O webhook é o aviso que a Pluggy manda pro Domus sempre que o banco tem lançamento novo, alterado ou apagado.
              Sem ele, nada chega sozinho: só quando você clica em <strong>Buscar agora</strong>.
            </p>
            <ol class="flex flex-col gap-3">
              <li v-for="(step, i) in WEBHOOK_STEPS" :key="i" class="flex gap-3">
                <span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-gray-950">{{ i + 1 }}</span>
                <p><strong>{{ step.title }}</strong> {{ step.text }}</p>
              </li>
            </ol>
            <div class="flex flex-col gap-1.5">
              <span class="text-xs font-semibold uppercase tracking-wider text-gray-400">Endereço do webhook</span>
              <div class="flex items-center gap-2">
                <code class="min-w-0 flex-1 truncate rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-200">{{ webhookUrl }}</code>
                <button type="button" class="h-9 shrink-0 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 dark:border-gray-700 dark:text-gray-200" @click="copyWebhookUrl">
                  {{ copiedUrl ? 'Copiado' : 'Copiar' }}
                </button>
              </div>
            </div>
            <div class="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              <strong>Não crie o webhook à mão no Dashboard.</strong> O Domus registra com um código secreto que só pode ser enviado
              pela API da Pluggy. Um webhook criado pelo Dashboard chega sem esse código e é recusado. Se já criou um, apague lá e clique
              em "Registrar webhook" aqui.
            </div>
            <div class="flex flex-col gap-1 text-xs text-gray-500 dark:text-gray-400">
              <p><strong class="text-gray-700 dark:text-gray-200">Não aparece "Webhook ativo"?</strong></p>
              <p>• "só aceita https": você está no ambiente local; o webhook só funciona no Domus publicado.</p>
              <p>• "A Pluggy recusou": confira se as chaves são da mesma aplicação onde os bancos estão conectados e registre de novo.</p>
              <p>• Ativo, mas nada chega: veja o último evento acima. Se houver erro de "conexão não encontrada", conecte o banco por esta tela (conexões feitas só no Dashboard não são reconhecidas).</p>
            </div>
          </div>
        </details>
      </PageCard>

      <PageCard v-if="configured" title="Bancos conectados">
        <LoadingSpinner v-if="loadingItems" size="md" />

        <div v-else class="flex flex-col gap-5">
          <p v-if="items.length === 0" class="text-sm text-gray-500 dark:text-gray-400">
            Nenhum banco conectado ainda. Conecte um banco pra receber os lançamentos em "A conferir"
            (só leitura — nada é alterado no seu banco).
          </p>

          <div
            v-for="item in items"
            :key="item.id"
            class="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800"
          >
            <div class="flex flex-wrap items-center gap-3 px-4 py-3">
              <img v-if="item.connector_image_url" :src="item.connector_image_url" alt="" class="size-9 shrink-0 rounded-lg bg-white object-contain p-1" />
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-semibold text-gray-800 dark:text-white/90">{{ item.connector_name || 'Conexão bancária' }}</p>
                <p class="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                  <span class="inline-block size-1.5 shrink-0 rounded-full" :class="statusDotClass(item.status)"></span>
                  {{ statusLabel(item.status) }}
                  <span v-if="item.last_synced_at"> · atualizado {{ formatDate(item.last_synced_at) }}</span>
                </p>
              </div>
              <Button v-if="needsReconnect(item.status)" variant="primary" size="sm" :disabled="connecting" :on-click="() => connectBank(item.pluggy_item_id)">Reconectar</Button>
              <Button variant="outline" size="sm" :disabled="syncingItemId === item.id" :on-click="() => syncItem(item.pluggy_item_id, item.id)">
                {{ syncingItemId === item.id ? 'Buscando…' : 'Buscar agora' }}
              </Button>
              <Button variant="outline" size="sm" :on-click="() => (confirmDisconnectItem = item)" icon="unlink">Desconectar</Button>
            </div>

            <div v-if="accountsOf(item.id).length" class="border-t border-gray-100 dark:border-gray-800">
              <div class="hidden grid-cols-[1.2fr_1.6fr_1fr_1fr_70px] gap-3 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400 md:grid">
                <span>Conta no banco</span><span>Vai para (no Domus)</span><span>Importar a partir de</span><span>Saldo banco × Domus</span><span>Receber</span>
              </div>
              <div
                v-for="acc in accountsOf(item.id)"
                :key="acc.id"
                class="grid grid-cols-2 items-center gap-3 border-t border-gray-100 px-4 py-3 text-sm dark:border-gray-800 md:grid-cols-[1.2fr_1.6fr_1fr_1fr_70px]"
              >
                <div class="col-span-2 min-w-0 md:col-span-1">
                  <p class="truncate font-medium text-gray-800 dark:text-white/90">{{ acc.name || (acc.kind === 'credit' ? 'Cartão' : 'Conta') }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">
                    {{ acc.kind === 'credit' ? 'Cartão' : 'Conta' }}<template v-if="acc.number"> · •••• {{ String(acc.number).slice(-4) }}</template>
                  </p>
                </div>
                <select
                  class="col-span-2 h-10 min-w-0 rounded-lg border border-gray-300 bg-transparent px-2 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 md:col-span-1"
                  :class="!linkOf(acc) ? 'border-blue-400 text-blue-600 dark:text-blue-300' : ''"
                  :value="linkOf(acc) ?? ''"
                  :aria-label="`Vínculo de ${acc.name}`"
                  @change="updateLink(acc, ($event.target as HTMLSelectElement).value || null)"
                >
                  <option value="">Escolher {{ acc.kind === 'credit' ? 'cartão' : 'conta' }}…</option>
                  <option v-for="opt in linkOptions(acc)" :key="opt.id" :value="opt.id">{{ opt.name }}</option>
                </select>
                <div class="w-44 shrink-0" :title="`Importar ${acc.name} a partir de`">
                  <DateInput
                    :model-value="acc.import_from ?? ''"
                    placeholder="Importar desde"
                    @update:model-value="(v: string) => updateAccount(acc, { import_from: v || null })"
                  />
                </div>
                <div class="text-xs">
                  <p class="text-gray-800 dark:text-gray-200">{{ acc.balance != null ? formatCurrency(acc.balance) : '—' }}</p>
                  <p v-if="balanceDiff(acc) !== null" :class="balanceDiff(acc) === 0 ? 'text-green-600 dark:text-green-400' : 'text-red-500'">
                    {{ balanceDiff(acc) === 0 ? 'bate' : `Domus ${formatCurrency(domusBalance(acc) ?? 0)}` }}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="acc.enabled"
                  :aria-label="`Receber lançamentos de ${acc.name}`"
                  :class="['relative h-6 w-11 justify-self-end rounded-full transition-colors md:justify-self-start', acc.enabled ? 'bg-brand-500' : 'bg-gray-300 dark:bg-gray-700']"
                  @click="toggleEnabled(acc)"
                >
                  <span :class="['absolute top-0.5 size-5 rounded-full bg-white transition-all', acc.enabled ? 'left-[22px]' : 'left-0.5']"></span>
                </button>
              </div>
            </div>
          </div>

          <p v-if="items.length" class="text-xs text-gray-500 dark:text-gray-400">
            "Vai para" é a conta ou cartão sugerido na hora de decidir. Conta com "Receber" desligado não manda nada pra A conferir.
          </p>

          <div>
            <Button variant="primary" size="sm" :disabled="connecting" :on-click="() => connectBank()">
              {{ connecting ? 'Abrindo conexão...' : '+ Conectar banco' }}
            </Button>
          </div>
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
        <div class="mt-4 flex gap-3">
          <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">8</span>
          <p class="text-sm text-gray-600 dark:text-gray-300">
            <strong>Webhook é automático.</strong> Ao salvar as chaves, o Domus registra o webhook na sua aplicação. Veja o card
            "Recebimento automático" pra conferir se ficou ativo.
          </p>
        </div>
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
      :message="`Isso desconecta &quot;${confirmDisconnectItem?.connector_name || 'esse banco'}&quot; na Pluggy — ele para de mandar lançamentos. O que ainda estava em A conferir some; os lançamentos que você já importou continuam.`"
      confirm-label="Desconectar"
      confirming-label="Desconectando..."
      :loading="disconnecting"
      @cancel="confirmDisconnectItem = null"
      @confirm="disconnectItem"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import DateInput from '@/components/ui/DateInput.vue';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { ref, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { useNotification } from '@/composables/useNotification';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';
import { useBankFeedCounts } from '@/composables/useBankFeed';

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

const callPluggyCredentials = (body: Record<string, unknown>) =>
  callEdgeFunction('pluggy-credentials', { ...body, workspaceId: currentWorkspace.value?.id });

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
    await fetchWebhook();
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
const bankAccounts = ref<any[]>([]);
const domusAccounts = ref<any[]>([]);
const domusCards = ref<any[]>([]);
const domusBalances = ref<Record<string, number>>({});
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
    await fetchAccounts();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar os bancos conectados.');
  } finally {
    loadingItems.value = false;
  }
};

const fetchAccounts = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  const monthDate = new Date().toLocaleDateString('sv-SE').slice(0, 8) + '01';
  const [pas, accs, cards, balances] = await Promise.all([
    supabase.from('pluggy_accounts').select('*').eq('workspace_id', ws).order('kind').order('name'),
    supabase.from('accounts').select('id, name, archived').eq('workspace_id', ws).order('name'),
    supabase.from('credit_cards').select('id, name, archived').eq('workspace_id', ws).order('name'),
    supabase.rpc('get_balances_for_month', { p_month: monthDate, p_workspace_id: ws }),
  ]);
  if (pas.error) throw pas.error;
  bankAccounts.value = pas.data ?? [];
  domusAccounts.value = (accs.data ?? []).filter((a: any) => !a.archived);
  domusCards.value = (cards.data ?? []).filter((c: any) => !c.archived);
  const map: Record<string, number> = {};
  (balances.data ?? []).forEach((r: any) => { map[r.account_id] = Number(r.saldo_atual) || 0; });
  domusBalances.value = map;
};

const accountsOf = (itemId: string) => bankAccounts.value.filter((a) => a.pluggy_item_id === itemId);
const linkOf = (acc: any): string | null => (acc.kind === 'credit' ? acc.credit_card_id : acc.account_id);
const linkOptions = (acc: any) => (acc.kind === 'credit' ? domusCards.value : domusAccounts.value);
const domusBalance = (acc: any): number | null => (acc.kind === 'bank' && acc.account_id ? domusBalances.value[acc.account_id] ?? 0 : null);
const balanceDiff = (acc: any): number | null => {
  const domus = domusBalance(acc);
  if (domus === null || acc.balance == null) return null;
  return Math.round((Number(acc.balance) - domus) * 100) / 100;
};

const updateAccount = async (acc: any, changes: Record<string, unknown>) => {
  const { data, error } = await supabase.from('pluggy_accounts').update(changes).eq('id', acc.id).select('*').single();
  if (error) {
    notifyError('Erro', error.message);
    return false;
  }
  Object.assign(acc, data);
  return true;
};

const updateLink = (acc: any, id: string | null) =>
  updateAccount(acc, acc.kind === 'credit' ? { credit_card_id: id } : { account_id: id });

// Ligar "Receber": exige vínculo; sem data, começa no 1º dia do mês. Liga e
// já busca no banco pra encher A conferir.
const toggleEnabled = async (acc: any) => {
  if (!acc.enabled && !linkOf(acc)) {
    notifyError('Escolha o destino', `Diga pra qual ${acc.kind === 'credit' ? 'cartão' : 'conta'} do Domus vão os lançamentos antes de ligar.`);
    return;
  }
  const changes: Record<string, unknown> = { enabled: !acc.enabled };
  if (!acc.enabled && !acc.import_from) changes.import_from = new Date().toLocaleDateString('sv-SE').slice(0, 8) + '01';
  const ok = await updateAccount(acc, changes);
  if (ok && acc.enabled) {
    const item = items.value.find((i) => i.id === acc.pluggy_item_id);
    if (item) await syncItem(item.pluggy_item_id, item.id);
  }
};

const needsReconnect = (status: string) => ['LOGIN_ERROR', 'OUTDATED', 'WAITING_USER_INPUT'].includes(status);

const formatCurrency = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);

// --- Webhook ---
const webhook = ref<any>(null);
const webhookUrl = `${supabaseUrl}/functions/v1/pluggy-webhook`;
const copiedUrl = ref(false);
const copyWebhookUrl = async () => {
  try {
    await navigator.clipboard.writeText(webhookUrl);
    copiedUrl.value = true;
    setTimeout(() => (copiedUrl.value = false), 2000);
  } catch {
    notifyError('Erro', 'Não foi possível copiar. Selecione o endereço e copie à mão.');
  }
};

const WEBHOOK_STEPS = [
  { title: 'Salve suas chaves acima.', text: 'Ao salvar, o Domus registra o webhook sozinho na sua aplicação da Pluggy. Não precisa copiar nada.' },
  { title: 'Confira o selo "Webhook ativo".', text: 'Se aparecer "Webhook desligado", clique em "Registrar webhook" e leia o motivo que aparece embaixo.' },
  { title: 'Confira no Dashboard (opcional).', text: 'Em dashboard.pluggy.ai, na sua aplicação, a lista de webhooks deve ter um do tipo "all" apontando pro endereço abaixo.' },
  { title: 'Ligue "Receber" nas contas.', text: 'Em Bancos conectados, escolha pra onde vai cada conta do banco e ligue "Receber". Só contas ligadas mandam lançamentos.' },
  { title: 'Espere o banco atualizar.', text: 'A Pluggy atualiza as conexões sozinha (em geral uma vez por dia). Quando vem novidade, os lançamentos aparecem em A conferir. Pra ver na hora, use "Buscar agora".' },
];
const registeringWebhook = ref(false);
const { counts: bankFeedCounts, refresh: refreshBankFeedCounts } = useBankFeedCounts();

const fetchWebhook = async () => {
  const { data } = await supabase.rpc('get_pluggy_webhook_status');
  webhook.value = Array.isArray(data) ? data[0] ?? null : data;
};

const registerWebhook = async () => {
  registeringWebhook.value = true;
  try {
    const r = await callPluggyCredentials({ action: 'webhook' });
    if (r.webhook?.registered) success('Webhook ativo', 'A Pluggy vai avisar o Domus quando chegar algo novo.');
    await fetchWebhook();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível registrar o webhook.');
  } finally {
    registeringWebhook.value = false;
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
    const r = await callEdgeFunction<{ inserted: number; refreshRequested?: boolean }>('pluggy-sync', {
      itemId: pluggyItemId,
      workspaceId: currentWorkspace.value?.id,
      refresh: !!localItemId,
    });
    const found = r.inserted ? `${r.inserted} lançamento(s) novo(s) em A conferir.` : 'Nada novo por enquanto.';
    success(
      'Pronto',
      localItemId
        ? (r.refreshRequested ? `${found} Pedimos dados novos ao banco — chegam em alguns minutos.` : found)
        : 'Banco conectado. Escolha pra onde vai cada conta e ligue "Receber".',
    );
    await fetchItems();
    refreshBankFeedCounts(currentWorkspace.value?.id, true);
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

// Sem itemId: conecta um banco novo. Com itemId: reconecta (login expirado).
const connectBank = async (itemId?: string) => {
  if (!currentWorkspace.value) return;
  connecting.value = true;
  try {
    await loadPluggyConnectScript();
    const { accessToken } = await callEdgeFunction<{ accessToken: string }>('pluggy-connect-token', { ...(itemId ? { itemId } : {}), workspaceId: currentWorkspace.value.id });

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
  fetchWebhook();
});
</script>
