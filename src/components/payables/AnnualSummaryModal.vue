<template>
  <BaseModal :show="!!card" size="sm" title="Resumo do ano" @close="emit('close')">
    <div v-if="card" class="space-y-4">
      <div class="flex items-end justify-between gap-3">
        <p class="text-sm text-gray-500 dark:text-gray-400">{{ card.creditor }}<template v-if="card.raw.reference"> · {{ card.raw.reference }}</template></p>
        <div>
          <label for="summary-year" class="mb-1 block text-xs text-gray-500 dark:text-gray-400">Ano</label>
          <select id="summary-year" v-model.number="year" class="h-10 rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
            <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
          </select>
        </div>
      </div>

      <LoadingSpinner v-if="loading" />
      <dl v-else-if="summary" class="divide-y divide-gray-100 text-sm dark:divide-gray-800">
        <div v-for="row in rows" :key="row.label" class="flex justify-between gap-3 py-2">
          <dt class="text-gray-600 dark:text-gray-300">{{ row.label }}</dt>
          <dd class="tabular-nums" :class="row.strong ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-900 dark:text-white'">{{ row.value }}</dd>
        </div>
      </dl>
      <p class="text-xs text-gray-500 dark:text-gray-400">
        Soma dos pagamentos registrados aqui no ano. Para a declaração, confira com o informe do banco: se algum pagamento foi lançado com a divisão estimada, os valores podem diferir em centavos.
      </p>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
// Resumo anual para o IR (get_payable_annual_summary): o que o extrato do
// banco mostra — amortização, juros, seguros, taxas pagos no ano e saldo em 31/12.
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import type { PayableCard } from './types';

interface Summary {
  payments: number;
  amortization: number;
  interest: number;
  insurance: number;
  admin_fee: number;
  late_fine: number;
  late_interest: number;
  extra_amortization: number;
  total_paid: number;
  balance_end: number | null;
}

const props = defineProps<{ card: PayableCard | null }>();
const emit = defineEmits<{ close: [] }>();

const { error: showError } = useToast();
const currentYear = new Date().getFullYear();
const years = Array.from({ length: 6 }, (_, k) => currentYear - k);
// Declaração é do ano anterior até maio.
const year = ref(new Date().getMonth() < 5 ? currentYear - 1 : currentYear);
const loading = ref(false);
const summary = ref<Summary | null>(null);

const isFinancing = computed(() => props.card?.kind === 'financing');

const rows = computed(() => {
  const s = summary.value;
  if (!s) return [];
  const list: { label: string; value: string; strong?: boolean }[] = [];
  if (isFinancing.value) {
    list.push(
      { label: 'Amortização', value: formatBRL(s.amortization) },
      { label: 'Juros', value: formatBRL(s.interest) },
      { label: 'Seguros', value: formatBRL(s.insurance) },
      { label: 'Taxas', value: formatBRL(s.admin_fee) },
    );
    if (s.extra_amortization > 0) list.push({ label: 'Amortização extra', value: formatBRL(s.extra_amortization) });
  }
  if (s.late_fine > 0 || s.late_interest > 0) {
    list.push({ label: 'Multa por atraso', value: formatBRL(s.late_fine) }, { label: 'Juros por atraso', value: formatBRL(s.late_interest) });
  }
  list.push(
    { label: `Total pago (${s.payments} ${s.payments === 1 ? 'pagamento' : 'pagamentos'})`, value: formatBRL(s.total_paid), strong: true },
    { label: `Saldo devedor em 31/12/${year.value}`, value: s.balance_end == null ? 'sem dado (antes da data de referência)' : formatBRL(s.balance_end), strong: true },
  );
  return list;
});

const load = async () => {
  if (!props.card) return;
  loading.value = true;
  try {
    const { data, error } = await supabase.rpc('get_payable_annual_summary', { p_payable_id: props.card.id, p_year: year.value });
    if (error) throw error;
    const d = data as Record<string, number | null>;
    summary.value = {
      payments: Number(d.payments) || 0,
      amortization: Number(d.amortization) || 0,
      interest: Number(d.interest) || 0,
      insurance: Number(d.insurance) || 0,
      admin_fee: Number(d.admin_fee) || 0,
      late_fine: Number(d.late_fine) || 0,
      late_interest: Number(d.late_interest) || 0,
      extra_amortization: Number(d.extra_amortization) || 0,
      total_paid: Number(d.total_paid) || 0,
      balance_end: d.balance_end == null ? null : Number(d.balance_end),
    };
  } catch (err) {
    console.error('Erro ao carregar resumo anual:', err);
    showError('Não foi possível carregar o resumo.');
    summary.value = null;
  } finally {
    loading.value = false;
  }
};

watch([() => props.card, year], () => { if (props.card) void load(); });
</script>
