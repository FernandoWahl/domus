<template>
  <BaseModal :show="!!card" size="md" title="Registrar pagamento" :footer-close="false" @close="emit('close')">
    <form v-if="card" id="pay-form" class="space-y-4" @submit.prevent="save">
      <p class="text-sm text-gray-500 dark:text-gray-400">{{ card.creditor }} · {{ card.subtitle }}</p>

      <div>
        <label for="pay-item" :class="LABEL">{{ isFinancing ? 'Parcela' : 'Item' }}</label>
        <select id="pay-item" v-model="itemId" required :class="SELECT" @change="fillFromItem">
          <option v-for="row in openItems" :key="row.id" :value="row.id">
            {{ row.due_date ? formatDateBR(row.due_date) : 'Sem vencimento' }}{{ row.description ? ` · ${row.description}` : '' }} · falta {{ formatBRL(row.remaining) }}
          </option>
        </select>
      </div>

      <!-- Origem -->
      <div>
        <p :class="LABEL">Como foi pago</p>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Origem do pagamento">
          <label v-for="s in SOURCES" :key="s.value" class="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm"
                 :class="source === s.value ? 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-500/10' : 'border-gray-200 dark:border-gray-800'">
            <input v-model="source" type="radio" name="pay-source" :value="s.value" class="mt-0.5" @change="onSourceChange" />
            <span>
              <span class="block font-medium text-gray-800 dark:text-gray-100">{{ s.label }}</span>
              <span class="block text-xs text-gray-500 dark:text-gray-400">{{ s.hint }}</span>
            </span>
          </label>
        </div>
      </div>

      <div v-if="source === 'account'">
        <label :class="LABEL">De qual conta</label>
        <AccountPicker :model-value="accountId" :accounts="accounts" @update:model-value="accountId = $event ?? ''" />
      </div>

      <div v-if="source === 'linked'">
        <label for="pay-link" :class="LABEL">Lançamento</label>
        <p v-if="loadingCandidates" class="text-sm text-gray-500 dark:text-gray-400">Buscando lançamentos…</p>
        <p v-else-if="!candidates.length" class="text-sm text-gray-500 dark:text-gray-400">Nenhuma despesa livre perto do vencimento (±15 dias). Use "Criar despesa" ou lance primeiro no extrato.</p>
        <select v-else id="pay-link" v-model="linkedId" required :class="SELECT" @change="onLinkedChange">
          <option v-for="t in candidates" :key="t.id" :value="t.id">
            {{ formatDateBR(t.date) }} · {{ t.merchant_name || 'Sem descrição' }} · {{ formatBRL(t.amount + (t.fees ?? 0)) }}{{ t.account ? ` · ${t.account}` : '' }}
          </option>
        </select>
      </div>

      <div>
        <label for="pay-date" :class="LABEL">Data</label>
        <DateInput :model-value="date" @update:model-value="onDateChange" />
      </div>

      <!-- Financiamento: divisão real da parcela (demonstrativo) -->
      <fieldset v-if="isFinancing" class="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
        <legend class="px-1 text-sm font-medium text-gray-700 dark:text-gray-300">Parcela (confira no demonstrativo)</legend>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div v-for="f in BREAKDOWN_FIELDS" :key="f.key">
            <label :for="`pay-${f.key}`" :class="SMALL">{{ f.label }}</label>
            <CurrencyInput v-model="breakdown[f.key]" :aria-label="f.label" />
          </div>
        </div>
      </fieldset>
      <div v-else>
        <label for="pay-amount" :class="LABEL">Principal pago</label>
        <CurrencyInput v-model="amount" required aria-label="Principal pago" />
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label for="pay-fine" :class="LABEL">Multa por atraso</label>
          <CurrencyInput v-model="fine" aria-label="Multa por atraso" />
        </div>
        <div>
          <label for="pay-interest" :class="LABEL">Juros por atraso</label>
          <CurrencyInput v-model="lateInterest" aria-label="Juros por atraso" />
        </div>
      </div>
      <p v-if="estimate && estimate.daysLate > 0" class="-mt-2 text-xs text-gray-500 dark:text-gray-400">
        {{ estimate.daysLate }} {{ estimate.daysLate === 1 ? 'dia' : 'dias' }} de atraso<template v-if="hasCharges(card.rule)"> · estimado {{ formatBRL(estimate.total) }} — confira no boleto</template>.
        <button v-if="hasCharges(card.rule)" type="button" class="font-medium text-brand-600 hover:underline dark:text-brand-400" @click="fillCharges">Recalcular</button>
      </p>

      <div class="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800">
        <span class="text-gray-600 dark:text-gray-300">Total pago</span>
        <span class="font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(total) }}</span>
      </div>
      <p v-if="linkedMismatch" class="text-xs text-amber-700 dark:text-amber-400">O lançamento escolhido é de {{ formatBRL(linkedTotal) }}; o total informado é {{ formatBRL(total) }}. O lançamento não é alterado.</p>
      <p class="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800/60 dark:text-gray-300">{{ sourceNote }}</p>
    </form>
    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" type="submit" form="pay-form" :disabled="saving || (source === 'linked' && !linkedId)">Registrar</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Pagamento de um item/parcela: cria a despesa, vincula um lançamento que já
// existe (débito automático / extrato) ou registra como FGTS (sem conta).
// register_payable_payment (supabase/migrations/20260930090000_payable_kinds_financing.sql).
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateInput from '@/components/ui/DateInput.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import { formatDateBR } from '@/utils/recurrence';
import { computeCharges, hasCharges, suggestedItem } from '@/utils/payables';
import type { AccountOption, PayableCard } from './types';

type Source = 'account' | 'linked' | 'fgts' | 'external';
type BreakdownKey = 'amortization' | 'interest' | 'insurance' | 'admin_fee';

const props = defineProps<{ card: PayableCard | null; workspaceId: string; accounts: AccountOption[] }>();
const emit = defineEmits<{ close: []; saved: [] }>();

const INPUT = 'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white';
const SELECT = `${INPUT} dark:bg-gray-900`;
const LABEL = 'mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300';
const SMALL = 'mb-1.5 block text-xs text-gray-500 dark:text-gray-400';
const SOURCES: { value: Source; label: string; hint: string }[] = [
  { value: 'account', label: 'Criar despesa', hint: 'Lança a despesa na conta' },
  { value: 'linked', label: 'Já está lançado', hint: 'Débito automático ou extrato' },
  { value: 'fgts', label: 'FGTS', hint: 'Não sai de nenhuma conta' },
  { value: 'external', label: 'Pago fora do Domus', hint: 'Só marca como pago' },
];
const BREAKDOWN_FIELDS: { key: BreakdownKey; label: string }[] = [
  { key: 'amortization', label: 'Amortização' },
  { key: 'interest', label: 'Juros' },
  { key: 'insurance', label: 'Seguro' },
  { key: 'admin_fee', label: 'Taxa adm.' },
];
const LINK_WINDOW_DAYS = 15;

const { success, error: showError } = useToast();
const todayIso = () => new Date().toLocaleDateString('sv-SE');
const round2 = (n: number) => Math.round(n * 100) / 100;

const saving = ref(false);
const itemId = ref('');
const source = ref<Source>('account');
const accountId = ref('');
const linkedId = ref('');
const date = ref(todayIso());
const amount = ref(0);
const fine = ref(0);
const lateInterest = ref(0);
const breakdown = ref<Record<BreakdownKey, number>>({ amortization: 0, interest: 0, insurance: 0, admin_fee: 0 });

interface Candidate { id: string; date: string; amount: number; fees: number | null; merchant_name: string | null; account: string | null }
const candidates = ref<Candidate[]>([]);
const loadingCandidates = ref(false);

const isFinancing = computed(() => props.card?.kind === 'financing');
const openItems = computed(() => props.card?.summary.items.filter((i) => i.status !== 'paid') ?? []);
const selectedItem = computed(() => openItems.value.find((i) => i.id === itemId.value) ?? null);
const rawItem = computed(() => props.card?.raw.payable_items.find((i) => i.id === itemId.value) ?? null);

const principal = computed(() => (isFinancing.value
  ? round2(BREAKDOWN_FIELDS.reduce((s, f) => s + (Number(breakdown.value[f.key]) || 0), 0))
  : Number(amount.value) || 0));
const total = computed(() => round2(principal.value + (Number(fine.value) || 0) + (Number(lateInterest.value) || 0)));

const estimate = computed(() => {
  const item = selectedItem.value;
  if (!props.card || !item) return null;
  return computeCharges(props.card.rule, principal.value, item.due_date, date.value);
});

const linkedTotal = computed(() => {
  const t = candidates.value.find((c) => c.id === linkedId.value);
  return t ? round2(t.amount + (t.fees ?? 0)) : 0;
});
const linkedMismatch = computed(() => source.value === 'linked' && !!linkedId.value && Math.abs(linkedTotal.value - total.value) > 0.005);

const sourceNote = computed(() => {
  if (source.value === 'linked') return 'Liga o pagamento ao lançamento escolhido, sem criar outro. Apagar o lançamento desfaz o pagamento.';
  if (source.value === 'fgts') return 'Abate a dívida sem mexer no saldo de nenhuma conta.';
  if (source.value === 'external') return 'Para pagamento antigo ou feito fora das suas contas: marca como pago sem criar lançamento nem mexer em saldo.';
  return `Entra como uma despesa já efetivada${props.card?.categoryName ? ` em ${props.card.categoryName}` : ''}; multa e juros vão no campo de juros/multa do lançamento.`;
});

const onDateChange = (value: string) => {
  date.value = value;
  fillCharges();
};

const fillCharges = () => {
  fine.value = estimate.value?.fine ?? 0;
  lateInterest.value = estimate.value?.interest ?? 0;
};

const fillFromItem = () => {
  const item = selectedItem.value;
  const raw = rawItem.value;
  amount.value = item?.remaining ?? 0;
  breakdown.value = {
    amortization: Number(raw?.amortization) || 0,
    interest: Number(raw?.interest) || 0,
    insurance: Number(raw?.insurance) || 0,
    admin_fee: Number(raw?.admin_fee) || 0,
  };
  if (item?.due_date && item.due_date < todayIso()) date.value = todayIso();
  fillCharges();
  if (source.value === 'linked') void loadCandidates();
};

// Despesas perto do vencimento, ainda sem vínculo; as de valor mais próximo primeiro.
const loadCandidates = async () => {
  const item = selectedItem.value;
  if (!item) return;
  loadingCandidates.value = true;
  try {
    const center = new Date(`${item.due_date ?? date.value}T12:00:00Z`);
    const from = new Date(center.getTime() - LINK_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
    const to = new Date(center.getTime() + LINK_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
    const [txRes, payRes, amoRes] = await Promise.all([
      supabase.from('transactions').select('id, date, amount, fees, merchant_name, accounts!transactions_account_id_fkey(name)')
        .eq('workspace_id', props.workspaceId).eq('type', 'expense').gte('date', from).lte('date', `${to}T23:59:59`).limit(200),
      supabase.from('payable_payments').select('transaction_id').eq('workspace_id', props.workspaceId).not('transaction_id', 'is', null),
      supabase.from('payable_amortizations').select('transaction_id').eq('workspace_id', props.workspaceId).not('transaction_id', 'is', null),
    ]);
    if (txRes.error) throw txRes.error;
    const used = new Set([...(payRes.data ?? []), ...(amoRes.data ?? [])].map((r) => r.transaction_id as string));
    const expected = total.value;
    candidates.value = ((txRes.data ?? []) as unknown as { id: string; date: string; amount: number; fees: number | null; merchant_name: string | null; accounts: { name: string } | null }[])
      .filter((t) => !used.has(t.id))
      .map((t) => ({ id: t.id, date: t.date.slice(0, 10), amount: Number(t.amount), fees: t.fees == null ? null : Number(t.fees), merchant_name: t.merchant_name, account: t.accounts?.name ?? null }))
      .sort((a, b) => Math.abs(a.amount + (a.fees ?? 0) - expected) - Math.abs(b.amount + (b.fees ?? 0) - expected));
    linkedId.value = candidates.value[0]?.id ?? '';
    onLinkedChange();
  } catch (err) {
    console.error('Erro ao buscar lançamentos para vincular:', err);
    showError('Não foi possível buscar os lançamentos.');
    candidates.value = [];
  } finally {
    loadingCandidates.value = false;
  }
};

// Data do pagamento acompanha o lançamento vinculado.
const onLinkedChange = () => {
  const t = candidates.value.find((c) => c.id === linkedId.value);
  if (t) {
    date.value = t.date;
    fillCharges();
  }
};

const onSourceChange = () => {
  if (source.value === 'linked') void loadCandidates();
};

watch(() => props.card, (card) => {
  if (!card) return;
  const item = suggestedItem(card.summary);
  itemId.value = item?.id ?? '';
  source.value = 'account';
  accountId.value = card.raw.payment_account_id ?? props.accounts[0]?.id ?? '';
  linkedId.value = '';
  candidates.value = [];
  date.value = todayIso();
  fillFromItem();
});

const save = async () => {
  const item = selectedItem.value;
  if (!props.card || !item || !(principal.value > 0)) return;
  if (source.value === 'account' && !accountId.value) {
    showError('Escolha a conta de onde o valor sai.');
    return;
  }
  if (source.value === 'linked' && !linkedId.value) return;
  // O campo de valor não tem mais o max nativo do input number.
  if (!isFinancing.value && principal.value > item.remaining + 0.005) {
    showError('O valor não pode ser maior que o restante do item.');
    return;
  }
  saving.value = true;
  try {
    const { error } = await supabase.rpc('register_payable_payment', {
      p_item_id: item.id,
      p_account_id: source.value === 'account' ? accountId.value : null,
      p_amount: principal.value,
      p_date: date.value,
      p_fine: Number(fine.value) || 0,
      p_interest: Number(lateInterest.value) || 0,
      p_source: source.value,
      p_transaction_id: source.value === 'linked' ? linkedId.value : null,
      p_breakdown: isFinancing.value ? { ...breakdown.value } : null,
    });
    if (error) throw error;
    success(`Pagamento de ${formatBRL(total.value)} registrado.`);
    emit('saved');
  } catch (err) {
    console.error('Erro ao registrar pagamento:', err);
    const message = (err as { message?: string })?.message;
    showError(message && message !== 'Access denied' ? message : 'Não foi possível registrar o pagamento.');
  } finally {
    saving.value = false;
  }
};
</script>
