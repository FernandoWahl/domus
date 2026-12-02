<template>
  <BaseModal :show="show" size="sm" :title="title" @close="$emit('close')" :footer-close="false" :full-screen-on-mobile="false">
    <div class="space-y-4 text-sm">
      <p class="text-gray-500 dark:text-gray-400">
        Muda só esta fatura. O padrão do cartão continua o mesmo.
      </p>

      <div class="space-y-1.5 rounded-lg border border-gray-200 px-3 py-2.5 dark:border-white/[0.08]">
        <div class="flex justify-between gap-3">
          <span class="text-gray-500 dark:text-gray-400">Padrão do cartão</span>
          <span class="text-gray-900 dark:text-white">{{ defaultLastDay ? `compras até ${formatDay(defaultLastDay)}` : '—' }}</span>
        </div>
        <div v-if="invoice?.closing_date" class="flex justify-between gap-3">
          <span class="text-gray-500 dark:text-gray-400">Desta fatura (alterado)</span>
          <span class="font-medium text-amber-600 dark:text-amber-300">compras até {{ formatDay(invoice.closing_date) }}</span>
        </div>
      </div>

      <fieldset class="space-y-2">
        <legend class="sr-only">O que fazer</legend>
        <label class="flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5" :class="optionClass('now')">
          <input v-model="mode" type="radio" value="now" class="mt-0.5 text-brand-500 focus:ring-brand-500" />
          <span>
            <span class="block font-medium text-gray-900 dark:text-white">Fechar agora</span>
            <span class="block text-xs text-gray-500 dark:text-gray-400">Compras de hoje ({{ formatDay(today) }}) ainda entram nesta fatura; de amanhã em diante vão pra próxima.</span>
          </span>
        </label>
        <label class="flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5" :class="optionClass('date')">
          <input v-model="mode" type="radio" value="date" class="mt-0.5 text-brand-500 focus:ring-brand-500" />
          <span class="flex-1">
            <span class="block font-medium text-gray-900 dark:text-white">Escolher a data</span>
            <span class="block text-xs text-gray-500 dark:text-gray-400">Último dia de compras desta fatura.</span>
            <span v-if="mode === 'date'" class="mt-2 block"><DateInput v-model="customDate" /></span>
          </span>
        </label>
        <label v-if="invoice?.closing_date" class="flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5" :class="optionClass('reset')">
          <input v-model="mode" type="radio" value="reset" class="mt-0.5 text-brand-500 focus:ring-brand-500" />
          <span>
            <span class="block font-medium text-gray-900 dark:text-white">Voltar ao padrão</span>
            <span class="block text-xs text-gray-500 dark:text-gray-400">Tira a exceção; a fatura volta a seguir o cartão (e reabre se ainda não chegou o fechamento).</span>
          </span>
        </label>
      </fieldset>

      <div aria-live="polite" class="min-h-[2.5rem]">
        <p v-if="previewLoading" class="text-gray-500 dark:text-gray-400">Calculando…</p>
        <p v-else-if="previewError" class="text-red-600 dark:text-red-400">{{ previewError }}</p>
        <div v-else-if="preview" class="space-y-1.5">
          <p class="text-gray-700 dark:text-gray-200">
            {{ preview.status === 'closed' ? 'A fatura fica fechada.' : 'A fatura fica aberta.' }}
            <template v-if="preview.moved_count === 0"> Nenhum lançamento muda de fatura.</template>
            <template v-else> {{ preview.moved_count }} {{ preview.moved_count === 1 ? 'lançamento muda' : 'lançamentos mudam' }} de fatura:</template>
          </p>
          <ul v-if="preview.moved_count" class="space-y-1 text-xs text-gray-500 dark:text-gray-400">
            <li v-for="item in preview.moved.slice(0, 5)" :key="item.transaction_id" class="flex justify-between gap-3">
              <span class="truncate">{{ formatDay(item.date) }} · {{ item.merchant_name }} · {{ item.from }} → {{ item.to }}</span>
              <span class="shrink-0 tabular-nums">{{ formatCurrency(item.amount) }}</span>
            </li>
            <li v-if="preview.moved.length > 5">e mais {{ preview.moved.length - 5 }}…</li>
          </ul>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" :disabled="saving || previewLoading || !!previewError || !preview" :on-click="apply">
          {{ saving ? 'Salvando…' : confirmLabel }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Fechamento de UMA fatura (invoices.closing_date): fechar agora, escolher o
// último dia de compras ou voltar ao padrão do cartão. Sempre mostra a prévia
// (set_invoice_closing com dry_run) — status e lançamentos que mudam de
// fatura — antes de gravar.
import { ref, computed, watch } from 'vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import BaseModal from '@/components/ui/BaseModal.vue';
import DateInput from '@/components/ui/DateInput.vue';
import Button from '@/components/ui/Button.vue';
import { toDayKey } from '@/utils/dateRange';
import { MONTH_LONG } from '@/utils/invoicePicker';

interface ClosingInvoice {
  id: string;
  month: number;
  year: number;
  status: string;
  closing_date: string | null;
}

interface ClosingPreview {
  status: 'open' | 'closed';
  last_day: string;
  default_last_day: string;
  moved_count: number;
  moved: { transaction_id: string; date: string; merchant_name: string; amount: number; from: string; to: string }[];
}

type Mode = 'now' | 'date' | 'reset';

const props = defineProps<{ show: boolean; invoice: ClosingInvoice | null }>();
const emit = defineEmits<{ close: []; save: [] }>();

const { success, error: showError } = useToast();

const today = toDayKey(new Date());
const mode = ref<Mode>('now');
const customDate = ref(today);
const defaultLastDay = ref<string | null>(null);
const preview = ref<ClosingPreview | null>(null);
const previewError = ref('');
const previewLoading = ref(false);
const saving = ref(false);

const title = computed(() => (props.invoice ? `Fechamento · ${MONTH_LONG[props.invoice.month - 1]}/${props.invoice.year}` : 'Fechamento'));
const confirmLabel = computed(() => (mode.value === 'now' ? 'Fechar agora' : mode.value === 'reset' ? 'Voltar ao padrão' : 'Salvar data'));

const targetDate = computed<string | null>(() => {
  if (mode.value === 'now') return today;
  if (mode.value === 'reset') return null;
  return customDate.value || null;
});

const optionClass = (value: Mode) => (mode.value === value
  ? 'border-brand-500 bg-brand-500/[0.06]'
  : 'border-gray-200 hover:bg-gray-50 dark:border-white/[0.08] dark:hover:bg-white/[0.03]');

const formatDay = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const formatCurrency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);

const callClosing = async (closingDate: string | null, dryRun: boolean) => {
  const { data, error } = await supabase.rpc('set_invoice_closing', {
    p_invoice_id: props.invoice!.id,
    p_closing_date: closingDate,
    p_move_transactions: true,
    p_dry_run: dryRun,
  });
  if (error) throw error;
  return data as ClosingPreview;
};

let previewSeq = 0;
const loadPreview = async () => {
  if (!props.show || !props.invoice) return;
  if (mode.value === 'date' && !customDate.value) {
    preview.value = null;
    previewError.value = 'Escolha a data.';
    return;
  }
  const seq = ++previewSeq;
  previewLoading.value = true;
  previewError.value = '';
  try {
    const result = await callClosing(targetDate.value, true);
    if (seq !== previewSeq) return;
    preview.value = result;
    defaultLastDay.value = result.default_last_day;
  } catch (err) {
    if (seq !== previewSeq) return;
    preview.value = null;
    previewError.value = (err as { message?: string })?.message || 'Não deu pra calcular a prévia.';
  } finally {
    if (seq === previewSeq) previewLoading.value = false;
  }
};

watch(() => props.show, (isShown) => {
  if (!isShown) return;
  mode.value = 'now';
  customDate.value = props.invoice?.closing_date?.slice(0, 10) || today;
  defaultLastDay.value = null;
  preview.value = null;
  previewError.value = '';
  void loadPreview();
});

watch([mode, customDate], loadPreview);

const apply = async () => {
  if (!props.invoice) return;
  saving.value = true;
  try {
    const result = await callClosing(targetDate.value, false);
    const moved = result.moved_count ? ` ${result.moved_count} ${result.moved_count === 1 ? 'lançamento mudou' : 'lançamentos mudaram'} de fatura.` : '';
    success(`${mode.value === 'reset' ? 'Fatura voltou ao padrão do cartão.' : result.status === 'closed' ? 'Fatura fechada.' : 'Fechamento alterado.'}${moved}`);
    emit('save');
  } catch (err) {
    showError((err as { message?: string })?.message || 'Erro ao alterar o fechamento.');
  } finally {
    saving.value = false;
  }
};
</script>
