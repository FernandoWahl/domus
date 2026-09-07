<template>
  <Teleport to="body">
    <div v-if="show" class="fixed inset-0 flex items-center justify-center overflow-y-auto z-[100002]">
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" @click="$emit('close')"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-[420px] max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            {{ step === 1 ? 'Parcelar Fatura' : 'Revisar Parcelamento' }}
          </h3>
          <button @click="$emit('close')" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Passo 1: Configurar parcelamento -->
        <div v-if="step === 1">
          <div class="flex justify-between text-sm mb-4">
            <span class="font-medium text-gray-900 dark:text-white">{{ card?.name }}</span>
            <span class="text-gray-500 dark:text-gray-400">{{ formatCurrency(invoice?.total_amount || 0) }}</span>
          </div>

          <div class="mb-3">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Valor entrada</label>
            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 text-sm">R$</span>
              <input v-model.number="entrada" type="number" step="0.01" min="0" class="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white" @change="suggestParcela" />
            </div>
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
            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 text-sm">R$</span>
              <input v-model.number="valorParcela" type="number" step="0.01" min="0.01" class="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3 mb-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Data pagamento</label>
              <input v-model="date" type="date" class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white" />
            </div>
            <div v-if="entrada > 0">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Conta</label>
              <select v-model="accountId" class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white">
                <option value="" disabled>Selecione</option>
                <option v-for="acc in accounts" :key="acc.id" :value="acc.id">{{ acc.name }}</option>
              </select>
            </div>
          </div>

          <div class="flex justify-end gap-2">
            <button @click="$emit('close')" class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">Cancelar</button>
            <button
              @click="step = 2"
              :disabled="!canReview"
              class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Continuar
            </button>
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

          <div class="flex justify-end gap-2">
            <button @click="step = 1" :disabled="loading" class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">Voltar</button>
            <button
              @click="handleConfirm"
              :disabled="loading"
              class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {{ loading ? 'Registrando...' : 'Registrar pagamento' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { useToast } from '@/composables/useToast';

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
const accountId = ref('');
const accounts = ref<{ id: string; name: string }[]>([]);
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
    .select('id, name')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('archived', false)
    .order('name');
  accounts.value = data || [];
};

watch(() => props.show, (isShown) => {
  if (isShown) {
    step.value = 1;
    entrada.value = 0;
    quantidade.value = 2;
    date.value = new Date().toISOString().split('T')[0];
    accountId.value = props.card?.default_payment_account_id || '';
    fetchAccounts();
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
