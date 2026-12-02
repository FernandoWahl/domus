<template>
  <BaseModal :show="show" size="sm" :title="step === 1 ? 'Parcelar Fatura' : 'Revisar Parcelamento'" @close="$emit('close')" :footer-close="false" :full-screen-on-mobile="false">

        <!-- Passo 1: Configurar parcelamento -->
        <div v-if="step === 1">
          <div class="flex justify-between text-sm mb-4">
            <span class="font-medium text-gray-900 dark:text-white">{{ card?.name }}</span>
            <span class="text-gray-500 dark:text-gray-400">{{ formatCurrency(invoice?.total_amount || 0) }}</span>
          </div>

          <div class="mb-3">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Valor entrada</label>
            <CurrencyInput :model-value="entrada" @update:model-value="(v) => { entrada = v; suggestParcela(); }" />
          </div>

          <div class="mb-3">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Quantidade</label>
            <div class="flex items-center gap-3">
              <button type="button" @click="setQuantidade(quantidade - 1)" class="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">−</button>
              <span class="w-10 text-center font-medium text-gray-900 dark:text-white">{{ quantidade }}</span>
              <button type="button" @click="setQuantidade(quantidade + 1)" class="w-9 h-9 flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">+</button>
            </div>
          </div>

          <div class="mb-3">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Valor da parcela</label>
            <CurrencyInput v-model="valorParcela" />
          </div>

          <div class="grid grid-cols-2 gap-3 mb-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Data pagamento</label>
              <DateInput v-model="date" />
            </div>
            <div v-if="entrada > 0">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Conta</label>
              <AccountPicker v-model="accountId" :accounts="accounts" />
            </div>
          </div>

        </div>

        <!-- Passo 2: Revisar -->
        <div v-else>
          <p class="text-sm text-gray-600 dark:text-gray-400 mb-4">Algumas informações sobre o seu parcelamento:</p>

          <div class="space-y-3 text-sm mb-4">
            <p class="text-gray-700 dark:text-gray-300">
              O novo valor da fatura será de <span class="font-semibold text-gray-900 dark:text-white">{{ formatCurrency(novoValorFatura) }}</span>.
            </p>
            <p v-if="!isEstorno" class="text-gray-700 dark:text-gray-300">
              Você está pagando <span class="font-semibold text-gray-900 dark:text-white">{{ formatCurrency(juros) }}</span> de juros.
              Isso representa <span class="font-semibold text-gray-900 dark:text-white">{{ jurosPercent.toFixed(1) }}%</span> sobre o valor original de {{ formatCurrency(restanteOriginal) }}.
            </p>
            <p v-else class="text-gray-700 dark:text-gray-300">
              A diferença de <span class="font-semibold text-gray-900 dark:text-white">{{ formatCurrency(Math.abs(juros)) }}</span> será estornada na fatura.
            </p>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              {{ quantidade }}x de {{ formatCurrency(valorParcela) }}{{ entrada > 0 ? ` + entrada de ${formatCurrency(entrada)}` : '' }}.
            </p>
          </div>

        </div>

        <template #footer>
          <div v-if="step === 1" class="flex justify-end gap-2">
            <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
            <Button variant="primary" size="sm" :disabled="!canReview" :on-click="() => (step = 2)" icon="next">Continuar</Button>
          </div>
          <div v-else class="flex justify-end gap-2">
            <Button variant="outline" size="sm" :disabled="loading" :on-click="() => (step = 1)" icon="back">Voltar</Button>
            <Button variant="primary" size="sm" :disabled="loading" :on-click="handleConfirm">
              {{ loading ? 'Registrando...' : 'Registrar pagamento' }}
            </Button>
          </div>
        </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { useToast } from '@/composables/useToast';
import BaseModal from '@/components/ui/BaseModal.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateInput from '@/components/ui/DateInput.vue';
import Button from '@/components/ui/Button.vue';

const props = defineProps<{
  show: boolean;
  card: any;
  invoice: any;
}>();

const emit = defineEmits<{
  close: [];
  save: [];
}>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const step = ref<1 | 2>(1);
const entrada = ref(0);
const quantidade = ref(2);
const valorParcela = ref(0);
const date = ref('');
const accountId = ref<string | null>('');
const accounts = ref<{ id: string; name: string; institutions?: { logo_base64?: string | null } | null }[]>([]);
const loading = ref(false);

const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

// Restante da fatura depois da entrada — base pra calcular o "juros"
// (diferença entre o que o usuário decidiu cobrar nas parcelas e o que
// realmente restava, não uma taxa configurada em lugar nenhum).
const restanteOriginal = computed(() => (props.invoice?.total_amount || 0) - (entrada.value || 0));
const totalRepayment = computed(() => (valorParcela.value || 0) * (quantidade.value || 0));
const juros = computed(() => totalRepayment.value - restanteOriginal.value);
const jurosPercent = computed(() => (restanteOriginal.value > 0 ? (juros.value / restanteOriginal.value) * 100 : 0));
const isEstorno = computed(() => juros.value < 0);
const novoValorFatura = computed(() => {
  let total = (props.invoice?.total_amount || 0) - entrada.value;
  if (isEstorno.value) total += juros.value; // juros negativo, desconta
  return total;
});

const canReview = computed(() => quantidade.value >= 1 && valorParcela.value > 0 && (entrada.value <= 0 || !!accountId.value));

const suggestParcela = () => {
  if (quantidade.value > 0) {
    valorParcela.value = Math.round((restanteOriginal.value / quantidade.value) * 100) / 100;
  }
};

const setQuantidade = (value: number) => {
  quantidade.value = Math.max(1, Math.min(60, value));
  suggestParcela();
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

watch(() => props.show, (isShown) => {
  if (isShown) {
    step.value = 1;
    entrada.value = 0;
    quantidade.value = 2;
    date.value = new Date().toISOString().split('T')[0];
    accountId.value = props.card?.default_payment_account_id || '';
    void fetchAccounts();
    suggestParcela();
  }
});

const handleConfirm = async () => {
  loading.value = true;
  try {
    const { error } = await supabase.rpc('create_invoice_installment_plan', {
      p_workspace_id: currentWorkspace.value?.id,
      p_credit_card_id: props.card.id,
      p_invoice_id: props.invoice.id,
      p_down_payment_account_id: entrada.value > 0 ? accountId.value : null,
      p_down_payment_amount: entrada.value || 0,
      p_installment_amount: valorParcela.value,
      p_installments_count: quantidade.value,
      p_first_installment_date: date.value,
      p_notes: null,
    });
    if (error) throw error;

    success('Parcelamento registrado com sucesso!');
    emit('save');
  } catch (err: any) {
    showError(err?.message || 'Erro ao registrar parcelamento.');
  } finally {
    loading.value = false;
  }
};
</script>
