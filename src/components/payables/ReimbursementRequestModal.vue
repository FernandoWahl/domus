<template>
  <BaseModal :show="!!card" size="md" title="Pedir reembolso" :footer-close="false" @close="emit('close')">
    <form v-if="card" id="reimbursement-form" class="space-y-4" @submit.prevent="save">
      <p class="text-sm text-gray-500 dark:text-gray-400">{{ card.creditor }} · {{ card.subtitle }}</p>

      <fieldset>
        <legend :class="LABEL">Itens deste pedido</legend>
        <p v-if="!items.length" class="text-sm text-gray-500 dark:text-gray-400">Todos os itens desta dívida já têm reembolso pedido.</p>
        <ul v-else class="max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
          <li v-for="row in items" :key="row.id">
            <label class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm">
              <input v-model="selected" type="checkbox" :value="row.id" class="h-4 w-4 rounded border-gray-300" />
              <span class="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-200">
                {{ row.due_date ? formatDateBR(row.due_date) : 'Sem vencimento' }}<template v-if="row.description"> · {{ row.description }}</template>
              </span>
              <span class="tabular-nums text-gray-900 dark:text-white">{{ formatBRL(row.amount) }}</span>
              <span class="w-16 text-right text-xs" :class="row.status === 'paid' ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'">{{ row.status === 'paid' ? 'pago' : 'em aberto' }}</span>
            </label>
          </li>
        </ul>
        <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Um item marcado = pedido por sessão; vários = pedido em lote. Item já pedido não aparece aqui.</p>
      </fieldset>

      <div>
        <label for="rr-person" :class="LABEL">Quem vai reembolsar</label>
        <input id="rr-person" v-model="person" list="rr-payers" required placeholder="Ex.: Unimed" :class="INPUT" />
        <datalist id="rr-payers"><option v-for="p in knownPayers" :key="p" :value="p"></option></datalist>
      </div>

      <div>
        <label for="rr-description" :class="LABEL">Descrição</label>
        <input id="rr-description" v-model="description" :class="INPUT" @input="descriptionTouched = true" />
      </div>

      <div>
        <label :class="LABEL">Valor pedido</label>
        <CurrencyInput v-model="total" required aria-label="Valor pedido" @update:model-value="totalTouched = true" />
        <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Soma dos itens: {{ formatBRL(itemsTotal) }}.
          <button v-if="totalTouched && Math.abs(total - itemsTotal) > 0.005" type="button" class="font-medium text-brand-600 hover:underline dark:text-brand-400" @click="resetTotal">Usar a soma</button>
          <template v-else> Se o plano tem teto por sessão, coloque o valor que vai pedir.</template>
        </p>
      </div>

      <div>
        <label for="rr-notes" :class="LABEL">Observações (opcional)</label>
        <textarea id="rr-notes" v-model="notes" rows="2" placeholder="Ex.: protocolo 123456" class="w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:text-white"></textarea>
      </div>

      <p class="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800/60 dark:text-gray-300">Cria um A receber ligado a esta dívida. As notas fiscais anexadas aqui aparecem lá também.</p>
    </form>
    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" type="submit" form="reimbursement-form" :disabled="saving || !canSave">Criar pedido</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Pedido de reembolso a partir de uma dívida do A pagar: escolhe os itens
// (sessões/NFs), quem paga e o valor, e cria o A receber ligado
// (create_reimbursement_request — supabase/migrations/20261113200000_receivable_payable_link.sql).
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import { formatDateBR } from '@/utils/recurrence';
import {
  availableItems, defaultSelection, selectionTotal, suggestDescription, type RequestableItem,
} from '@/utils/reimbursements';
import type { PayableCard } from './types';

const props = defineProps<{ card: PayableCard | null; knownPayers: string[] }>();
const emit = defineEmits<{ close: []; saved: [] }>();

const INPUT = 'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white';
const LABEL = 'mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300';
// Mensagens do banco (create_reimbursement_request) que já estão prontas pra tela.
const KNOWN_ERRORS = [
  'Algum item já tem reembolso pedido',
  'Escolha ao menos um item',
  'Informe um valor maior que zero',
  'Informe quem vai reembolsar',
  'Item não pertence a esta dívida',
];

const { success, error: showError } = useToast();

const selected = ref<string[]>([]);
const person = ref('');
const description = ref('');
const descriptionTouched = ref(false);
const total = ref(0);
const totalTouched = ref(false);
const notes = ref('');
const saving = ref(false);

const allItems = computed<RequestableItem[]>(() => {
  const card = props.card;
  if (!card) return [];
  return card.summary.items.map((i) => ({
    id: i.id,
    description: i.description,
    amount: i.amount,
    due_date: i.due_date,
    status: i.status,
    requested: card.requestedItemIds.has(i.id),
  }));
});
const items = computed(() => availableItems(allItems.value));
const itemsTotal = computed(() => selectionTotal(items.value, selected.value));
const canSave = computed(() => selected.value.length > 0 && person.value.trim().length > 0 && total.value > 0);

// Abriu (ou trocou de dívida): rascunho do zero.
watch(() => props.card?.id, (id) => {
  if (!id) return;
  selected.value = defaultSelection(allItems.value);
  person.value = props.card?.reimbursement.payers[0] ?? props.knownPayers[0] ?? '';
  descriptionTouched.value = false;
  totalTouched.value = false;
  notes.value = '';
  description.value = suggestDescription(props.card?.creditor ?? '', items.value, selected.value);
  total.value = itemsTotal.value;
}, { immediate: true });

// Valor e descrição acompanham a seleção até a pessoa mexer neles.
watch(selected, () => {
  if (!totalTouched.value) total.value = itemsTotal.value;
  if (!descriptionTouched.value) description.value = suggestDescription(props.card?.creditor ?? '', items.value, selected.value);
});

const resetTotal = () => {
  total.value = itemsTotal.value;
  totalTouched.value = false;
};

const save = async () => {
  const card = props.card;
  if (!card || !canSave.value) return;
  saving.value = true;
  try {
    const { error } = await supabase.rpc('create_reimbursement_request', {
      p_payable_id: card.id,
      p_item_ids: selected.value,
      p_person: person.value.trim(),
      p_total: total.value,
      p_description: description.value.trim() || null,
      p_notes: notes.value.trim() || null,
    });
    if (error) throw error;
    success(`Pedido de reembolso de ${formatBRL(total.value)} criado no A receber.`);
    emit('saved');
  } catch (err) {
    console.error('Erro ao pedir reembolso:', err);
    const message = (err as { message?: string })?.message ?? '';
    showError(KNOWN_ERRORS.includes(message) ? `${message}.` : 'Não foi possível criar o pedido de reembolso.');
  } finally {
    saving.value = false;
  }
};
</script>
