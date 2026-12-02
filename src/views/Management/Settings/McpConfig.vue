<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <div class="space-y-5">
      <p class="text-sm text-gray-500 dark:text-gray-400">
        Conecte o Claude, o n8n ou outro cliente MCP ao Domus. Ele usa as mesmas ferramentas do Cato: consultar gastos,
        lançar, categorizar, estoque e agenda.
      </p>

      <!-- Endereço -->
      <PageCard bare>
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Endereço do servidor</h3>
            <span class="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              Espaço: {{ currentWorkspace?.name ?? '—' }}
            </span>
          </div>
          <div class="flex flex-col gap-2 sm:flex-row">
            <label class="min-w-0 flex-1">
              <span class="sr-only">Endereço do servidor MCP</span>
              <input
                :value="serverUrl"
                readonly
                class="h-11 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 font-mono text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90"
                @focus="($event.target as HTMLInputElement).select()"
              />
            </label>
            <Button variant="outline" size="sm" class="h-11" :on-click="() => copy(serverUrl, 'Endereço copiado.')">Copiar</Button>
          </div>
          <p class="text-xs text-gray-500 dark:text-gray-400">Mesmo endereço pra todos os clientes. Quem define o espaço e a pessoa é o token ou o login pelo Claude (OAuth).</p>
        </div>
      </PageCard>

      <!-- OAuth: claude.ai -->
      <PageCard bare>
        <div class="space-y-4">
          <div>
            <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Claude no navegador, celular e Desktop</h3>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Sem token: o Claude pede pra você entrar no Domus e escolher o espaço.</p>
          </div>
          <ol class="space-y-2 text-sm text-gray-600 dark:text-gray-300">
            <li v-for="(step, i) in OAUTH_STEPS" :key="i" class="flex gap-3">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-brand-600 dark:bg-gray-800 dark:text-brand-400">{{ i + 1 }}</span>
              <span>{{ step }}</span>
            </li>
          </ol>

          <LoadingSpinner v-if="oauthLoading" size="md" />
          <ul v-else-if="oauthApps.length" class="space-y-2">
            <li
              v-for="app in oauthApps"
              :key="app.client_id"
              class="flex flex-col gap-2 rounded-xl border border-gray-200 p-4 text-gray-700 dark:border-gray-800 dark:text-gray-300 sm:flex-row sm:items-center sm:justify-between"
            >
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold text-gray-800 dark:text-white/90">{{ app.client_name || 'App conectado' }}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  Espaço {{ app.workspace_name ?? '—' }} · conectado em {{ formatDate(app.created_at) }} · {{ relativeTime(app.last_used_at) }}
                </p>
              </div>
              <button
                type="button"
                class="h-9 self-start rounded-lg border border-red-300 px-3 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10 sm:self-auto"
                @click="oauthRevokeTarget = app"
              >Desconectar</button>
            </li>
          </ul>
          <p v-else class="text-xs text-gray-500 dark:text-gray-400">Nenhum app conectado por OAuth ainda.</p>
        </div>
      </PageCard>

      <!-- Tokens -->
      <PageCard bare>
        <div class="space-y-4">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Tokens de acesso</h3>
              <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Um token por cliente. Revogue o que não usa mais — ele para na hora.</p>
            </div>
            <Button v-if="tokens.length" variant="primary" size="sm" icon="plus" :on-click="openCreate">Novo token</Button>
          </div>

          <LoadingSpinner v-if="loading" size="md" />

          <!-- Estado inicial -->
          <div v-else-if="!tokens.length" class="flex flex-col gap-4 rounded-xl border border-dashed border-gray-300 p-5 dark:border-gray-700">
            <p class="text-base font-semibold text-gray-800 dark:text-white/90">Nenhuma integração ainda</p>
            <ol class="space-y-2 text-sm text-gray-600 dark:text-gray-300">
              <li v-for="(step, i) in EMPTY_STEPS" :key="i" class="flex gap-3">
                <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-brand-600 dark:bg-gray-800 dark:text-brand-400">{{ i + 1 }}</span>
                <span>{{ step }}</span>
              </li>
            </ol>
            <Button variant="primary" size="sm" icon="plus" class="self-start" :on-click="openCreate">Criar primeiro token</Button>
          </div>

          <template v-else>
            <div class="hidden grid-cols-[2fr_1.3fr_1fr_1.3fr_110px] gap-4 px-4 text-[11px] uppercase tracking-wider text-gray-500 lg:grid">
              <span>Nome</span><span>Token</span><span>Criado</span><span>Último uso</span><span></span>
            </div>
            <ul class="space-y-2">
              <li
                v-for="t in tokens"
                :key="t.id"
                class="grid grid-cols-1 gap-2 rounded-xl border p-4 lg:grid-cols-[2fr_1.3fr_1fr_1.3fr_110px] lg:items-center lg:gap-4"
                :class="t.revoked_at ? 'border-dashed border-gray-200 text-gray-500 dark:border-gray-800 dark:text-gray-400' : 'border-gray-200 text-gray-700 dark:border-gray-800 dark:text-gray-300'"
              >
                <div class="min-w-0">
                  <p class="truncate text-sm font-semibold" :class="t.revoked_at ? 'line-through' : 'text-gray-800 dark:text-white/90'">{{ t.name }}</p>
                  <p v-if="t.revoked_at" class="text-xs">revogado em {{ formatDate(t.revoked_at) }}</p>
                </div>
                <span class="font-mono text-xs sm:text-sm">{{ t.token_prefix }}…</span>
                <span class="text-sm"><span class="lg:hidden">Criado em </span>{{ formatDate(t.created_at) }}</span>
                <span v-if="t.revoked_at" class="text-sm">{{ t.last_used_at ? formatDate(t.last_used_at) : 'nunca usado' }}</span>
                <span
                  v-else
                  class="justify-self-start rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  :class="isRecent(t.last_used_at) ? 'bg-success-500/15 text-success-600 dark:text-success-400' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'"
                >
                  {{ relativeTime(t.last_used_at) }}{{ t.use_count ? ` · ${t.use_count} ${t.use_count === 1 ? 'chamada' : 'chamadas'}` : '' }}
                </span>
                <span v-if="t.revoked_at" class="justify-self-start rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-gray-800 lg:justify-self-end">Revogado</span>
                <button
                  v-else
                  type="button"
                  class="h-9 justify-self-start rounded-lg border border-red-300 px-3 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10 lg:justify-self-end"
                  @click="revokeTarget = t"
                >Revogar</button>
              </li>
            </ul>
            <p class="text-xs text-gray-500 dark:text-gray-400">Cada token vale só pra você e pra este espaço. Se você sair do espaço, os seus tokens param de funcionar.</p>
          </template>
        </div>
      </PageCard>

      <!-- Como conectar -->
      <PageCard bare>
        <div class="space-y-3">
          <div>
            <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Como conectar</h3>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Troque {{ MCP_TOKEN_PLACEHOLDER }} pelo token gerado — ele só aparece uma vez, na criação.</p>
          </div>
          <McpClientTabs v-model="helpClient" />
          <pre class="overflow-x-auto whitespace-pre-wrap break-all rounded-xl border border-gray-200 bg-gray-50 p-4 font-mono text-xs leading-relaxed text-gray-800 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200">{{ helpSnippet }}</pre>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p class="text-xs text-gray-500 dark:text-gray-400">{{ MCP_CLIENT_HINT[helpClient] }}</p>
            <Button variant="outline" size="sm" :on-click="() => copy(helpSnippet, 'Copiado.')">Copiar</Button>
          </div>
        </div>
      </PageCard>

      <!-- O que pode fazer -->
      <PageCard bare>
        <div class="space-y-4">
          <div>
            <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">O que o cliente pode fazer</h3>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">As mesmas ferramentas do Cato, sem os cartões visuais do chat.</p>
          </div>
          <div class="grid gap-3 md:grid-cols-2">
            <div class="space-y-2 rounded-xl bg-gray-50 p-4 dark:bg-white/[0.03]">
              <p class="text-sm font-semibold text-gray-800 dark:text-white/90">Consultas <span class="ml-1 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] text-gray-600 dark:bg-gray-800 dark:text-gray-300">só leitura</span></p>
              <p v-for="item in CAN_READ" :key="item" class="text-sm text-gray-600 dark:text-gray-300">{{ item }}</p>
            </div>
            <div class="space-y-2 rounded-xl bg-gray-50 p-4 dark:bg-white/[0.03]">
              <p class="text-sm font-semibold text-gray-800 dark:text-white/90">Ações que gravam <span class="ml-1 rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] text-brand-600 dark:text-brand-400">grava na hora</span></p>
              <p v-for="item in CAN_WRITE" :key="item" class="text-sm text-gray-600 dark:text-gray-300">{{ item }}</p>
            </div>
          </div>
          <p class="rounded-xl border border-brand-500/35 bg-brand-500/5 p-4 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
            Diferente do Cato, o Domus não pede confirmação: quem pede é o cliente (o Claude mostra cada ação antes de executar).
            Só gere token pra cliente em que você confia. Lançamentos feitos por aqui aparecem com origem <strong>Integração (MCP)</strong>.
          </p>
        </div>
      </PageCard>
    </div>

    <!-- Novo token -->
    <BaseModal :show="createModal.show && !created" size="md" title="Novo token" :footer-close="false" @close="closeCreate">
      <form class="space-y-5" @submit.prevent="submitCreate">
        <label class="block space-y-1.5">
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Nome</span>
          <input
            ref="nameInput"
            v-model="createModal.name"
            maxlength="60"
            required
            placeholder="Ex.: Claude Code — notebook"
            class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90"
          />
          <span class="block text-xs text-gray-500 dark:text-gray-400">Pra você saber depois qual cliente usa esse token.</span>
        </label>
        <div class="space-y-2">
          <span class="text-xs text-gray-500 dark:text-gray-400">Sugestões</span>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="s in NAME_SUGGESTIONS"
              :key="s"
              type="button"
              class="h-9 rounded-full border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
              @click="createModal.name = s"
            >{{ s }}</button>
          </div>
        </div>
        <div class="space-y-2 rounded-xl bg-gray-50 p-4 text-sm dark:bg-white/[0.03]">
          <p class="text-gray-700 dark:text-gray-200"><strong>Espaço:</strong> {{ currentWorkspace?.name }} <span class="text-gray-500 dark:text-gray-400">— o token só enxerga este espaço</span></p>
          <p class="text-gray-700 dark:text-gray-200"><strong>Acesso:</strong> consultas e ações que gravam, como você no app</p>
          <p class="text-gray-500 dark:text-gray-400">O token aparece uma única vez, logo depois de criar. Guarde num lugar seguro.</p>
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button variant="outline" size="sm" icon="cancel" :on-click="closeCreate">Cancelar</Button>
          <Button variant="primary" size="sm" icon="save" :disabled="createModal.saving || !createModal.name.trim()" :on-click="submitCreate">
            {{ createModal.saving ? 'Criando...' : 'Criar token' }}
          </Button>
        </div>
      </template>
    </BaseModal>

    <!-- Token criado -->
    <BaseModal :show="!!created" size="lg" :title="created ? `Token criado — ${created.name}` : ''" :footer-close="false" @close="finishCreated">
      <div v-if="created" class="space-y-5">
        <div class="space-y-2">
          <p class="rounded-lg border border-brand-500/40 bg-brand-500/10 px-3 py-2.5 text-sm text-brand-700 dark:text-brand-300">
            Copie agora: depois de fechar esta janela o token não aparece de novo.
          </p>
          <div class="flex flex-col gap-2 sm:flex-row">
            <label class="min-w-0 flex-1">
              <span class="sr-only">Token</span>
              <input
                :value="created.token"
                readonly
                class="h-12 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 font-mono text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                @focus="($event.target as HTMLInputElement).select()"
              />
            </label>
            <Button variant="primary" size="sm" class="h-12" :on-click="() => copy(created!.token, 'Token copiado.')">Copiar token</Button>
          </div>
        </div>
        <div class="space-y-3">
          <p class="text-sm font-semibold text-gray-800 dark:text-white/90">Conectar — já com o token</p>
          <McpClientTabs v-model="createdClient" />
          <pre class="overflow-x-auto whitespace-pre-wrap break-all rounded-xl border border-gray-200 bg-gray-50 p-4 font-mono text-xs leading-relaxed text-gray-800 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200">{{ createdSnippet }}</pre>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p class="text-xs text-gray-500 dark:text-gray-400">{{ MCP_CLIENT_HINT[createdClient] }}</p>
            <Button variant="outline" size="sm" :on-click="() => copy(createdSnippet, 'Copiado.')">Copiar</Button>
          </div>
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end">
          <Button variant="primary" size="sm" :on-click="finishCreated">Já copiei, fechar</Button>
        </div>
      </template>
    </BaseModal>

    <ConfirmModal
      :show="!!revokeTarget"
      title="Revogar token?"
      :message="revokeTarget ? `${revokeTarget.name} (${revokeTarget.token_prefix}…) perde o acesso na hora. Lançamentos já feitos por ele continuam no Domus. Pra reconectar, crie um token novo.` : ''"
      confirm-label="Revogar"
      confirming-label="Revogando..."
      :loading="revoking"
      @cancel="revokeTarget = null"
      @confirm="confirmRevoke"
    />

    <ConfirmModal
      :show="!!oauthRevokeTarget"
      title="Desconectar app?"
      :message="oauthRevokeTarget ? `${oauthRevokeTarget.client_name || 'O app'} perde o acesso ao Domus. Lançamentos já feitos por ele continuam. Pra voltar, conecte de novo pelo Claude.` : ''"
      confirm-label="Desconectar"
      confirming-label="Desconectando..."
      :loading="oauthRevoking"
      @cancel="oauthRevokeTarget = null"
      @confirm="confirmOAuthRevoke"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Configurações › Integrações (MCP) — mockup "Domus — Integrações MCP".
// Tokens pessoais pro servidor MCP (supabase/functions/mcp): criar (texto só
// uma vez), listar e revogar; instruções prontas por cliente.
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import McpClientTabs from '@/components/settings/McpClientTabs.vue';
import { useNotification } from '@/composables/useNotification';
import { useWorkspaceStore } from '@/stores/workspace';
import {
  createMcpToken,
  listMcpTokens,
  MCP_CLIENT_HINT,
  MCP_TOKEN_PLACEHOLDER,
  mcpClientSnippet,
  mcpServerUrl,
  relativeTime,
  revokeMcpToken,
  type McpClient,
  type McpToken,
} from '@/composables/useMcpTokens';
import { listMcpOAuthApps, revokeMcpOAuthApp, type McpOAuthApp } from '@/composables/useMcpOAuthApps';

const currentPageTitle = ref('Integrações (MCP)');
const { success, error: notifyError } = useNotification();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const EMPTY_STEPS = [
  'Crie um token e dê um nome que lembre onde vai usar ("Claude Code — notebook").',
  'Copie o comando pronto e cole no Claude Code, no Claude Desktop ou no n8n.',
  'Peça algo como "quanto gastei com mercado este mês?" ou "lança 42,90 de farmácia no Nubank".',
];
const NAME_SUGGESTIONS = ['Claude Code', 'Claude Desktop', 'n8n'];
const CAN_READ = [
  'Resumo do espaço — contas, cartões, categorias e agenda',
  'Lançamentos, gastos por período e por categoria',
  'Resumo mensal por conta e faturas do cartão',
  'Categorias, tags, eventos e agenda do dia',
];
const CAN_WRITE = [
  'Criar, editar e excluir lançamentos',
  'Categorias, tags e regras de categorização',
  'Assinaturas',
  'Estoque — dar baixa e registrar compra',
  'Eventos da agenda',
  'Memória do Cato — guardar e esquecer fatos',
];

const serverUrl = mcpServerUrl();
const tokens = ref<McpToken[]>([]);
const loading = ref(true);

const helpClient = ref<McpClient>('claude-code');
const helpSnippet = computed(() => mcpClientSnippet(helpClient.value, serverUrl, MCP_TOKEN_PLACEHOLDER));

const createModal = ref({ show: false, name: '', saving: false });
const nameInput = ref<HTMLInputElement | null>(null);
const created = ref<{ name: string; token: string } | null>(null);
const createdClient = ref<McpClient>('claude-code');
const createdSnippet = computed(() => (created.value ? mcpClientSnippet(createdClient.value, serverUrl, created.value.token) : ''));

const revokeTarget = ref<McpToken | null>(null);
const revoking = ref(false);

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const isRecent = (iso: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 24 * 60 * 60 * 1000;

const copy = async (value: string, message: string) => {
  try {
    await navigator.clipboard.writeText(value);
    success('Copiado', message);
  } catch {
    notifyError('Erro', 'Não deu pra copiar — selecione o texto e copie manualmente.');
  }
};

const fetchTokens = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    tokens.value = await listMcpTokens(currentWorkspace.value.id);
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar os tokens.');
  } finally {
    loading.value = false;
  }
};

const openCreate = async () => {
  createModal.value = { show: true, name: '', saving: false };
  await nextTick();
  nameInput.value?.focus();
};
const closeCreate = () => { createModal.value.show = false; };

const submitCreate = async () => {
  if (!currentWorkspace.value || !createModal.value.name.trim() || createModal.value.saving) return;
  createModal.value.saving = true;
  try {
    const name = createModal.value.name.trim();
    const result = await createMcpToken(currentWorkspace.value.id, name);
    created.value = { name, token: result.token };
    createdClient.value = name.toLowerCase().includes('desktop') ? 'claude-desktop' : name.toLowerCase().includes('n8n') ? 'other' : 'claude-code';
    createModal.value.show = false;
    await fetchTokens();
  } catch (err: unknown) {
    notifyError('Erro', (err as { message?: string })?.message || 'Não foi possível criar o token.');
  } finally {
    createModal.value.saving = false;
  }
};

// O texto do token some da memória ao fechar.
const finishCreated = () => { created.value = null; };

const confirmRevoke = async () => {
  if (!revokeTarget.value) return;
  revoking.value = true;
  try {
    await revokeMcpToken(revokeTarget.value.id);
    success('Revogado', `${revokeTarget.value.name} perdeu o acesso.`);
    revokeTarget.value = null;
    await fetchTokens();
  } catch (err: unknown) {
    notifyError('Erro', (err as { message?: string })?.message || 'Não foi possível revogar.');
  } finally {
    revoking.value = false;
  }
};

// OAuth (claude.ai): apps conectados de todos os espaços da pessoa.
const OAUTH_STEPS = [
  'No Claude: Configurações › Conectores › Adicionar conector personalizado.',
  'Nome "Domus" e o endereço do servidor acima. Não precisa de token.',
  'Clique em Conectar, entre no Domus, escolha o espaço e autorize.',
];
const oauthApps = ref<McpOAuthApp[]>([]);
const oauthLoading = ref(true);
const oauthRevokeTarget = ref<McpOAuthApp | null>(null);
const oauthRevoking = ref(false);

const fetchOAuthApps = async () => {
  oauthLoading.value = true;
  try {
    oauthApps.value = await listMcpOAuthApps();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar os apps conectados.');
  } finally {
    oauthLoading.value = false;
  }
};

const confirmOAuthRevoke = async () => {
  if (!oauthRevokeTarget.value) return;
  oauthRevoking.value = true;
  try {
    await revokeMcpOAuthApp(oauthRevokeTarget.value.client_id);
    success('Desconectado', `${oauthRevokeTarget.value.client_name || 'O app'} perdeu o acesso.`);
    oauthRevokeTarget.value = null;
    await fetchOAuthApps();
  } catch (err: unknown) {
    notifyError('Erro', (err as { message?: string })?.message || 'Não foi possível desconectar.');
  } finally {
    oauthRevoking.value = false;
  }
};

watch(() => currentWorkspace.value?.id, fetchTokens);
onMounted(() => {
  void fetchTokens();
  void fetchOAuthApps();
});
</script>
