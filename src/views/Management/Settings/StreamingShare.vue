<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <div class="space-y-6">
      <LoadingSpinner v-if="loading" size="md" />

      <PageCard v-else-if="!share" title="Compartilhar streaming">
        <div class="flex flex-col items-start gap-4">
          <p class="text-sm text-gray-500 dark:text-gray-400 max-w-xl">
            Netflix, Disney+, Prime Video e HBO Max às vezes pedem um código de verificação por email pra liberar um
            aparelho novo. Ative aqui e o Domus gera um endereço pra receber esses emails (encaminhados do Gmail de
            quem é dono da conta) e um link pra compartilhar com quem for usar — sem precisar avisar ninguém toda vez.
          </p>
          <Button variant="primary" size="sm" :disabled="activating" :on-click="activate">
            {{ activating ? 'Ativando...' : 'Ativar compartilhamento' }}
          </Button>
        </div>
      </PageCard>

      <template v-else>
        <PageCard title="Compartilhar streaming">
          <div class="flex items-center justify-between">
            <p class="text-sm text-gray-500 dark:text-gray-400">Netflix, Disney+, Prime Video, HBO Max</p>
            <label class="flex items-center gap-2 cursor-pointer" title="Pausar sem perder a configuração">
              <span class="text-sm font-medium" :class="share.active ? 'text-success-600 dark:text-success-400' : 'text-gray-500 dark:text-gray-400'">
                {{ share.active ? 'Ativo' : 'Pausado' }}
              </span>
              <input type="checkbox" :checked="share.active" class="sr-only peer" :disabled="togglingActive" @change="toggleActive(($event.target as HTMLInputElement).checked)" />
              <span
                class="w-9 h-5 rounded-full transition-colors duration-200 relative after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-gray-600"
                :class="share.active ? 'bg-success-500 after:translate-x-full after:border-white' : 'bg-gray-200 dark:bg-gray-700'"
              ></span>
            </label>
          </div>
        </PageCard>

        <PageCard title="Link pra compartilhar">
          <div class="space-y-3">
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Manda esse link pra quem for usar a conta. Sem senha — só mostra o código mais recente de cada
              serviço, nada mais do Domus fica visível. Quem já tem conta no Domus pode ver os mesmos códigos direto
              pelo menu <strong>Casa → Streaming</strong>.
            </p>
            <div class="flex gap-2">
              <code class="flex-1 min-w-0 truncate rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
                {{ shareUrl }}
              </code>
              <Button variant="outline" size="sm" :on-click="() => copy(shareUrl, 'link')">
                {{ copiedLink ? 'Copiado!' : 'Copiar' }}
              </Button>
            </div>
            <Button variant="outline" size="sm" :disabled="regeneratingToken" :on-click="() => (confirmToken = true)">
              Gerar novo link (revoga o atual)
            </Button>
          </div>
        </PageCard>

        <PageCard title="Endereço de encaminhamento">
          <div class="space-y-4">
            <div class="flex gap-2">
              <code class="flex-1 min-w-0 truncate rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
                {{ inboundAddress }}
              </code>
              <Button variant="outline" size="sm" :on-click="() => copy(inboundAddress, 'address')">
                {{ copiedAddress ? 'Copiado!' : 'Copiar' }}
              </Button>
            </div>

            <div class="rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800">
              <p class="mb-2 text-sm font-medium text-gray-800 dark:text-white/90">Como configurar no Gmail</p>
              <ol class="list-decimal space-y-1.5 pl-5 text-sm text-gray-600 dark:text-gray-400">
                <li>Abre o Gmail da conta que recebe os emails da Netflix/Disney+/Prime Video/HBO Max (o email do dono da assinatura).</li>
                <li>Vai em <strong>Configurações (⚙️) → Ver todas as configurações → aba "Encaminhamento e POP/IMAP"</strong>.</li>
                <li>Clica em <strong>"Adicionar um endereço de encaminhamento"</strong> e cola o endereço acima.</li>
                <li>O Gmail manda um link de confirmação pra esse endereço — ele aparece no card <strong>"Confirmações pendentes"</strong> logo abaixo, com o link pra clicar.</li>
                <li>Volta em <strong>Filtros e endereços bloqueados → Criar um novo filtro</strong>, preenche "De" com o remetente da Netflix (ou Disney+/Prime/HBO Max — um filtro por serviço), cria o filtro e marca <strong>"Encaminhar para"</strong> o endereço confirmado.</li>
              </ol>
            </div>

            <Button variant="outline" size="sm" :disabled="regeneratingSlug" :on-click="() => (confirmSlug = true)">
              Gerar novo endereço
            </Button>
          </div>
        </PageCard>

        <PageCard v-if="unidentified.length" title="Confirmações pendentes">
          <p class="mb-3 text-sm text-gray-500 dark:text-gray-400">
            Emails que chegaram nesse endereço mas não são de nenhum serviço de streaming conhecido — geralmente é
            confirmação de encaminhamento (Gmail, Outlook etc.) esperando você clicar.
          </p>
          <div class="divide-y divide-gray-100 dark:divide-gray-700">
            <div v-for="row in unidentified" :key="row.id" class="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div class="min-w-0">
                <p class="truncate text-sm font-medium text-gray-800 dark:text-white/90">{{ row.from_address || 'Remetente desconhecido' }}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400">{{ formatAgo(row.received_at) }}</p>
              </div>
              <a
                v-if="row.code_type === 'link'"
                :href="row.code"
                target="_blank"
                rel="noopener"
                class="flex-shrink-0 rounded-lg border border-brand-500 px-3 py-1.5 text-xs font-semibold text-brand-500 hover:bg-brand-50 dark:hover:bg-brand-500/10"
              >
                Abrir link
              </a>
              <code v-else class="flex-shrink-0 rounded-md bg-gray-100 px-2.5 py-1 text-sm font-bold dark:bg-gray-800 dark:text-white/90">{{ row.code }}</code>
            </div>
          </div>
        </PageCard>
      </template>
    </div>

    <ConfirmModal
      :show="confirmSlug"
      title="Gerar novo endereço"
      message="O endereço atual para de funcionar na hora. Você vai precisar reconfigurar o filtro de encaminhamento no Gmail pro endereço novo."
      confirm-label="Gerar novo endereço"
      confirming-label="Gerando..."
      :loading="regeneratingSlug"
      @cancel="confirmSlug = false"
      @confirm="regenerateSlug"
    />
    <ConfirmModal
      :show="confirmToken"
      title="Gerar novo link"
      message="O link atual para de funcionar na hora — quem tiver o link antigo não consegue mais ver os códigos."
      confirm-label="Gerar novo link"
      confirming-label="Gerando..."
      :loading="regeneratingToken"
      @cancel="confirmToken = false"
      @confirm="regenerateToken"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import { useNotification } from '@/composables/useNotification';
import { useWorkspaceStore } from '@/stores/workspace';
import { supabase } from '@/lib/supabase';

interface StreamingShareRow {
  id: string;
  inbound_slug: string;
  share_token: string;
  active: boolean;
}

interface UnidentifiedRow {
  id: string;
  code: string;
  code_type: 'code' | 'link';
  from_address: string | null;
  received_at: string;
}

const currentPageTitle = ref('Compartilhar streaming');
const { success, error: notifyError } = useNotification();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const loading = ref(true);
const activating = ref(false);
const togglingActive = ref(false);
const regeneratingSlug = ref(false);
const regeneratingToken = ref(false);
const confirmSlug = ref(false);
const confirmToken = ref(false);
const copiedAddress = ref(false);
const copiedLink = ref(false);

const share = ref<StreamingShareRow | null>(null);
const unidentified = ref<UnidentifiedRow[]>([]);

const inboundAddress = computed(() => (share.value ? `${share.value.inbound_slug}@usedomus.app` : ''));
const shareUrl = computed(() => (share.value ? `${window.location.origin}/streaming/${share.value.share_token}` : ''));

const formatAgo = (iso: string) => {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'agora';
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours}h`;
  return new Date(iso).toLocaleDateString('pt-BR');
};

const copy = async (text: string, which: 'address' | 'link') => {
  try {
    await navigator.clipboard.writeText(text);
    if (which === 'address') {
      copiedAddress.value = true;
      setTimeout(() => (copiedAddress.value = false), 1500);
    } else {
      copiedLink.value = true;
      setTimeout(() => (copiedLink.value = false), 1500);
    }
  } catch {
    notifyError('Erro', 'Não foi possível copiar. Copia manualmente.');
  }
};

const fetchShare = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('streaming_shares')
      .select('id, inbound_slug, share_token, active')
      .eq('workspace_id', currentWorkspace.value.id)
      .maybeSingle();
    if (error) throw error;
    share.value = data;
    if (data) await fetchUnidentified();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar o compartilhamento.');
  } finally {
    loading.value = false;
  }
};

const fetchUnidentified = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase
    .from('streaming_codes')
    .select('id, code, code_type, from_address, received_at')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('service', 'other')
    .order('received_at', { ascending: false })
    .limit(5);
  unidentified.value = data || [];
};

const activate = async () => {
  if (!currentWorkspace.value) return;
  activating.value = true;
  try {
    const { data, error } = await supabase.rpc('create_streaming_share', { p_workspace_id: currentWorkspace.value.id });
    if (error) throw error;
    share.value = data;
    success('Ativado', 'Compartilhamento de streaming ativado.');
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível ativar.');
  } finally {
    activating.value = false;
  }
};

const toggleActive = async (checked: boolean) => {
  if (!currentWorkspace.value || !share.value) return;
  const previous = share.value.active;
  share.value.active = checked;
  togglingActive.value = true;
  try {
    const { error } = await supabase.rpc('set_streaming_share_active', { p_workspace_id: currentWorkspace.value.id, p_active: checked });
    if (error) throw error;
  } catch (err: unknown) {
    share.value.active = previous;
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível alterar.');
  } finally {
    togglingActive.value = false;
  }
};

const regenerateSlug = async () => {
  if (!currentWorkspace.value || !share.value) return;
  regeneratingSlug.value = true;
  try {
    const { data, error } = await supabase.rpc('regenerate_streaming_inbound_slug', { p_workspace_id: currentWorkspace.value.id });
    if (error) throw error;
    share.value.inbound_slug = data;
    confirmSlug.value = false;
    success('Pronto', 'Endereço novo gerado — atualiza o filtro no Gmail.');
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível gerar um endereço novo.');
  } finally {
    regeneratingSlug.value = false;
  }
};

const regenerateToken = async () => {
  if (!currentWorkspace.value || !share.value) return;
  regeneratingToken.value = true;
  try {
    const { data, error } = await supabase.rpc('regenerate_streaming_share_token', { p_workspace_id: currentWorkspace.value.id });
    if (error) throw error;
    share.value.share_token = data;
    confirmToken.value = false;
    success('Pronto', 'Link novo gerado — o antigo parou de funcionar.');
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível gerar um link novo.');
  } finally {
    regeneratingToken.value = false;
  }
};

onMounted(fetchShare);
</script>
