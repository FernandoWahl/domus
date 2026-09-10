<template>
  <div v-if="show" class="fixed inset-0 flex items-center justify-center overflow-y-auto z-[100010]">
    <!-- Backdrop -->
    <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" @click="$emit('close')"></div>

    <!-- Modal Content -->
    <div class="relative w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-900 border border-gray-200 dark:border-gray-800 z-10" @click.stop>
      <!-- Close Button -->
      <button class="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" @click="$emit('close')">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
      </button>

      <!-- Header -->
      <div class="flex flex-col items-center mb-6 pt-2">
        <div class="w-16 h-16 rounded-full flex items-center justify-center shadow-sm mb-4" :style="iconStyle">
          <VIcon v-if="transaction?.categories?.icon_slug" :name="transaction.categories.icon_slug" class="w-8 h-8 text-white" />
          <svg v-else class="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h3 class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-1">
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
            <span
              class="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider"
              :class="transaction?.done ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400'"
            >
              {{ transaction?.done ? 'Sim' : 'Não' }}
            </span>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.merchant_name">
            <span class="text-sm text-gray-500">Descrição</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white truncate max-w-[200px]">{{ transaction.merchant_name }}</span>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.receipt_url">
            <span class="text-sm text-gray-500">Comprovante</span>
            <button type="button" @click="viewReceipt(transaction.receipt_url)" class="text-sm font-medium text-brand-600 hover:text-brand-700 hover:underline">
              Visualizar Recibo
            </button>
          </div>

          <div class="flex justify-between items-center" v-if="transaction?.created_at">
            <span class="text-sm text-gray-500">Criado em</span>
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
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';

const router = useRouter();

const props = withDefaults(defineProps<{
  show: boolean;
  transaction: any | null;
  readonly?: boolean;
}>(), {
  readonly: false,
});

defineEmits<{ close: []; edit: [tx: any]; delete: [tx: any] }>();

const { error: toastError } = useToast();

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

// Bucket "receipts" é privado — precisa de signed URL gerada na hora do
// clique, não dá pra usar o path guardado como href fixo.
const viewReceipt = async (path: string) => {
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 60);
  if (error || !data) {
    toastError('Não foi possível abrir o recibo.');
    return;
  }
  window.open(data.signedUrl, '_blank');
};
</script>
