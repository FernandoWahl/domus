<template>
  <BaseModal :show="show" size="lg" title="Assinaturas detectadas" :footer-close="false" @close="$emit('close')">
    <div class="space-y-4">
      <p class="text-sm text-gray-500 dark:text-gray-400">
        Cobranças que se repetem no mesmo valor e intervalo. Ao criar, as cobranças passadas ficam vinculadas e as próximas passam a ser lançadas automaticamente.
      </p>

      <div v-if="loading" class="flex items-center gap-3 rounded-xl border border-gray-200 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
        <svg class="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
        Procurando cobranças recorrentes...
      </div>

      <p v-else-if="rows.length === 0" class="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        Nenhuma cobrança recorrente nova encontrada.
      </p>

      <ul v-else class="space-y-3">
        <li v-for="row in rows" :key="row.c.merchant_key" class="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
          <div class="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <span class="font-mono text-gray-600 dark:text-gray-300">{{ row.c.sample_name }}</span>
            <span>· {{ row.c.occurrences }} cobranças desde {{ formatMonthYear(row.c.first_date) }}</span>
            <span>· {{ sourceLabel(row.c) }}</span>
            <span v-if="row.c.confidence === 'high'" class="rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-600 dark:text-emerald-400">bem regular</span>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label class="block text-sm">
              <span class="mb-1 block font-medium text-gray-700 dark:text-gray-300">Nome</span>
              <input v-model="row.draft.name" type="text" maxlength="60" :class="inputClass" />
            </label>
            <div class="text-sm">
              <span class="mb-1 block font-medium text-gray-700 dark:text-gray-300">Categoria</span>
              <CategoryPicker v-model="row.draft.category_id" :categories="categories" type="expense" />
            </div>
          </div>

          <!-- 3 colunas iguais (~190px no desktop): valor (CurrencyInput gasta
               ~112px com "R$" + calculadora) e data cabem inteiros. No celular,
               um por linha — meia largura cortava a data. -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div class="text-sm">
              <span class="mb-1 block font-medium text-gray-700 dark:text-gray-300">Valor</span>
              <CurrencyInput v-model="row.draft.amount" :aria-label="`Valor de ${row.draft.name}`" />
            </div>
            <label class="block text-sm">
              <span class="mb-1 block font-medium text-gray-700 dark:text-gray-300">Frequência</span>
              <select v-model="row.draft.frequency" :class="inputClass">
                <option value="monthly">Mensal</option>
                <option value="weekly">Semanal</option>
                <option value="yearly">Anual</option>
              </select>
            </label>
            <label class="block text-sm">
              <span class="mb-1 block font-medium text-gray-700 dark:text-gray-300">Próxima cobrança</span>
              <input v-model="row.draft.next_due_date" type="date" :min="today" :class="inputClass" />
            </label>
          </div>

          <div class="flex justify-end gap-2">
            <button v-role="'finance'"
              type="button"
              class="h-10 rounded-lg px-3 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-white/5"
              :disabled="busyKey !== null"
              @click="dismiss(row)"
            >{{ busyKey === row.c.merchant_key && busyAction === 'dismiss' ? 'Ignorando...' : 'Não é assinatura' }}</button>
            <button v-role="'finance'"
              type="button"
              class="h-10 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-gray-900 hover:bg-brand-600 disabled:opacity-50"
              :disabled="busyKey !== null || !row.draft.name.trim() || !(row.draft.amount > 0) || !row.draft.next_due_date"
              @click="accept(row)"
            >{{ busyKey === row.c.merchant_key && busyAction === 'accept' ? 'Criando...' : 'Criar assinatura' }}</button>
          </div>
        </li>
      </ul>
    </div>

    <template #footer>
      <div class="flex justify-end">
        <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Fechar</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Assinaturas detectadas (Assinaturas → "Detectar no histórico"): criar
// (vincula as cobranças passadas; o cron lança as próximas) ou marcar como
// "não é assinatura" (não aparece de novo).
import { ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import CategoryPicker from '@/components/financial/CategoryPicker.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import {
  acceptSubscriptionCandidate,
  dismissSubscriptionCandidate,
  type CandidateDraft,
  type SubscriptionCandidate,
} from '@/composables/useSubscriptionDetection';

interface NamedOption { id: string; name: string }

const props = defineProps<{
  show: boolean;
  loading: boolean;
  candidates: SubscriptionCandidate[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  categories: any[];
  accounts: NamedOption[];
  creditCards: NamedOption[];
}>();

const emit = defineEmits<{ close: []; created: [] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const inputClass = 'h-11 w-full rounded-lg border border-gray-300 px-3 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white';
const today = new Date().toLocaleDateString('en-CA');

interface Row { c: SubscriptionCandidate; draft: CandidateDraft }
const rows = ref<Row[]>([]);
const busyKey = ref<string | null>(null);
const busyAction = ref<'accept' | 'dismiss' | null>(null);

watch(() => props.candidates, (list) => {
  rows.value = list.map((c) => ({
    c,
    draft: {
      name: c.suggested_name || c.sample_name,
      amount: c.amount,
      frequency: c.frequency,
      next_due_date: c.next_due_date,
      category_id: c.suggested_category_id,
    },
  }));
}, { immediate: true });

const formatMonthYear = (iso: string) => {
  const [y, m] = iso.slice(0, 10).split('-');
  return `${m}/${y}`;
};

const sourceLabel = (c: SubscriptionCandidate) => {
  if (c.credit_card_id) return props.creditCards.find((cc) => cc.id === c.credit_card_id)?.name ?? 'Cartão';
  return props.accounts.find((a) => a.id === c.account_id)?.name ?? 'Conta';
};

const removeRow = (row: Row) => { rows.value = rows.value.filter((r) => r !== row); };

const run = async (row: Row, action: 'accept' | 'dismiss', fn: () => Promise<unknown>, done: string, failure: string) => {
  busyKey.value = row.c.merchant_key;
  busyAction.value = action;
  try {
    await fn();
    removeRow(row);
    success(done);
  } catch (err) {
    showError((err as { message?: string })?.message || failure);
  } finally {
    busyKey.value = null;
    busyAction.value = null;
  }
};

const accept = (row: Row) => {
  if (!currentWorkspace.value) return;
  const ws = currentWorkspace.value.id;
  return run(row, 'accept', async () => {
    await acceptSubscriptionCandidate(ws, row.c, { ...row.draft, name: row.draft.name.trim() });
    emit('created');
  }, `Assinatura "${row.draft.name.trim()}" criada.`, 'Não foi possível criar a assinatura.');
};

const dismiss = (row: Row) => {
  if (!currentWorkspace.value) return;
  const ws = currentWorkspace.value.id;
  return run(row, 'dismiss', () => dismissSubscriptionCandidate(ws, row.c.merchant_key),
    'Não vai aparecer de novo.', 'Não foi possível ignorar.');
};
</script>
