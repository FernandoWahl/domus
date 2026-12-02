<template>
  <BaseModal :show="show" size="sm" title="Registrar Pagamento" @close="$emit('close')" :footer-close="false" :full-screen-on-mobile="false">

        <!-- Passo 1: Quanto pagar -->
        <div v-if="step === 1">
          <div class="flex items-center gap-2 mb-4">
            <span class="w-2.5 h-2.5 rounded-full bg-brand-500 shrink-0"></span>
            <p class="font-medium text-gray-900 dark:text-white">{{ card?.name }}</p>
          </div>

          <span class="block text-sm text-gray-500 dark:text-gray-400 mb-2 text-center">Quanto você quer pagar?</span>
          <div class="mb-5">
            <CurrencyInput v-model="amount" variant="hero" aria-label="Valor do pagamento" />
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
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Data pagamento</span>
              <DateInput v-model="date" />
            </div>
            <div>
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Encargos</span>
              <CurrencyInput v-model="fees" />
            </div>
          </div>

          <div class="mb-3">
            <label for="registerinvoicepaymentmodal-observacoes" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Observações</label>
            <input id="registerinvoicepaymentmodal-observacoes" v-model="notes" type="text" placeholder="Observações e hashtags" class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white" />
          </div>

          <div class="mb-2">
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Conta</span>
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
    void fetchAccounts();
  }
});

// Pagamento numa operação só (RPC pay_invoice — mesma que o Cato/MCP usa):
// perna expense na conta ("Pagamento Cartão") + perna income no cartão
// ("Pagamento Antecipado") ligadas em transfers, saldo rolado opcional e
// status "paga" quando quita.
const handlePay = async () => {
  if (!accountId.value) {
    showError('Selecione uma conta.');
    return;
  }
  if (!currentWorkspace.value || !props.invoice?.id) return;

  loading.value = true;
  try {
    const { error } = await supabase.rpc('pay_invoice', {
      p: {
        invoice_id: props.invoice.id,
        account_id: accountId.value,
        amount: amount.value,
        date: date.value,
        fees: fees.value || 0,
        notes: notes.value || null,
        roll_remainder: rollRemainder.value && restante.value > 0.005,
        set_default_account: keepAccount.value,
      },
    });
    if (error) throw error;

    success('Pagamento registrado com sucesso!');
    emit('save');
  } catch (err: any) {
    showError(err?.message || 'Erro ao registrar pagamento.');
  } finally {
    loading.value = false;
  }
};
</script>
