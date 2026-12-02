<template>
  <BaseModal :show="!!card" size="sm" title="Amortização extra" :footer-close="false" @close="emit('close')">
    <form v-if="card" id="amortization-form" class="space-y-4" @submit.prevent="save">
      <p class="text-sm text-gray-500 dark:text-gray-400">
        {{ card.creditor }} · saldo devedor {{ formatBRL(card.financing?.balance ?? 0) }}
      </p>
      <div>
        <label for="am-amount" :class="LABEL">Valor</label>
        <CurrencyInput v-model="amount" required aria-label="Valor" />
      </div>
      <div>
        <label for="am-date" :class="LABEL">Data</label>
        <DateInput v-model="date" />
      </div>
      <div>
        <p :class="LABEL">O que reduzir</p>
        <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="O que reduzir">
          <label v-for="m in MODES" :key="m.value" class="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm"
                 :class="mode === m.value ? 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-500/10' : 'border-gray-200 dark:border-gray-800'">
            <input v-model="mode" type="radio" name="am-mode" :value="m.value" class="mt-0.5" />
            <span>
              <span class="block font-medium text-gray-800 dark:text-gray-100">{{ m.label }}</span>
              <span class="block text-xs text-gray-500 dark:text-gray-400">{{ m.hint }}</span>
            </span>
          </label>
        </div>
      </div>
      <div>
        <label for="am-source" :class="LABEL">De onde saiu</label>
        <select id="am-source" v-model="source" :class="SELECT">
          <option value="account">Conta (cria a despesa)</option>
          <option value="fgts">FGTS (não mexe em conta)</option>
          <option value="linked">Já está lançado (vincular)</option>
          <option value="external">Pago fora do Domus (só registra)</option>
        </select>
      </div>
      <div v-if="source === 'account'">
        <label :class="LABEL">Conta</label>
        <AccountPicker :model-value="accountId" :accounts="accounts" @update:model-value="accountId = $event ?? ''" />
      </div>
      <div v-if="source === 'linked'">
        <label for="am-link" :class="LABEL">Lançamento</label>
        <p v-if="!candidates.length" class="text-sm text-gray-500 dark:text-gray-400">Nenhuma despesa livre nos 30 dias em volta da data.</p>
        <select v-else id="am-link" v-model="linkedId" required :class="SELECT">
          <option v-for="t in candidates" :key="t.id" :value="t.id">{{ formatDateBR(t.date) }} · {{ t.merchant_name || 'Sem descrição' }} · {{ formatBRL(t.amount) }}</option>
        </select>
      </div>
      <p class="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800/60 dark:text-gray-300">
        As parcelas em aberto são recalculadas a partir do novo saldo. Confira depois com o demonstrativo do banco.
      </p>
    </form>
    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" type="submit" form="amortization-form" :disabled="saving">Registrar</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Amortização extra do financiamento (register_extra_amortization):
// reduz prazo (mantém parcela) ou parcela (mantém prazo).
import { ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateInput from '@/components/ui/DateInput.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import { formatDateBR } from '@/utils/recurrence';
import type { AccountOption, PayableCard } from './types';

const props = defineProps<{ card: PayableCard | null; workspaceId: string; accounts: AccountOption[] }>();
const emit = defineEmits<{ close: []; saved: [] }>();

const INPUT = 'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white';
const SELECT = `${INPUT} dark:bg-gray-900`;
const LABEL = 'mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300';
const MODES = [
  { value: 'reduce_term', label: 'Prazo', hint: 'Parcela igual, termina antes' },
  { value: 'reduce_payment', label: 'Parcela', hint: 'Mesmo prazo, parcela menor' },
] as const;

const { success, error: showError } = useToast();
const todayIso = () => new Date().toLocaleDateString('sv-SE');

const saving = ref(false);
const amount = ref(0);
const date = ref(todayIso());
const mode = ref<'reduce_term' | 'reduce_payment'>('reduce_term');
const source = ref<'account' | 'fgts' | 'linked' | 'external'>('account');
const accountId = ref('');
const linkedId = ref('');
const candidates = ref<{ id: string; date: string; amount: number; merchant_name: string | null }[]>([]);

watch(() => props.card, (card) => {
  if (!card) return;
  amount.value = 0;
  date.value = todayIso();
  mode.value = 'reduce_term';
  source.value = 'account';
  accountId.value = card.raw.payment_account_id ?? props.accounts[0]?.id ?? '';
  linkedId.value = '';
  candidates.value = [];
});

// Despesas livres nos 30 dias em volta da data (as de valor mais próximo primeiro).
const loadCandidates = async () => {
  const center = new Date(`${date.value}T12:00:00Z`).getTime();
  const from = new Date(center - 15 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(center + 15 * 86_400_000).toISOString().slice(0, 10);
  try {
    const [txRes, payRes, amoRes] = await Promise.all([
      supabase.from('transactions').select('id, date, amount, merchant_name').eq('workspace_id', props.workspaceId)
        .eq('type', 'expense').gte('date', from).lte('date', `${to}T23:59:59`).limit(200),
      supabase.from('payable_payments').select('transaction_id').eq('workspace_id', props.workspaceId).not('transaction_id', 'is', null),
      supabase.from('payable_amortizations').select('transaction_id').eq('workspace_id', props.workspaceId).not('transaction_id', 'is', null),
    ]);
    if (txRes.error) throw txRes.error;
    const used = new Set([...(payRes.data ?? []), ...(amoRes.data ?? [])].map((r) => r.transaction_id as string));
    candidates.value = (txRes.data ?? [])
      .filter((t) => !used.has(t.id))
      .map((t) => ({ id: t.id, date: String(t.date).slice(0, 10), amount: Number(t.amount), merchant_name: t.merchant_name }))
      .sort((a, b) => Math.abs(a.amount - amount.value) - Math.abs(b.amount - amount.value));
    linkedId.value = candidates.value[0]?.id ?? '';
  } catch (err) {
    console.error('Erro ao buscar lançamentos para vincular:', err);
    showError('Não foi possível buscar os lançamentos.');
  }
};

watch([source, date], () => {
  if (source.value === 'linked') void loadCandidates();
});

const save = async () => {
  if (!props.card || !(amount.value > 0)) return;
  // O campo de valor não tem mais o max nativo do input number.
  const balance = props.card.financing?.balance;
  if (balance != null && amount.value > balance) {
    showError('O valor não pode ser maior que o saldo devedor.');
    return;
  }
  if (source.value === 'account' && !accountId.value) {
    showError('Escolha a conta de onde o valor sai.');
    return;
  }
  saving.value = true;
  try {
    const { error } = await supabase.rpc('register_extra_amortization', {
      p_payable_id: props.card.id,
      p_date: date.value,
      p_amount: amount.value,
      p_mode: mode.value,
      p_source: source.value,
      p_account_id: source.value === 'account' ? accountId.value : null,
      p_transaction_id: source.value === 'linked' ? linkedId.value : null,
    });
    if (error) throw error;
    success(`Amortização de ${formatBRL(amount.value)} registrada.`);
    emit('saved');
  } catch (err) {
    console.error('Erro ao registrar amortização:', err);
    const message = (err as { message?: string })?.message;
    showError(message && message !== 'Access denied' ? message : 'Não foi possível registrar a amortização.');
  } finally {
    saving.value = false;
  }
};
</script>
