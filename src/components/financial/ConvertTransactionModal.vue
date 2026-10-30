<template>
  <Teleport to="body">
    <CardTransactionModal
      v-if="mounted.card"
      :is-open="openAs === 'card'"
      :transaction-to-edit="openAs === 'card' && transaction ? transaction : undefined"
      :initial-type="transaction?.type === 'income' ? 'income' : 'expense'"
      convert
      @close="emit('close')"
      @save="emit('save')"
    />
    <TransactionModal
      v-if="mounted.account"
      :is-open="openAs === 'account'"
      :transaction-to-edit="openAs === 'account' && transaction ? transaction : undefined"
      :initial-type="transaction?.type === 'income' ? 'income' : 'expense'"
      :allowed-methods="['account']"
      convert
      @close="emit('close')"
      @save="emit('save')"
    />
  </Teleport>
</template>

<script setup lang="ts">
// Mover lançamento entre conta e cartão: abre o modal do lado de destino já
// preenchido com o lançamento, pro usuário revisar antes de salvar. Os modais
// só montam no primeiro uso (cada um carrega categorias, contas e cartões).
import { nextTick, reactive, ref, watch } from 'vue';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { canLeaveInvoice, conversionTarget, type ConversionTarget, type ConvertibleTx } from '@/utils/paymentMethodConversion';

const props = defineProps<{
  // Lançamento a mover; null fecha.
  transaction: (ConvertibleTx & { id: string; invoice_id?: string | null }) | null;
}>();

const emit = defineEmits<{ close: []; save: [] }>();

const { error: toastError } = useToast();
const mounted = reactive({ card: false, account: false });
const openAs = ref<ConversionTarget | null>(null);

const INVOICE_STATUS_LABEL: Record<string, string> = { closed: 'fechada', paid: 'paga' };

// Sair do cartão: a fatura precisa estar aberta (fechada/paga já foi cobrada).
const invoiceBlocksLeaving = async (invoiceId: string | null): Promise<string | null> => {
  if (!invoiceId) return null;
  const { data, error } = await supabase.from('invoices').select('status').eq('id', invoiceId).maybeSingle();
  if (error) throw error;
  if (canLeaveInvoice(data?.status)) return null;
  return INVOICE_STATUS_LABEL[data?.status as string] ?? data?.status ?? 'fechada';
};

watch(() => props.transaction, async (tx) => {
  openAs.value = null;
  const target = conversionTarget(tx);
  if (!tx) return;
  if (!target) {
    toastError('Este lançamento não pode ser movido entre conta e cartão.');
    emit('close');
    return;
  }
  try {
    if (target === 'account') {
      const status = await invoiceBlocksLeaving(tx.invoice_id ?? null);
      if (status) {
        toastError(`A fatura deste lançamento já está ${status}. Não dá pra tirar a compra dela.`);
        emit('close');
        return;
      }
    }
  } catch (err: unknown) {
    console.error('Erro ao conferir a fatura:', err);
    toastError('Não foi possível conferir a fatura do lançamento.');
    emit('close');
    return;
  }
  if (props.transaction !== tx) return; // trocou no meio
  // Monta o modal (1ª vez) antes de abrir, pra ele ver a troca de is-open.
  mounted[target] = true;
  await nextTick();
  openAs.value = target;
});
</script>
