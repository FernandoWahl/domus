<template>
  <BaseModal
    :show="show"
    size="lg"
    z-index-class="z-[100010]"
    :footer-close="false"
    @close="$emit('close')"
  >
    <!-- Cabeçalho no padrão EntityDetailModal: ícone da categoria + título + subtítulo -->
    <template #header>
      <div v-if="transaction" class="flex items-center gap-3 min-w-0">
        <div class="w-11 h-11 rounded-full flex items-center justify-center shrink-0" :style="iconBgStyle">
          <VIcon v-if="transaction.categories?.icon_slug" :name="transaction.categories.icon_slug" class="w-5 h-5" :style="{ color: accentColor }" />
          <VIcon v-else-if="transaction.type === 'transfer'" name="fa-exchange-alt" class="w-5 h-5" :style="{ color: accentColor }" />
          <VIcon v-else name="fa-tag" class="w-5 h-5" :style="{ color: accentColor }" />
        </div>
        <div class="min-w-0">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90 truncate">
            {{ transaction.merchant_name || transaction.description || 'Sem descrição' }}
          </h3>
          <p class="text-xs text-gray-400 truncate">{{ headerSubtitle }}</p>
        </div>
      </div>
    </template>
    <template #headerActions>
      <button
        type="button"
        class="w-10 h-10 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
        aria-label="Fechar"
        @click="$emit('close')"
      >
        <VIcon name="md-close" class="w-5 h-5" />
      </button>
    </template>

    <template #subheader>
      <div class="flex items-center gap-1 border-b border-gray-100 dark:border-gray-800 overflow-x-auto">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          class="px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors"
          :class="activeTab === tab.key
            ? 'border-brand-500 text-brand-600 dark:text-brand-400'
            : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
          @click="activeTab = tab.key"
        >
          {{ tab.label }}<span v-if="tab.count !== undefined" class="ml-1 text-xs text-gray-400">({{ tab.count }})</span>
        </button>
      </div>
    </template>

    <div v-if="transaction" class="pt-4">
      <!-- ─── Detalhes ─── -->
      <div v-show="activeTab === 'details'" class="space-y-5">
        <div class="flex items-start justify-between gap-4">
          <div>
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">{{ transaction.installment_number ? 'Valor da parcela' : 'Valor' }}</p>
            <p class="text-3xl font-bold leading-tight" :class="amountColor">{{ formattedAmount }}</p>
            <p v-if="Number(transaction.fees)" class="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {{ formatBRL(Math.abs(Number(transaction.amount))) }} + {{ formatBRL(Math.abs(Number(transaction.fees))) }} de juros/multa
            </p>
          </div>
          <button
            type="button"
            :disabled="togglingDone"
            class="shrink-0 h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity disabled:opacity-50 disabled:cursor-wait"
            :class="transaction.done
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              : 'border-gray-300 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'"
            :title="transaction.done ? 'Clique para voltar como pendente' : 'Clique para efetivar hoje'"
            @click="toggleDone"
          >
            <VIcon :name="transaction.done ? 'md-check' : 'md-schedule'" class="w-3 h-3" />
            {{ transaction.done ? 'Efetivada' : 'Pendente' }}
          </button>
        </div>

        <!-- Transferência: fluxo saiu de → entrou em -->
        <div v-if="transaction.type === 'transfer'" class="space-y-2">
          <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3 space-y-1.5 min-w-0">
              <p class="text-[11px] text-gray-400 uppercase tracking-wider">Saiu de</p>
              <p class="text-sm font-medium text-gray-900 dark:text-white"><SourceLabel kind="account" :id="transferLegs.origin?.account_id" :fallback-name="transferLegs.origin?.accounts?.name" /></p>
              <p class="text-sm font-semibold text-red-500">−{{ formatBRL(Math.abs(Number(transaction.amount))) }}</p>
            </div>
            <svg class="w-5 h-5 text-brand-500" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-6-6 6 6-6 6" /></svg>
            <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3 space-y-1.5 min-w-0">
              <p class="text-[11px] text-gray-400 uppercase tracking-wider">Entrou em</p>
              <p class="text-sm font-medium text-gray-900 dark:text-white"><SourceLabel kind="account" :id="transferLegs.destination?.account_id" :fallback-name="transferLegs.destination?.accounts?.name" /></p>
              <p class="text-sm font-semibold text-emerald-500">+{{ formatBRL(Math.abs(Number(transaction.amount))) }}</p>
            </div>
          </div>
          <p v-if="siblingTransaction" class="text-xs text-gray-500 dark:text-gray-400">
            Você está vendo a {{ Number(transaction.amount) < 0 ? 'saída' : 'entrada' }}.
            <button type="button" class="text-brand-600 dark:text-brand-400 hover:underline" @click="switchToSibling">
              Abrir a {{ Number(transaction.amount) < 0 ? 'entrada' : 'saída' }}
            </button>
          </p>
        </div>

        <!-- Parcelamento -->
        <div v-if="transaction.installment_number && transaction.installment_total" class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3 space-y-2">
          <div class="flex items-baseline justify-between">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Parcelamento</p>
            <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ transaction.installment_number }} de {{ transaction.installment_total }}</span>
          </div>
          <div class="h-2 rounded bg-gray-200 dark:bg-gray-700 overflow-hidden">
            <div class="h-full rounded bg-brand-500" :style="{ width: `${Math.round((transaction.installment_number / transaction.installment_total) * 100)}%` }"></div>
          </div>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            <template v-if="remainingInstallments > 0">
              Faltam {{ remainingInstallments }} {{ remainingInstallments === 1 ? 'parcela' : 'parcelas' }} · {{ formatBRL(remainingInstallments * Math.abs(Number(transaction.amount))) }}
            </template>
            <template v-else>Última parcela</template>
          </p>
        </div>

        <!-- Datas e autor -->
        <div class="grid grid-cols-2 gap-2.5">
          <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Efetivação</p>
            <p class="text-sm font-medium text-gray-900 dark:text-white mt-1">{{ formatDay(transaction.date) }}</p>
          </div>
          <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Vencimento</p>
            <p class="text-sm font-medium text-gray-900 dark:text-white mt-1">{{ transaction.due_date ? formatDay(transaction.due_date) : '—' }}</p>
          </div>
          <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Lançada em</p>
            <p class="text-sm font-medium text-gray-900 dark:text-white mt-1">
              {{ formatLaunch(transaction.created_at).day }} <span class="text-gray-400">às {{ formatLaunch(transaction.created_at).time }}</span>
            </p>
          </div>
          <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3 min-w-0">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Criada por</p>
            <p class="text-sm font-medium text-gray-900 dark:text-white mt-1 min-w-0"><TransactionCreator :user-id="transaction.created_by" /></p>
          </div>
        </div>

        <!-- Origem (conta ou cartão + fatura) -->
        <div v-if="transaction.type !== 'transfer'" class="space-y-2">
          <p class="text-[11px] text-gray-400 uppercase tracking-wider">Origem</p>
          <div class="grid gap-2.5" :class="transaction.invoices ? 'grid-cols-1 sm:grid-cols-[1.4fr_1fr]' : 'grid-cols-1'">
            <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3 text-sm font-medium text-gray-900 dark:text-white min-w-0">
              <SourceLabel v-if="transaction.credit_card_id" kind="card" :id="transaction.credit_card_id" :fallback-name="transaction.credit_cards?.name" />
              <SourceLabel v-else kind="account" :id="transaction.account_id" :fallback-name="transaction.accounts?.name" />
            </div>
            <div v-if="transaction.invoices" class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3">
              <p class="text-[11px] text-gray-400 uppercase tracking-wider">Fatura</p>
              <p class="text-sm font-medium text-gray-900 dark:text-white mt-1 capitalize">
                {{ new Date(transaction.invoices.year, transaction.invoices.month - 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) }}
                <span class="ml-1 normal-case text-[11px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300">{{ invoiceStatusLabel(transaction.invoices.status) }}</span>
              </p>
            </div>
          </div>
        </div>

        <div v-if="transaction.transaction_tags?.length" class="space-y-2">
          <p class="text-[11px] text-gray-400 uppercase tracking-wider">Tags</p>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="tagRel in transaction.transaction_tags"
              :key="tagRel.tags.id"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 dark:bg-gray-800 text-xs text-gray-700 dark:text-gray-200"
            >
              <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: tagRel.tags.color || '#64748b' }"></span>
              {{ tagRel.tags.name }}
            </span>
          </div>
        </div>

        <div v-if="transaction.notes" class="space-y-2">
          <p class="text-[11px] text-gray-400 uppercase tracking-wider">Observações</p>
          <p class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3 text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line">{{ transaction.notes }}</p>
        </div>
      </div>

      <!-- ─── Comprovante ─── -->
      <div v-if="transaction.receipt_url" v-show="activeTab === 'receipt'" class="space-y-3">
        <a
          v-if="receiptSignedUrl && !isReceiptPdf"
          :href="receiptSignedUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="block rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800"
        >
          <img :src="receiptSignedUrl" alt="Comprovante" class="w-full max-h-[60vh] object-contain" />
        </a>
        <iframe
          v-else-if="receiptSignedUrl && isReceiptPdf"
          :src="receiptSignedUrl"
          title="Comprovante em PDF"
          class="w-full h-[60vh] rounded-xl border border-gray-200 dark:border-gray-700"
        ></iframe>
        <div v-else class="h-40 flex items-center justify-center text-sm text-gray-400 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
          Carregando comprovante...
        </div>
        <a v-if="receiptSignedUrl" :href="receiptSignedUrl" target="_blank" rel="noopener noreferrer" class="inline-flex text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline">
          Abrir em tela cheia
        </a>
      </div>

      <!-- ─── Parcelas ─── -->
      <div v-if="transaction.installment_group_id" v-show="activeTab === 'installments'" class="space-y-2">
        <div v-if="installmentsLoading" class="py-8 flex justify-center text-gray-400"><VIcon name="fa-spinner" class="w-5 h-5 animate-spin" /></div>
        <div
          v-for="inst in installments"
          v-else
          :key="inst.id"
          class="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm"
          :class="inst.id === transaction.id ? 'border-brand-500/60 bg-brand-500/5' : 'border-gray-200 dark:border-gray-800'"
        >
          <div class="min-w-0">
            <p class="font-medium text-gray-900 dark:text-white">Parcela {{ inst.installment_number }}/{{ inst.installment_total }}</p>
            <p class="text-xs text-gray-500 dark:text-gray-400">Vence {{ formatDay(inst.due_date || inst.date) }}</p>
          </div>
          <div class="text-right shrink-0">
            <p class="font-semibold text-gray-900 dark:text-white">{{ formatBRL(Math.abs(Number(inst.amount))) }}</p>
            <p class="text-xs" :class="inst.done ? 'text-emerald-500' : 'text-gray-400'">{{ inst.done ? 'Efetivada' : 'Pendente' }}</p>
          </div>
        </div>
      </div>

      <!-- ─── Sistema ─── -->
      <div v-show="activeTab === 'system'" class="space-y-4">
        <div v-if="transaction.type !== 'transfer'" class="space-y-2">
          <div class="flex items-center justify-between">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Comentário do Cato</p>
            <button
              v-if="insight && !insightLoading && hasOpenRouterKey !== false"
              type="button"
              class="text-xs text-brand-600 dark:text-brand-400 hover:underline"
              @click="requestInsight(true)"
            >
              Gerar de novo
            </button>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="w-8 h-8 shrink-0 rounded-full bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 flex items-center justify-center text-xs font-bold">C</span>
            <p v-if="insightLoading" class="flex-1 rounded-xl rounded-tl-sm bg-gray-100 dark:bg-gray-800 px-3 py-2.5 text-sm text-gray-400 inline-flex items-center gap-2">
              <VIcon name="fa-spinner" class="w-3.5 h-3.5 animate-spin" /> Cato analisando…
            </p>
            <p v-else-if="insight" class="flex-1 rounded-xl rounded-tl-sm bg-gray-100 dark:bg-gray-800 px-3 py-2.5 text-sm text-gray-700 dark:text-gray-200 leading-relaxed">{{ insight }}</p>
            <p v-else-if="hasOpenRouterKey === false" class="flex-1 rounded-xl rounded-tl-sm bg-gray-100 dark:bg-gray-800 px-3 py-2.5 text-sm text-gray-500 dark:text-gray-400">
              Configure a chave de IA para o Cato analisar suas transações.
              <RouterLink to="/settings/openrouter" class="text-brand-600 dark:text-brand-400 hover:underline">Configurar</RouterLink>
            </p>
            <p v-else class="flex-1 rounded-xl rounded-tl-sm bg-gray-100 dark:bg-gray-800 px-3 py-2.5 text-sm text-gray-400">
              {{ insightError || 'Sem análise ainda.' }}
            </p>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3 sm:col-span-2">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Descrição original</p>
            <p class="text-sm text-gray-900 dark:text-white mt-1 break-words">{{ transaction.original_description || 'Não registrada' }}</p>
          </div>
          <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Origem do lançamento</p>
            <p class="text-sm text-gray-900 dark:text-white mt-1">{{ SOURCE_LABELS[transaction.source] || 'Não registrada' }}</p>
          </div>
          <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Categorizada por</p>
            <p class="text-sm text-gray-900 dark:text-white mt-1">{{ categorySourceLabel }}</p>
          </div>
          <div v-if="transaction.subscription_id" class="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-3 sm:col-span-2">
            <p class="text-[11px] text-gray-400 uppercase tracking-wider">Assinatura</p>
            <RouterLink to="/subscriptions" class="inline-flex mt-1 text-sm text-brand-600 dark:text-brand-400 hover:underline">
              {{ subscriptionName || 'Assinatura recorrente' }} →
            </RouterLink>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <div v-if="readonly" class="flex justify-end">
        <Button v-if="transactionPath" variant="primary" size="sm" :on-click="goToTransaction">Abrir no extrato →</Button>
      </div>
      <div v-else class="flex flex-wrap items-center justify-between gap-3">
        <Button variant="danger" size="sm" icon="delete" :on-click="() => $emit('delete', transaction)">Excluir</Button>
        <div class="flex gap-3">
          <Button v-if="showDuplicate" variant="outline" size="sm" :on-click="() => $emit('duplicate', transaction)">Duplicar</Button>
          <Button v-if="transaction && !transaction.done" variant="outline" size="sm" :disabled="togglingDone" :on-click="toggleDone">Efetivar</Button>
          <Button variant="primary" size="sm" icon="edit" :on-click="() => $emit('edit', transaction)">Editar</Button>
        </div>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Detalhe da transação — layout no padrão EntityDetailModal (cabeçalho com
// ícone/título/subtítulo, abas e rodapé de ações), em BaseModal próprio porque
// o rodapé muda por contexto (somente leitura / Duplicar / Efetivar).
import { ref, computed, watch } from 'vue';
import { useRouter, RouterLink } from 'vue-router';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import TransactionCreator from '@/components/financial/TransactionCreator.vue';
import SourceLabel from '@/components/financial/SourceLabel.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';
import { formatBRL } from '@/utils/currency';
import { effectiveDayKey } from '@/utils/dateRange';

const router = useRouter();

const props = withDefaults(defineProps<{
  show: boolean;
  transaction: any | null;
  readonly?: boolean;
  // Mostra "Duplicar" no rodapé (a tela dona trata o evento `duplicate`).
  showDuplicate?: boolean;
}>(), {
  readonly: false,
  showDuplicate: false,
});

const emit = defineEmits<{
  close: [];
  edit: [tx: any];
  delete: [tx: any];
  duplicate: [tx: any];
  'toggle-done': [tx: any];
  'switch-transaction': [tx: any];
}>();

const { success: toastSuccess, error: toastError } = useToast();
const { hasOpenRouterKey } = storeToRefs(useWorkspaceStore());

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Manual (no app)',
  import: 'Importação de planilha',
  open_finance: 'Open Finance',
  cato: 'Cato (chat / Telegram)',
  subscription: 'Assinatura recorrente',
  system: 'Sistema (saldo inicial)',
};
const CATEGORY_SOURCE_LABELS: Record<string, string> = {
  manual: 'Você',
  ai: 'IA',
  import: 'Planilha importada',
  cato: 'Cato',
};
const TYPE_LABELS: Record<string, string> = { income: 'Receita', expense: 'Despesa', transfer: 'Transferência' };

// ─── Abas ──────────────────────────────────────────────────────────────────
const activeTab = ref('details');
const tabs = computed(() => {
  const tx = props.transaction;
  const list: { key: string; label: string; count?: number }[] = [{ key: 'details', label: 'Detalhes' }];
  if (tx?.receipt_url) list.push({ key: 'receipt', label: 'Comprovante', count: 1 });
  if (tx?.installment_group_id) list.push({ key: 'installments', label: 'Parcelas', count: tx.installment_total || undefined });
  list.push({ key: 'system', label: 'Sistema' });
  return list;
});
watch(() => [props.show, props.transaction?.id], () => { activeTab.value = 'details'; });

// ─── Cabeçalho / valores ──────────────────────────────────────────────────
const headerSubtitle = computed(() => {
  const tx = props.transaction;
  if (!tx) return '';
  const type = tx.type === 'transfer'
    ? 'Transferência entre contas'
    : `${TYPE_LABELS[tx.type] || 'Transação'}${tx.credit_card_id ? ' no cartão' : ''}`;
  return tx.categories?.name ? `${tx.categories.name} · ${type}` : type;
});

const accentColor = computed(() => {
  const tx = props.transaction;
  if (tx?.categories?.color) return tx.categories.color;
  if (tx?.type === 'income') return '#10b981';
  if (tx?.type === 'transfer') return '#6366f1';
  return '#ef4444';
});
const iconBgStyle = computed(() => ({ backgroundColor: `${accentColor.value}26` }));

const formattedAmount = computed(() => {
  const tx = props.transaction;
  if (!tx) return '';
  const amount = Math.abs(Number(tx.amount) || 0);
  const fees = Math.abs(Number(tx.fees) || 0);
  if (tx.type === 'expense') return `−${formatBRL(amount + fees)}`;
  if (tx.type === 'income') return `+${formatBRL(amount - fees)}`;
  return formatBRL(amount);
});

const amountColor = computed(() => {
  const tx = props.transaction;
  if (tx?.type === 'expense') return 'text-red-500';
  if (tx?.type === 'income') return 'text-emerald-500';
  return 'text-gray-900 dark:text-white';
});

const remainingInstallments = computed(() => {
  const tx = props.transaction;
  if (!tx?.installment_total || !tx?.installment_number) return 0;
  return Math.max(0, tx.installment_total - tx.installment_number);
});

const categorySourceLabel = computed(() => {
  const tx = props.transaction;
  if (!tx?.category_id) return 'Sem categoria';
  return CATEGORY_SOURCE_LABELS[tx.category_source] || 'Não registrado';
});

const invoiceStatusLabel = (status: string) => ({ open: 'aberta', closed: 'fechada', paid: 'paga' } as Record<string, string>)[status] || status;

// Efetivação/vencimento são dia puro (00:00 UTC) — lê o prefixo YYYY-MM-DD.
const formatDay = (value: string | null | undefined) => {
  if (!value) return '—';
  const [y, m, d] = effectiveDayKey(value).split('-');
  return `${d}/${m}/${y}`;
};
const formatLaunch = (value: string | null | undefined) => {
  if (!value) return { day: '—', time: '—' };
  const d = new Date(value);
  return {
    day: d.toLocaleDateString('pt-BR'),
    time: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
  };
};

// ─── Transferência: outra perna ───────────────────────────────────────────
// Busca direto no banco (a lista do pai pode estar filtrada e não ter a irmã).
const siblingTransaction = ref<any>(null);
const fetchSibling = async () => {
  siblingTransaction.value = null;
  const tx = props.transaction;
  if (!tx?.id || tx.type !== 'transfer') return;
  try {
    const { data: transfer, error: transferErr } = await supabase
      .from('transfers')
      .select('origin_transaction_id, destination_transaction_id')
      .or(`origin_transaction_id.eq.${tx.id},destination_transaction_id.eq.${tx.id}`)
      .maybeSingle();
    if (transferErr || !transfer) return;
    const partnerId = transfer.origin_transaction_id === tx.id ? transfer.destination_transaction_id : transfer.origin_transaction_id;
    const { data: partner, error: partnerErr } = await supabase
      .from('transactions')
      .select(`
        *,
        categories (id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (id, name),
        credit_cards (id, name, brand, last_4_digits),
        invoices (id, month, year, status),
        transaction_tags ( tags (id, name, color) )
      `)
      .eq('id', partnerId)
      .maybeSingle();
    if (partnerErr) throw partnerErr;
    siblingTransaction.value = partner;
  } catch (err) {
    console.error('Erro ao buscar a outra perna da transferência:', err);
  }
};
watch(() => props.transaction?.id, fetchSibling, { immediate: true });

const transferLegs = computed(() => {
  const tx = props.transaction;
  const sibling = siblingTransaction.value;
  if (!tx || tx.type !== 'transfer') return { origin: null, destination: null };
  return Number(tx.amount) < 0 ? { origin: tx, destination: sibling } : { origin: sibling, destination: tx };
});

const switchToSibling = () => {
  if (siblingTransaction.value) emit('switch-transaction', siblingTransaction.value);
};

// ─── Comprovante (bucket privado → URL assinada) ──────────────────────────
const receiptSignedUrl = ref<string | null>(null);
const isReceiptPdf = computed(() => !!props.transaction?.receipt_url?.toLowerCase().endsWith('.pdf'));
const fetchReceiptUrl = async () => {
  receiptSignedUrl.value = null;
  const path = props.transaction?.receipt_url;
  if (!path) return;
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 300);
  if (error || !data) {
    toastError('Não foi possível carregar o comprovante.');
    return;
  }
  receiptSignedUrl.value = data.signedUrl;
};
watch(() => props.transaction?.receipt_url, fetchReceiptUrl, { immediate: true });

// ─── Parcelas do grupo ────────────────────────────────────────────────────
interface InstallmentRow { id: string; installment_number: number; installment_total: number; amount: number; date: string; due_date: string | null; done: boolean }
const installments = ref<InstallmentRow[]>([]);
const installmentsLoading = ref(false);
const fetchInstallments = async () => {
  installments.value = [];
  const groupId = props.transaction?.installment_group_id;
  if (!groupId) return;
  installmentsLoading.value = true;
  try {
    const { data, error } = await supabase
      .from('transactions')
      .select('id, installment_number, installment_total, amount, date, due_date, done')
      .eq('installment_group_id', groupId)
      .order('installment_number', { ascending: true });
    if (error) throw error;
    installments.value = (data || []) as InstallmentRow[];
  } catch (err) {
    console.error('Erro ao buscar parcelas:', err);
  } finally {
    installmentsLoading.value = false;
  }
};
watch(() => props.transaction?.installment_group_id, fetchInstallments, { immediate: true });

// ─── Assinatura ───────────────────────────────────────────────────────────
const subscriptionName = ref<string | null>(null);
watch(() => props.transaction?.subscription_id, async (id) => {
  subscriptionName.value = null;
  if (!id) return;
  const { data } = await supabase.from('subscriptions').select('name').eq('id', id).maybeSingle();
  subscriptionName.value = data?.name ?? null;
}, { immediate: true });

// ─── Comentário do Cato: gerado 1x ao abrir o detalhe e guardado ─────────
const insight = ref<string | null>(null);
const insightLoading = ref(false);
const insightError = ref<string | null>(null);
// Evita disparar 2x para a mesma transação na mesma sessão (reabrir o modal
// antes da resposta chegar, trocar de aba etc).
const requestedInsights = new Set<string>();

const requestInsight = async (force = false) => {
  const tx = props.transaction;
  if (!tx?.id || tx.type === 'transfer' || hasOpenRouterKey.value === false) return;
  if (!force && (tx.cato_comment || requestedInsights.has(tx.id))) return;
  requestedInsights.add(tx.id);
  insightLoading.value = true;
  insightError.value = null;
  try {
    const result = await callEdgeFunction<{ comment: string | null; openrouterConfigured?: boolean }>(
      'transaction-insight',
      { transactionId: tx.id, force },
    );
    if (result.openrouterConfigured === false) hasOpenRouterKey.value = false;
    if (result.comment) {
      // Mesmo objeto da linha na lista do pai → reabrir já mostra sem chamar de novo.
      tx.cato_comment = result.comment;
      if (props.transaction?.id === tx.id) insight.value = result.comment;
    }
  } catch (err) {
    insightError.value = 'Não foi possível gerar a análise agora.';
    requestedInsights.delete(tx.id);
    console.error('Erro ao gerar análise da transação:', err);
  } finally {
    insightLoading.value = false;
  }
};

watch(
  () => [props.show, props.transaction?.id] as const,
  ([isShown]) => {
    insight.value = props.transaction?.cato_comment ?? null;
    insightError.value = null;
    if (isShown) requestInsight();
  },
  { immediate: true },
);

// ─── Efetivar / voltar a pendente ─────────────────────────────────────────
// Muta o objeto da prop (é a mesma referência da linha na lista do pai), então
// a lista atualiza por reatividade; marcar como efetivada usa o dia do clique.
const togglingDone = ref(false);
const toggleDone = async () => {
  const tx = props.transaction;
  if (!tx?.id || togglingDone.value) return;
  togglingDone.value = true;
  try {
    const newDone = !tx.done;
    const payload: Record<string, any> = { done: newDone };
    if (newDone) payload.date = new Date().toISOString();
    const { error } = await supabase.from('transactions').update(payload).eq('id', tx.id);
    if (error) throw error;
    tx.done = newDone;
    if (newDone) tx.date = payload.date;
    toastSuccess(newDone ? 'Transação efetivada hoje.' : 'Transação voltou a ficar pendente.');
    emit('toggle-done', tx);
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível atualizar o status da transação.');
  } finally {
    togglingDone.value = false;
  }
};

// ─── Abrir no extrato (modo somente leitura) ──────────────────────────────
const transactionPath = computed(() => {
  const tx = props.transaction;
  if (!tx?.id) return null;
  if (tx.credit_card_id) return `/credit-cards/${tx.credit_card_id}/statement/${tx.id}`;
  if (!tx.type) return null;
  return `/transactions/${tx.type}/${tx.id}`;
});
const goToTransaction = () => {
  if (transactionPath.value) router.push(transactionPath.value);
};
</script>
