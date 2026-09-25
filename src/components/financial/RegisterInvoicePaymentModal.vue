<template>
  <BaseModal :show="show" size="sm" title="Registrar Pagamento" @close="$emit('close')" :footer-close="false" :full-screen-on-mobile="false">

        <!-- Passo 1: Quanto pagar -->
        <div v-if="step === 1">
          <div class="flex items-center gap-2 mb-4">
            <span class="w-2.5 h-2.5 rounded-full bg-brand-500 shrink-0"></span>
            <p class="font-medium text-gray-900 dark:text-white">{{ card?.name }}</p>
          </div>

          <label class="block text-sm text-gray-500 dark:text-gray-400 mb-2 text-center">Quanto você quer pagar?</label>
          <div class="flex items-center justify-center gap-2 mb-5 pb-2 border-b-2 border-gray-200 dark:border-gray-700">
            <span class="text-gray-400 dark:text-gray-500 text-xl">R$</span>
            <input
              type="text"
              inputmode="numeric"
              :value="formattedAmount"
              @input="handleAmountInput"
              class="w-40 text-center border-0 text-3xl font-bold focus:ring-0 bg-transparent dark:text-white p-0"
            />
          </div>

          <div class="space-y-2 mb-5 text-sm">
            <div class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">Vencimento</span>
              <span class="text-gray-900 dark:text-white">{{ formatDate(invoice?.due_date) }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">Fatura</span>
              <span class="text-gray-900 dark:text-white">{{ formatCurrency(invoice?.total_amount || 0) }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">Restante da fatura</span>
              <span class="font-medium" :class="restante < 0 ? 'text-green-600' : 'text-gray-900 dark:text-white'">{{ formatCurrency(restante) }}</span>
            </div>
          </div>

        </div>

        <!-- Passo 2: Detalhes do pagamento -->
        <div v-else>
          <div class="flex items-center gap-2 mb-4">
            <span class="w-2.5 h-2.5 rounded-full bg-brand-500 shrink-0"></span>
            <p class="font-medium text-gray-900 dark:text-white">{{ card?.name }}</p>
          </div>
          <p class="text-sm text-gray-500 dark:text-gray-400 mb-1">Você está pagando</p>
          <p class="text-2xl font-bold text-gray-900 dark:text-white mb-4">{{ formatCurrency(amount) }}</p>

          <div v-if="showRollCheckbox" class="flex items-center gap-2 mb-4">
            <input id="roll-remainder" type="checkbox" v-model="rollRemainder" class="rounded border-gray-300 text-brand-500 focus:ring-brand-500" />
            <label for="roll-remainder" class="text-sm text-gray-700 dark:text-gray-300">Valor restante na próxima fatura ({{ formatCurrency(restante) }})</label>
          </div>

          <div class="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Data pagamento</label>
              <DateInput v-model="date" />
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Encargos</label>
              <CurrencyInput v-model="fees" />
            </div>
          </div>

          <div class="mb-3">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Observações</label>
            <input v-model="notes" type="text" placeholder="Observações e hashtags" class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white" />
          </div>

          <div class="mb-2">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Conta</label>
            <AccountPicker v-model="accountId" :accounts="accounts" />
          </div>
          <div class="flex items-center gap-2 mb-4">
            <input id="keep-account" type="checkbox" v-model="keepAccount" class="rounded border-gray-300 text-brand-500 focus:ring-brand-500" />
            <label for="keep-account" class="text-sm text-gray-700 dark:text-gray-300">Manter essa conta pra essa fatura</label>
          </div>

        </div>

        <template #footer>
          <div class="flex items-center justify-between gap-3">
            <button type="button" @click="goToInstallmentPlan" class="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 hover:underline"><ActionIcon name="pay" size="sm" />Parcelar fatura</button>
            <div v-if="step === 1" class="flex gap-2">
              <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
              <Button variant="primary" size="sm" :disabled="!amount || amount <= 0" :on-click="() => (step = 2)" icon="next">Continuar</Button>
            </div>
            <div v-else class="flex gap-2">
              <Button variant="outline" size="sm" :disabled="loading" :on-click="() => (step = 1)" icon="back">Voltar</Button>
              <Button variant="primary" size="sm" :disabled="loading || !accountId" :on-click="handlePay">
                {{ loading ? 'Pagando...' : 'Pagar' }}
              </Button>
            </div>
          </div>
        </template>
  </BaseModal>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { ref, computed, watch } from 'vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { useToast } from '@/composables/useToast';
import BaseModal from '@/components/ui/BaseModal.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import DateInput from '@/components/ui/DateInput.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';

const props = defineProps<{
  show: boolean;
  card: any;
  invoice: any;
}>();

const emit = defineEmits<{
  close: [];
  save: [];
  parcelar: [];
}>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const step = ref<1 | 2>(1);
const amount = ref(0);
const date = ref('');
const fees = ref(0);
const notes = ref('');
const accountId = ref<string | null>('');
const keepAccount = ref(false);
const rollRemainder = ref(false);
const accounts = ref<{ id: string; name: string; institutions?: { logo_base64?: string | null } | null }[]>([]);
const loading = ref(false);

const restante = computed(() => Math.round(((props.invoice?.total_amount || 0) - (amount.value || 0)) * 100) / 100);
const showRollCheckbox = computed(() => props.invoice?.status === 'closed' && restante.value > 0.005);

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
const formatDate = (dateString: string | null | undefined) => (dateString ? new Date(dateString).toLocaleDateString('pt-BR') : '—');

// Máscara de milhar/decimal (mesmo padrão de TransactionModal.vue) — sem
// isso o input plano expõe o float cru do banco (ex.: 1558.3399999999997).
const formattedAmount = computed(() => (amount.value ? new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(amount.value) : ''));
const handleAmountInput = (e: Event) => {
  const input = e.target as HTMLInputElement;
  const numbers = input.value.replace(/\D/g, '');
  amount.value = numbers ? parseInt(numbers, 10) / 100 : 0;
  if (input.value !== formattedAmount.value) input.value = formattedAmount.value;
};

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase
    .from('accounts')
    .select('id, name, institutions(logo_base64)')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('archived', false)
    .order('name');
  accounts.value = (data || []).map((a: any) => ({ ...a, institutions: Array.isArray(a.institutions) ? a.institutions[0] : a.institutions }));
};

const goToInstallmentPlan = () => {
  emit('parcelar');
};

watch(() => props.show, (isShown) => {
  if (isShown) {
    step.value = 1;
    amount.value = Math.round((props.invoice?.total_amount || 0) * 100) / 100;
    date.value = new Date().toISOString().split('T')[0];
    fees.value = 0;
    notes.value = '';
    accountId.value = props.card?.default_payment_account_id || '';
    keepAccount.value = false;
    rollRemainder.value = false;
    fetchAccounts();
  }
});

const handlePay = async () => {
  if (!accountId.value) {
    showError('Selecione uma conta.');
    return;
  }
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    // Perna da conta é expense ("Pagamento Cartão"), perna do cartão é
    // income ("Pagamento Antecipado") — categorias com tipo certo pra cada
    // lado, não a mesma categoria expense nos dois (quebra filtro por tipo).
    const { data: expenseCategoryRow } = await supabase
      .from('categories')
      .select('id')
      .is('workspace_id', null)
      .eq('type', 'expense')
      .eq('name', 'Pagamento Cartão')
      .maybeSingle();
    const { data: incomeCategoryRow } = await supabase
      .from('categories')
      .select('id')
      .is('workspace_id', null)
      .eq('type', 'income')
      .eq('name', 'Pagamento Antecipado')
      .maybeSingle();

    const merchantName = props.invoice.status === 'open' ? 'Adiantamento de Fatura' : 'Pagamento de Fatura';

    // Duas pernas ligadas (mesmo padrão de create_transfer/tabela transfers):
    // dinheiro sai da conta (expense) e credita a fatura no cartão (income,
    // credit_card_id+invoice_id) — não é type='transfer' (isso é só entre
    // contas), mas o link em "transfers" identifica que são o mesmo evento.
    const { data: originTx, error: originErr } = await supabase
      .from('transactions')
      .insert({
        workspace_id: currentWorkspace.value.id,
        account_id: accountId.value,
        category_id: expenseCategoryRow?.id || null,
        merchant_name: merchantName,
        amount: amount.value,
        fees: fees.value || 0,
        type: 'expense',
        date: date.value,
        notes: notes.value || null,
        done: true,
      })
      .select('id')
      .single();
    if (originErr) throw originErr;

    const { data: cardTx, error: cardErr } = await supabase
      .from('transactions')
      .insert({
        workspace_id: currentWorkspace.value.id,
        credit_card_id: props.card.id,
        invoice_id: props.invoice.id,
        category_id: incomeCategoryRow?.id || null,
        merchant_name: merchantName,
        amount: amount.value,
        type: 'income',
        date: date.value,
        done: true,
      })
      .select('id')
      .single();
    if (cardErr) throw cardErr;

    const { error: linkErr } = await supabase.from('transfers').insert({
      workspace_id: currentWorkspace.value.id,
      origin_transaction_id: originTx.id,
      destination_transaction_id: cardTx.id,
      description: merchantName,
    });
    if (linkErr) throw linkErr;

    let newTotal = props.invoice.total_amount - amount.value;

    if (rollRemainder.value && restante.value > 0.005) {
      const nextDate = new Date(props.invoice.year, props.invoice.month, 1);
      const { data: nextInvoiceId, error: nextErr } = await supabase.rpc('get_or_create_invoice_for_card_period', {
        p_card_id: props.card.id,
        p_month: nextDate.getMonth() + 1,
        p_year: nextDate.getFullYear(),
      });
      if (nextErr) throw nextErr;

      const { error: rollTxErr } = await supabase.from('transactions').insert({
        workspace_id: currentWorkspace.value.id,
        credit_card_id: props.card.id,
        invoice_id: nextInvoiceId,
        merchant_name: 'Saldo Rolado da Fatura Anterior',
        amount: restante.value,
        type: 'expense',
        date: date.value,
      });
      if (rollTxErr) throw rollTxErr;

      const { data: nextInvoiceRow, error: readErr } = await supabase
        .from('invoices')
        .select('total_amount')
        .eq('id', nextInvoiceId)
        .single();
      if (readErr) throw readErr;

      const { error: updNextErr } = await supabase
        .from('invoices')
        .update({ total_amount: Number(nextInvoiceRow.total_amount) + restante.value })
        .eq('id', nextInvoiceId);
      if (updNextErr) throw updNextErr;

      newTotal -= restante.value;
    }

    // Quitou (considerando arredondamento de centavos) — fatura muda pra
    // "paga"; senão mantém o status atual (open/closed), só abate o valor.
    const isFullyPaid = newTotal <= 0.005;
    const { error: updErr } = await supabase
      .from('invoices')
      .update({ total_amount: newTotal, status: isFullyPaid ? 'paid' : props.invoice.status })
      .eq('id', props.invoice.id);
    if (updErr) throw updErr;

    if (keepAccount.value) {
      await supabase.from('credit_cards').update({ default_payment_account_id: accountId.value }).eq('id', props.card.id);
    }

    success('Pagamento registrado com sucesso!');
    emit('save');
  } catch (err: any) {
    showError(err?.message || 'Erro ao registrar pagamento.');
  } finally {
    loading.value = false;
  }
};
</script>
