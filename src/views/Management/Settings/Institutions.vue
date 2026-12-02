<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <template #actions>
        <PageAddButton label="Nova instituição" @click="router.push('/settings/institutions/new')" />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <div class="mb-6">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Gerencie as instituições bancárias disponíveis no sistema. O código do banco (COMPE) é o número usado em transferência e depósito.
        </p>
      </div>

      <div class="mb-6 flex flex-wrap items-center gap-3">
        <div class="relative w-full max-w-md">
          <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input aria-label="Buscar por nome ou código (ex.: 336)"
            v-model="searchQuery"
            type="text"
            placeholder="Buscar por nome ou código (ex.: 336)..."
            class="w-full pl-10 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          />
          <button
            v-if="searchQuery"
            @click="searchQuery = ''"
            class="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            title="Limpar busca"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <button
          type="button"
          :aria-pressed="onlyLinked"
          class="inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm"
          :class="onlyLinked
            ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/10 dark:text-brand-300'
            : 'border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'"
          @click="onlyLinked = !onlyLinked"
        >Só com contas vinculadas <span class="text-xs opacity-70">{{ linkedCount }}</span></button>
      </div>

      <LoadingSpinner v-if="loading" />

      <template v-else-if="filteredInstitutions.length > 0">
        <div v-if="customInstitutions.length > 0" class="mb-8">
          <h3 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
            Criadas por você
          </h3>
          <CardGrid>
            <ListCard
              v-for="institution in customInstitutions"
              :key="institution.id"
              class="cursor-pointer hover:ring-2 hover:ring-brand-500/30 transition-shadow"
              @click="openViewModal(institution)"
            >
              <div class="flex items-start justify-between">
                <div class="flex items-center gap-3 flex-1">
                  <InstitutionLogo :src="institution.logo_base64" :alt="institution.name" class="h-12 w-12 rounded-lg" />
                  <div class="flex-1">
                    <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-1">
                      {{ institution.name }}
                      <span v-if="institution.bank_code" class="ml-1 rounded-full bg-gray-100 px-2 py-0.5 align-middle font-mono text-xs font-normal text-gray-600 dark:bg-gray-800 dark:text-gray-300" :title="`Código do banco ${institution.bank_code}`">{{ institution.bank_code }}</span>
                    </h4>
                    <p class="text-sm text-gray-500 dark:text-gray-400">
                      {{ institution.slug }}
                    </p>
                    <p class="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                      {{ getUsage(institution.id).accounts }} conta(s) · {{ getUsage(institution.id).cards }} cartão(ões)
                    </p>
                  </div>
                </div>
                <div v-if="institution.created_by === user?.id" class="flex items-center gap-1" @click.stop>
                  <IconButton v-role="'finance'" icon="edit" title="Editar instituição" @click="router.push(`/settings/institutions/${institution.id}/edit`)" />
                  <IconButton v-role="'finance'" icon="delete" variant="danger" title="Excluir instituição" @click="confirmDelete(institution)" />
                </div>
              </div>
            </ListCard>
          </CardGrid>
        </div>

        <div v-if="globalInstitutions.length > 0">
          <h3 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
            Globais
          </h3>
          <CardGrid>
            <ListCard
              v-for="institution in globalInstitutions"
              :key="institution.id"
              class="cursor-pointer hover:ring-2 hover:ring-brand-500/30 transition-shadow"
              @click="openViewModal(institution)"
            >
              <div class="flex items-center gap-3 flex-1">
                <InstitutionLogo :src="institution.logo_base64" :alt="institution.name" class="h-12 w-12 rounded-lg" />
                <div class="flex-1">
                  <h4 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-1">
                    {{ institution.name }}
                    <span v-if="institution.bank_code" class="ml-1 rounded-full bg-gray-100 px-2 py-0.5 align-middle font-mono text-xs font-normal text-gray-600 dark:bg-gray-800 dark:text-gray-300" :title="`Código do banco ${institution.bank_code}`">{{ institution.bank_code }}</span>
                  </h4>
                  <p class="text-sm text-gray-500 dark:text-gray-400">
                    {{ institution.slug }}
                  </p>
                  <p class="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                    {{ getUsage(institution.id).accounts }} conta(s) · {{ getUsage(institution.id).cards }} cartão(ões)
                  </p>
                </div>
              </div>
            </ListCard>
          </CardGrid>
        </div>
      </template>

      <EmptyState
        v-else
        :title="searchQuery || onlyLinked ? 'Nenhuma instituição encontrada' : 'Nenhuma instituição cadastrada'"
        :description="onlyLinked ? 'Nenhuma instituição com conta vinculada bate com o filtro. Desligue \'Só com contas vinculadas\' pra ver todas.' : searchQuery ? 'Tente buscar por outro nome.' : 'Crie a primeira instituição bancária'"
      />
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="lg" :title="modal.isEdit ? 'Editar Instituição' : 'Nova Instituição'" @close="closeModal" :footer-close="false">
        <form id="institution-form" @submit.prevent="saveInstitution" class="space-y-4">
          <div>
            <label for="institutions-nome" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
            <input id="institutions-nome"
              v-model="modal.form.name"
              type="text"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <div>
            <label for="institution-bank-code" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Código do banco (opcional)</label>
            <input
              id="institution-bank-code"
              v-model="modal.form.bank_code"
              type="text"
              inputmode="numeric"
              maxlength="3"
              pattern="[0-9]{1,3}"
              placeholder="Ex.: 336"
              class="w-full max-w-[10rem] px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white font-mono"
            />
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Número COMPE de 3 dígitos usado em transferência e depósito.</p>
          </div>

          <div>
            <label for="institutions-logo-svg" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Logo SVG</label>
            <textarea id="institutions-logo-svg"
              v-model="modal.form.svg"
              rows="6"
              required
              placeholder="Cole aqui o código SVG..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white font-mono text-sm"
            ></textarea>
          </div>

          <div v-if="modal.form.svg" class="p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
            <p class="text-sm text-gray-600 dark:text-gray-400 mb-2">Preview:</p>
            <div class="w-16 h-16 bg-white rounded-lg flex items-center justify-center p-2 overflow-hidden">
              <div v-html="sanitizedSvgPreview" class="svg-preview w-full h-full"></div>
            </div>
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="institution-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Detalhes -->
    <BaseModal :show="viewModal.show" size="lg" title="Detalhes da Instituição" @close="closeViewModal" :footer-close="false">
        <div v-if="viewModal.institution" class="space-y-4">
          <!-- Header com Logo e Nome -->
          <div class="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
            <InstitutionLogo :src="viewModal.institution.logo_base64" :alt="viewModal.institution.name" class="h-14 w-14 rounded-lg shadow-sm" />
            <div class="flex-1 min-w-0">
              <h2 class="text-lg font-bold text-gray-900 dark:text-white truncate">{{ viewModal.institution.name }}</h2>
              <span
                class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium mt-0.5"
                :class="viewModal.institution.workspace_id
                  ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/30 dark:text-brand-300'
                  : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300'"
              >
                {{ viewModal.institution.workspace_id ? 'Personalizada' : 'Global' }}
              </span>
            </div>
          </div>

          <PillTabs
            :model-value="viewTab"
            :options="[
              { value: 'detalhes', label: 'Detalhes' },
              { value: 'contas', label: 'Contas vinculadas', count: getUsage(viewModal.institution.id).accounts + getUsage(viewModal.institution.id).cards },
            ]"
            full-width
            @update:model-value="setViewTab"
          />

          <!-- Contas e cartões vinculados (só os do seu espaço) -->
          <div v-if="viewTab === 'contas'" class="space-y-3">
            <LoadingSpinner v-if="linked.loading" />
            <template v-else>
              <p v-if="!linked.accounts.length && !linked.cards.length" class="text-sm text-gray-500 dark:text-gray-400">
                Nenhuma conta ou cartão deste espaço usa esta instituição.
              </p>
              <div v-if="linked.accounts.length">
                <p class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Contas</p>
                <ul class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
                  <li v-for="acc in linked.accounts" :key="acc.id">
                    <router-link
                      :to="`/accounts/${acc.id}/view`"
                      class="flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800/60"
                    >
                      <span class="min-w-0 truncate font-medium text-gray-900 dark:text-white">{{ acc.name }}</span>
                      <span class="shrink-0 text-xs text-gray-500 dark:text-gray-400">
                        {{ ACCOUNT_TYPE_LABELS[acc.type] ?? acc.type }}<template v-if="acc.archived"> · arquivada</template>
                      </span>
                    </router-link>
                  </li>
                </ul>
              </div>
              <div v-if="linked.cards.length">
                <p class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Cartões</p>
                <ul class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
                  <li v-for="card in linked.cards" :key="card.id">
                    <router-link
                      :to="`/credit-cards/${card.id}/view`"
                      class="flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800/60"
                    >
                      <span class="min-w-0 truncate font-medium text-gray-900 dark:text-white">{{ card.name }}</span>
                      <span v-if="card.archived" class="shrink-0 text-xs text-gray-500 dark:text-gray-400">arquivado</span>
                    </router-link>
                  </li>
                </ul>
              </div>
            </template>
          </div>

          <!-- Detalhes -->
          <div v-else class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
            <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Código do banco</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white font-mono">{{ viewModal.institution.bank_code || '—' }}</span>
            </div>
            <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Slug</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white font-mono">{{ viewModal.institution.slug }}</span>
            </div>
            <div v-if="viewModal.institution.created_at" class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Criada em</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ formatDate(viewModal.institution.created_at) }}</span>
            </div>
            <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Contas vinculadas</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ getUsage(viewModal.institution.id).accounts }}</span>
            </div>
            <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Cartões vinculados</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ getUsage(viewModal.institution.id).cards }}</span>
            </div>
          </div>
        </div>

        <template #footer>
          <div class="flex justify-end gap-3">
            <template v-if="viewModal.institution?.created_by === user?.id">
              <Button
                variant="danger"
                size="sm"
                icon="delete"
                :on-click="() => { const inst = viewModal.institution; closeViewModal(); confirmDelete(inst); }"
              >
                Excluir
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon="edit"
                :on-click="() => router.push(`/settings/institutions/${viewModal.institution.id}/edit`)"
              >
                Editar
              </Button>
            </template>
            <Button variant="outline" size="sm" icon="cancel" :on-click="closeViewModal">Fechar</Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Instituição"
      :message="`Tem certeza que deseja excluir a instituição: &quot;${deleteModal.institution?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteInstitution"
    />
  </AdminLayout>

</template>

<script setup lang="ts">
import InstitutionLogo from '@/components/financial/InstitutionLogo.vue';
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DOMPurify from 'dompurify';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import ListCard from '@/components/ui/ListCard.vue';
import IconButton from '@/components/ui/IconButton.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import PillTabs from '@/components/ui/PillTabs.vue';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';

const { user } = useAuth();
const { error: showError } = useToast();
const workspaceStore = useWorkspaceStore();
const route = useRoute();
const router = useRouter();
const currentPageTitle = ref('Instituições');
const loading = ref(false);
const institutions = ref<any[]>([]);

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  institutionId: null as string | null,
  form: {
    name: '',
    svg: '',
    bank_code: ''
  }
});

const deleteModal = ref({
  show: false,
  loading: false,
  institution: null as any
});

const viewModal = ref({
  show: false,
  institution: null as any
});

// institution_id -> { accounts, cards }. Carregado 1x pra toda a lista
// (mostrado nos cards e reaproveitado no modal de detalhes) em vez de uma
// consulta por instituição.
const institutionUsage = ref<Record<string, { accounts: number; cards: number }>>({});

const getUsage = (institutionId: string) =>
  institutionUsage.value[institutionId] || { accounts: 0, cards: 0 };

const generateSlug = (name: string): string => {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
};

const searchQuery = ref('');

// Filtro "Só com contas vinculadas" (lembrado neste navegador).
const ONLY_LINKED_KEY = 'domus:institutions:onlyLinked';
const readOnlyLinked = (): boolean => {
  try {
    return localStorage.getItem(ONLY_LINKED_KEY) === '1';
  } catch {
    return false;
  }
};
const onlyLinked = ref(readOnlyLinked());
watch(onlyLinked, (value) => {
  try {
    localStorage.setItem(ONLY_LINKED_KEY, value ? '1' : '0');
  } catch {
    // Storage bloqueado (aba anônima etc.): o filtro só não é lembrado.
  }
});

const hasLinkedAccounts = (institution: { id: string }) => getUsage(institution.id).accounts > 0;
const linkedCount = computed(() => institutions.value.filter(hasLinkedAccounts).length);

const filteredInstitutions = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return institutions.value.filter((institution: any) =>
    (!onlyLinked.value || hasLinkedAccounts(institution)) &&
    (!query || institution.name.toLowerCase().includes(query) || (institution.bank_code ?? '').includes(query)));
});

const customInstitutions = computed(() =>
  filteredInstitutions.value.filter((institution: any) => institution.workspace_id)
);

const globalInstitutions = computed(() =>
  filteredInstitutions.value.filter((institution: any) => !institution.workspace_id)
);

const sanitizedSvgPreview = computed(() =>
  DOMPurify.sanitize(modal.value.form.svg, { USE_PROFILES: { svg: true, svgFilters: true } })
);

const svgToBase64 = (svg: string): string => {
  const base64 = btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${base64}`;
};

const fetchInstitutions = async () => {
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('institutions')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    institutions.value = data || [];
    await fetchInstitutionUsage();
  } catch (err) {
    console.error('Erro ao buscar instituições:', err);
  } finally {
    loading.value = false;
  }
};

const fetchInstitutionUsage = async () => {
  const ids = institutions.value.map((institution: any) => institution.id);
  if (ids.length === 0) {
    institutionUsage.value = {};
    return;
  }

  const [accountsResult, cardsResult] = await Promise.all([
    supabase.from('accounts').select('institution_id').in('institution_id', ids),
    supabase.from('credit_cards').select('institution_id').in('institution_id', ids)
  ]);

  const usage: Record<string, { accounts: number; cards: number }> = {};
  for (const row of accountsResult.data || []) {
    const id = row.institution_id;
    usage[id] = usage[id] || { accounts: 0, cards: 0 };
    usage[id].accounts++;
  }
  for (const row of cardsResult.data || []) {
    const id = row.institution_id;
    usage[id] = usage[id] || { accounts: 0, cards: 0 };
    usage[id].cards++;
  }
  institutionUsage.value = usage;
};

const openCreateModal = () => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: false,
    institutionId: null as string | null,
    form: {
      name: '',
      svg: '',
      bank_code: ''
    }
  };
};

const openEditModal = (institution: any) => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    institutionId: institution.id,
    form: {
      name: institution.name,
      svg: institution.logo_base64.replace('data:image/svg+xml;base64,', ''),
      bank_code: institution.bank_code ?? ''
    }
  };
  // Decode base64 back to SVG for editing
  try {
    modal.value.form.svg = atob(modal.value.form.svg);
  } catch (e) {
    console.error('Erro ao decodificar SVG:', e);
  }
};

const closeModal = () => {
  modal.value.show = false;
  if (route.name === 'InstitutionsNew' || route.name === 'InstitutionsEdit') {
    void router.push('/settings/institutions');
  }
};

// ─── Detalhes (rota /settings/institutions/:id/view, aba em ?tab=contas) ───
type ViewTab = 'detalhes' | 'contas';
// Mesmos rótulos de Accounts.vue (accountTypes).
const ACCOUNT_TYPE_LABELS: Record<string, string> = { checking: 'Corrente', investment: 'Investimento', cash: 'Dinheiro' };
const viewTab = computed<ViewTab>(() => (route.query.tab === 'contas' ? 'contas' : 'detalhes'));
const setViewTab = (tab: string) => {
  void router.replace({ query: { ...route.query, tab: tab === 'contas' ? 'contas' : undefined } });
};

interface LinkedAccount { id: string; name: string; type: string; archived: boolean }
interface LinkedCard { id: string; name: string; archived: boolean }
const linked = ref<{ institutionId: string | null; loading: boolean; accounts: LinkedAccount[]; cards: LinkedCard[] }>({
  institutionId: null, loading: false, accounts: [], cards: [],
});

// RLS já limita aos espaços da pessoa; filtra pelo espaço atual pra bater com a tela.
const loadLinked = async (institutionId: string) => {
  if (linked.value.institutionId === institutionId && !linked.value.loading) return;
  linked.value = { institutionId, loading: true, accounts: [], cards: [] };
  try {
    const ws = workspaceStore.currentWorkspace?.id;
    let accQuery = supabase.from('accounts').select('id, name, type, archived').eq('institution_id', institutionId);
    let cardQuery = supabase.from('credit_cards').select('id, name, archived').eq('institution_id', institutionId);
    if (ws) {
      accQuery = accQuery.eq('workspace_id', ws);
      cardQuery = cardQuery.eq('workspace_id', ws);
    }
    const [acc, cards] = await Promise.all([accQuery.order('archived').order('name'), cardQuery.order('archived').order('name')]);
    if (acc.error) throw acc.error;
    if (cards.error) throw cards.error;
    linked.value = { institutionId, loading: false, accounts: (acc.data ?? []) as LinkedAccount[], cards: (cards.data ?? []) as LinkedCard[] };
  } catch (err) {
    console.error('Erro ao carregar contas vinculadas:', err);
    showError('Não foi possível carregar as contas vinculadas.');
    linked.value = { institutionId: null, loading: false, accounts: [], cards: [] };
  }
};

watch(
  [() => viewModal.value.show, () => viewModal.value.institution?.id, viewTab],
  ([show, id, tab]) => {
    if (show && id && tab === 'contas') void loadLinked(id as string);
  },
);

// Abre o modal certo com base na rota — cobre link direto (a lista já
// carregada ou ainda carregando, por isso reage a `institutions` também).
watch(
  [() => route.name, () => route.params.id, institutions],
  () => {
    if (route.name === 'InstitutionsNew') {
      viewModal.value = { show: false, institution: null };
      openCreateModal();
    } else if (route.name === 'InstitutionsEdit' && route.params.id) {
      const institution = institutions.value.find((i: any) => i.id === route.params.id);
      if (institution) {
        viewModal.value = { show: false, institution: null };
        openEditModal(institution);
      }
    } else if (route.name === 'InstitutionsView' && route.params.id) {
      const institution = institutions.value.find((i: any) => i.id === route.params.id);
      if (institution) viewModal.value = { show: true, institution };
    } else {
      viewModal.value = { show: false, institution: null };
    }
  },
  { immediate: true }
);

const saveInstitution = async () => {
  modal.value.loading = true;
  try {
    const slug = generateSlug(modal.value.form.name);
    const logoBase64 = svgToBase64(modal.value.form.svg);
    const codeDigits = modal.value.form.bank_code.replace(/\D/g, '');
    if (codeDigits.length > 3) {
      showError('Código do banco tem até 3 dígitos (ex.: 336).');
      return;
    }
    const bankCode = codeDigits ? codeDigits.padStart(3, '0') : null;

    if (modal.value.isEdit) {
      const { data, error } = await supabase
        .from('institutions')
        .update({
          name: modal.value.form.name,
          slug,
          logo_base64: logoBase64,
          bank_code: bankCode
        })
        .eq('id', modal.value.institutionId)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        showError('Você não tem permissão para editar esta instituição.');
        return;
      }
    } else {
      const { error } = await supabase
        .from('institutions')
        .insert({
          name: modal.value.form.name,
          slug,
          logo_base64: logoBase64,
          bank_code: bankCode,
          created_by: user.value?.id,
          workspace_id: workspaceStore.currentWorkspace?.id
        });

      if (error) throw error;
    }

    await fetchInstitutions();
    closeModal();
  } catch (err) {
    console.error('Erro ao salvar instituição:', err);
  } finally {
    modal.value.loading = false;
  }
};

const formatDate = (isoDate: string): string => {
  return new Date(isoDate).toLocaleDateString('pt-BR');
};

const openViewModal = (institution: { id: string }) => {
  void router.push(`/settings/institutions/${institution.id}/view`);
};

const closeViewModal = () => {
  viewModal.value = { show: false, institution: null };
  linked.value = { institutionId: null, loading: false, accounts: [], cards: [] };
  if (route.name === 'InstitutionsView') void router.push('/settings/institutions');
};

const confirmDelete = (institution: any) => {
  deleteModal.value = {
    show: true,
    loading: false,
    institution
  };
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.institution = null;
};

const deleteInstitution = async () => {
  if (!deleteModal.value.institution) return;

  deleteModal.value.loading = true;
  try {
    const { data, error } = await supabase
      .from('institutions')
      .delete()
      .eq('id', deleteModal.value.institution.id)
      .select();

    if (error) throw error;
    if (!data || data.length === 0) {
      showError('Você não tem permissão para excluir esta instituição.');
      return;
    }

    await fetchInstitutions();
    closeDeleteModal();
  } catch (err) {
    console.error('Erro ao excluir instituição:', err);
  } finally {
    deleteModal.value.loading = false;
  }
};

onMounted(() => {
  void fetchInstitutions();
});
</script>

<style scoped>
/* SVG colado pelo usuário costuma trazer width/height próprios no atributo,
   que sobrepõem o w-full/h-full do wrapper — força o <svg> real a respeitar
   a caixa de preview em vez de estourar. */
.svg-preview :deep(svg) {
  width: 100%;
  height: 100%;
}
</style>
