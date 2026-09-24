<template>
  <div
    v-if="show"
    class="fixed inset-0 flex items-stretch justify-center sm:items-center sm:overflow-y-auto z-[100010]"
    style="--mobile-modal-top: calc(env(safe-area-inset-top, 0px) + 70px)"
  >
    <!-- Backdrop — no mobile começa abaixo do appbar, pra não cobri-lo -->
    <div
      class="fixed inset-x-0 bottom-0 top-[var(--mobile-modal-top)] sm:top-0 bg-black/70 backdrop-blur-sm"
      @click="$emit('close')"
    ></div>
    <!-- Faixa do appbar — fica visível, mas precisa bloquear clique (sem
         isso o appbar por trás continua interativo com o modal aberto). -->
    <div
      class="fixed inset-x-0 top-0 h-[var(--mobile-modal-top)] sm:hidden"
      @click="$emit('close')"
    ></div>

    <!-- Modal Content — full page abaixo de sm (começando após o appbar), cartão centralizado a partir dali -->
    <div
      class="relative w-full rounded-none border-0 mt-[var(--mobile-modal-top)] h-[calc(100dvh-var(--mobile-modal-top))] sm:mt-0 sm:w-full sm:max-w-xl sm:h-auto sm:max-h-[90vh] sm:rounded-2xl sm:border flex flex-col overflow-y-auto bg-white p-4 sm:p-6 shadow-xl dark:bg-gray-900 border-gray-200 dark:border-gray-800 z-10"
      style="padding-bottom: max(env(safe-area-inset-bottom, 0px), 1rem)"
      @click.stop
    >
      <!-- Header -->
      <div class="flex flex-col items-center mb-6 pt-2">
        <div class="w-16 h-16 rounded-full flex items-center justify-center shadow-sm mb-4" :style="iconStyle">
          <VIcon v-if="transaction?.categories?.icon_slug" :name="transaction.categories.icon_slug" class="w-8 h-8 text-white" />
          <svg v-else class="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h3
          v-if="transaction?.categories?.name || transaction?.type !== 'transfer'"
          class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-1"
        >
          {{ transaction?.categories?.name || 'Sem categoria' }}
        </h3>
        <h2 class="text-2xl font-bold text-gray-900 dark:text-white text-center leading-tight mb-1">
          {{ transaction?.merchant_name || transaction?.description || 'Sem descrição' }}
        </h2>
        <div class="text-3xl font-bold mt-2 text-center" :class="amountColor">
          {{ formattedAmount }}
          <div v-if="transaction?.fees" class="text-xs text-red-500 font-medium mt-1">
            + {{ new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(transaction.fees) }} de encargos
          </div>
        </div>
      </div>

      <!-- Details List -->
      <div class="border-t border-gray-100 dark:border-gray-700 py-4 space-y-4 flex-1 overflow-y-auto custom-scrollbar">
        <!-- Section: Basic Info -->
        <div class="space-y-3">
          <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Informações Gerais</h4>

          <div class="flex justify-between items-center">
            <span class="text-sm text-gray-500">Data Efetiva</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white">{{ formatDateHeader(transaction?.date || '') }}</span>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.due_date">
            <span class="text-sm text-gray-500">Vencimento</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white">{{ formatDateHeader(transaction.due_date) }}</span>
          </div>

          <div class="flex justify-between items-center">
            <span class="text-sm text-gray-500">Efetivada</span>
            <button
              type="button"
              @click="toggleDone"
              :disabled="togglingDone"
              class="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider transition-opacity disabled:opacity-50 disabled:cursor-wait"
              :class="transaction?.done ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 hover:bg-green-200 dark:hover:bg-green-900/40' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'"
              :title="transaction?.done ? 'Clique pra voltar como pendente' : 'Clique pra efetivar hoje'"
            >
              {{ transaction?.done ? 'Sim' : 'Não' }}
            </button>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.merchant_name">
            <span class="text-sm text-gray-500">Descrição</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white truncate max-w-[200px]">{{ transaction.merchant_name }}</span>
          </div>

          <div class="flex justify-between items-center gap-3" v-if="transaction">
            <span class="text-sm text-gray-500 shrink-0">Criada por</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white min-w-0"><TransactionCreator :user-id="transaction.created_by" /></span>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.created_at">
            <span class="text-sm text-gray-500">Lançada em</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white">
              {{ new Date(transaction.created_at).toLocaleDateString('pt-BR') }}
              <span class="text-xs text-gray-400">{{ new Date(transaction.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }}</span>
            </span>
          </div>
        </div>

        <!-- Section: Source (Account or Credit Card) -->
        <div class="space-y-3 pt-2">
          <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Origem</h4>

          <div class="flex justify-between items-center" v-if="transaction?.accounts">
            <span class="text-sm text-gray-500">Conta</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"></path></svg>
              {{ transaction.accounts.name }}
            </span>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.credit_cards">
            <span class="text-sm text-gray-500">Cartão de Crédito</span>
            <div class="flex items-center gap-2">
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ transaction.credit_cards.name }}</span>
              <span v-if="transaction.credit_cards.last_4_digits" class="text-xs text-gray-400 font-mono bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">
                •••• {{ transaction.credit_cards.last_4_digits }}
              </span>
            </div>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.invoices">
            <span class="text-sm text-gray-500">Fatura</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white capitalize">
              {{ new Date(transaction.invoices.year, transaction.invoices.month - 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) }}
            </span>
          </div>
        </div>

        <!-- Section: Sibling transfer leg -->
        <div class="space-y-3 pt-2" v-if="transaction?.type === 'transfer' && siblingTransaction">
          <div class="flex justify-between items-center">
            <span class="text-sm text-gray-500">{{ transaction.amount < 0 ? 'Conta de destino' : 'Conta de origem' }}</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white">{{ siblingTransaction.accounts?.name || '—' }}</span>
          </div>

          <button
            type="button"
            @click="switchToSibling"
            class="w-full flex items-center justify-center gap-2 text-sm font-medium text-brand-600 hover:text-brand-700 border border-brand-200 dark:border-brand-900/40 rounded-lg py-2 hover:bg-brand-50 dark:hover:bg-brand-900/10 transition-colors"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4M16 17H4m0 0l4 4m-4-4l4-4" /></svg>
            Ver a outra ponta da transferência
          </button>
        </div>

        <!-- Section: Installments -->
        <div class="space-y-3 pt-2" v-if="transaction?.installment_number">
          <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Parcelamento</h4>
          <div class="flex justify-between items-center">
            <span class="text-sm text-gray-500">Parcela</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white">{{ transaction.installment_number }} de {{ transaction.installment_total || '?' }}</span>
          </div>
        </div>

        <!-- Section: AI & Metadata -->
        <div v-if="hasSystemDetails" class="space-y-3 pt-2">
          <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Detalhes do Sistema</h4>

          <div class="flex justify-between items-center" v-if="transaction?.search_text">
            <span class="text-sm text-gray-500">Identificação (IA)</span>
            <span class="text-xs text-gray-600 dark:text-gray-400 italic truncate max-w-[200px]" :title="transaction.search_text">"{{ transaction.search_text }}"</span>
          </div>
          <div class="flex flex-col gap-1" v-if="transaction?.cato_comment">
            <span class="text-sm text-gray-500">Comentário do Cato</span>
            <div class="bg-gray-50 dark:bg-gray-800 p-2 rounded-lg text-sm text-gray-700 dark:text-gray-300 italic border-l-2 border-brand-500">"{{ transaction.cato_comment }}"</div>
          </div>

          <div class="flex flex-col gap-1" v-if="transaction?.notes">
            <span class="text-sm text-gray-500">Observações</span>
            <div class="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg text-sm text-gray-700 dark:text-gray-300">{{ transaction.notes }}</div>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.subscription_id">
            <span class="text-sm text-gray-500">Assinatura</span>
            <span class="text-xs font-mono bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 px-2 py-1 rounded">Recorrente</span>
          </div>

          <div class="flex flex-col gap-1" v-if="transaction?.transaction_tags && transaction.transaction_tags.length">
            <span class="text-sm text-gray-500">Tags</span>
            <div class="flex flex-wrap gap-1">
              <span
                v-for="tagRel in transaction.transaction_tags"
                :key="tagRel.tags.id"
                class="px-2 py-0.5 rounded text-xs font-medium text-white shadow-sm"
                :style="{ backgroundColor: tagRel.tags.color || '#64748b' }"
              >
                #{{ tagRel.tags.name }}
              </span>
            </div>
          </div>
        </div>

        <!-- Section: Receipt image -->
        <div class="space-y-2 pt-2" v-if="transaction?.receipt_url">
          <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Comprovante</h4>
          <a
            v-if="receiptSignedUrl && !isReceiptPdf"
            :href="receiptSignedUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="block rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800"
          >
            <img :src="receiptSignedUrl" alt="Comprovante" class="w-full max-h-80 object-contain" />
          </a>
          <iframe
            v-else-if="receiptSignedUrl && isReceiptPdf"
            :src="receiptSignedUrl"
            class="w-full h-80 rounded-lg border border-gray-200 dark:border-gray-700"
          ></iframe>
          <div v-else class="h-40 flex items-center justify-center text-sm text-gray-400 rounded-lg border border-dashed border-gray-200 dark:border-gray-700">
            Carregando comprovante...
          </div>
        </div>
      </div>

      <!-- Footer Actions -->
      <div v-if="readonly && transactionPath" class="mt-6">
        <Button variant="primary" class="w-full justify-center" :on-click="goToTransaction">
          <svg class="mr-2 w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
          </svg>
          Ir para a transação
        </Button>
      </div>

      <div v-if="!readonly" class="mt-6 flex gap-3">
        <Button variant="outline" class="w-full justify-center" @click="$emit('edit', transaction)">
          <VIcon name="md-edit" class="mr-2 w-4 h-4" />
          Editar
        </Button>
        <Button variant="danger" class="w-full justify-center" @click="$emit('delete', transaction)">
          <VIcon name="md-delete" class="mr-2 w-4 h-4" />
          Excluir
        </Button>
      </div>

      <!-- Fechar — nem "Ir pra transação" nem "Editar/Excluir" fecham o modal -->
      <Button variant="outline" icon="cancel" class="w-full justify-center mt-3" @click="$emit('close')">Fechar</Button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, toRef } from 'vue';
import { useRouter } from 'vue-router';
import Button from '@/components/ui/Button.vue';
import TransactionCreator from '@/components/financial/TransactionCreator.vue';
import { supabase } from '@/lib/supabase';
import { useScrollLock } from '@/composables/useScrollLock';
import { useToast } from '@/composables/useToast';

const router = useRouter();

const props = withDefaults(defineProps<{
  show: boolean;
  transaction: any | null;
  readonly?: boolean;
}>(), {
  readonly: false,
});

const emit = defineEmits<{ close: []; edit: [tx: any]; delete: [tx: any]; 'toggle-done': [tx: any]; 'switch-transaction': [tx: any] }>();

useScrollLock(toRef(props, 'show'));

const { success: toastSuccess, error: toastError } = useToast();

// Busca a outra perna da transferência direto no banco (não depende da
// lista carregada pelo pai, que pode estar filtrada por conta/categoria e
// não conter a perna irmã).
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
    console.error('Erro ao buscar transação irmã:', err);
  }
};
watch(() => props.transaction?.id, fetchSibling, { immediate: true });

// Bucket "receipts" é privado — precisa de signed URL gerada na hora de
// abrir o modal, não dá pra usar o path guardado como src fixo. TTL de 5min
// cobre o tempo que a pessoa fica olhando o modal (bem mais que os 60s de
// antes, que eram só pra um clique único de "abrir em nova aba").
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

const switchToSibling = () => {
  if (!siblingTransaction.value) return;
  emit('switch-transaction', siblingTransaction.value);
};

// Efetivar/voltar pra pendente direto na tela de detalhe — marcar como
// efetivada seta a data de efetivação pro dia do clique (pedido explícito);
// voltar pra pendente não mexe na data. Muta o objeto da prop em vez de só
// emitir: em Transactions.vue/Statement.vue é a MESMA referência da linha na
// lista (selectedTransaction = transactions.value.find(...)), então a linha
// na lista já atualiza sozinha por reatividade.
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

const formattedAmount = computed(() => {
  if (!props.transaction) return '';
  let value = Math.abs(Number(props.transaction.amount));
  const fees = Number(props.transaction.fees || 0);
  if (props.transaction.type === 'expense') value += fees;
  else if (props.transaction.type === 'income') value -= fees;
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
});

const amountColor = computed(() => {
  const tx = props.transaction;
  if (!tx) return 'text-gray-500';
  if (tx.type === 'expense') return 'text-red-500';
  if (tx.type === 'income') return 'text-green-500';
  if (tx.type === 'transfer') return tx.amount < 0 ? 'text-red-500' : 'text-green-500';
  return 'text-gray-500';
});

const iconStyle = computed(() => {
  const tx = props.transaction;
  if (tx?.categories?.color) return { backgroundColor: tx.categories.color };
  if (tx?.type === 'income') return { backgroundColor: '#10B981' };
  if (tx?.type === 'expense') return { backgroundColor: '#EF4444' };
  if (tx?.type === 'transfer') return tx.amount < 0 ? { backgroundColor: 'rgb(245, 158, 11)' } : { backgroundColor: '#3B82F6' };
  return { backgroundColor: '#9CA3AF' };
});

// URL própria da transação — despesa/receita/transferência de conta usa
// /transactions/<tipo>/:id; se tiver cartão, é lançamento de fatura e mora
// no extrato do cartão (/credit-cards/:cardId/statement/:txId).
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

const hasSystemDetails = computed(() => {
  const tx = props.transaction;
  if (!tx) return false;
  return !!(tx.search_text || tx.cato_comment || tx.notes || tx.subscription_id || (tx.transaction_tags && tx.transaction_tags.length));
});

const formatDateHeader = (dateStr: string) => {
  if (!dateStr) return '';
  let cleanDate = dateStr;
  if (dateStr.includes('T')) {
    const d = new Date(dateStr);
    cleanDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const date = new Date(cleanDate + 'T12:00:00');
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const day = date.getDate();
  const month = date.toLocaleDateString('pt-BR', { month: 'long' });
  const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${weekdayCap}, ${day} de ${month}`;
};
</script>
