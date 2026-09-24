<template>
  <BaseModal :show="show" size="sm" :full-screen-on-mobile="false" :title="loteToEdit ? 'Editar Lote' : 'Novo Lote'" @close="$emit('close')" :footer-close="false">
    <div class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Quantidade</label>
        <QuantityStepper v-model="form.quantity" :unit="unit" />
      </div>

      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Validade (opcional)</label>
        <DateInput v-model="form.expiration_date" />
      </div>

      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Comprado em</label>
        <DateInput v-model="form.purchased_at" />
      </div>

      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Preço por unidade (opcional)</label>
        <CurrencyInput v-model="form.unit_price" />
        <p v-if="form.unit_price > 0 && form.quantity > 0" class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
          Total do lote: {{ formatBRL(form.unit_price * form.quantity) }}
        </p>
      </div>
    </div>

    <template #footer>
      <div class="flex justify-between gap-3">
        <Button v-if="loteToEdit" variant="danger" size="sm" icon="delete" :disabled="saving" :on-click="handleDelete">
          Excluir
        </Button>
        <div v-else></div>
        <div class="flex gap-3">
          <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
          <Button
            v-if="fromScanner"
            variant="primary"
            size="sm"
            :disabled="saving || !form.quantity"
            :on-click="() => handleSave(true)"
          >
            {{ saving ? 'Salvando...' : 'Salvar e escanear próximo' }}
          </Button>
          <Button v-else variant="primary" size="sm" icon="save" :disabled="saving || !form.quantity" :on-click="() => handleSave(false)">
            {{ saving ? 'Salvando...' : 'Salvar' }}
          </Button>
        </div>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import DateInput from '@/components/ui/DateInput.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import { formatBRL } from '@/utils/currency';
import QuantityStepper from '@/components/inventory/QuantityStepper.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';

interface Lote {
  id: string;
  item_id: string;
  workspace_id: string;
  quantity: number;
  expiration_date: string | null;
  purchased_at: string | null;
  unit_price?: number | null;
}

const props = defineProps<{
  show: boolean;
  itemId: string | null;
  workspaceId: string | null;
  loteToEdit: Lote | null;
  unit?: string | null;
  // true quando aberto pelo scanner de código de barras — troca "Salvar"
  // por "Salvar e escanear próximo" (emite saved-continue em vez de saved).
  fromScanner?: boolean;
}>();

const emit = defineEmits<{ close: []; saved: []; 'saved-continue': [quantity: number]; deleted: [] }>();

const { success: toastSuccess, error: toastError } = useToast();

const saving = ref(false);
const emptyForm = () => ({ quantity: 1, expiration_date: '', purchased_at: new Date().toISOString().slice(0, 10), unit_price: 0 });
const form = ref(emptyForm());

watch(() => props.show, (isShown) => {
  if (!isShown) return;
  if (props.loteToEdit) {
    form.value = {
      quantity: Number(props.loteToEdit.quantity),
      expiration_date: props.loteToEdit.expiration_date || '',
      purchased_at: props.loteToEdit.purchased_at || new Date().toISOString().slice(0, 10),
      unit_price: Number(props.loteToEdit.unit_price) || 0,
    };
  } else {
    form.value = emptyForm();
  }
});

const handleSave = async (continueScanning: boolean) => {
  if (!props.itemId || !props.workspaceId || !form.value.quantity) return;
  saving.value = true;
  try {
    const payload = {
      item_id: props.itemId,
      workspace_id: props.workspaceId,
      quantity: form.value.quantity,
      expiration_date: form.value.expiration_date || null,
      purchased_at: form.value.purchased_at || null,
      // CurrencyInput devolve 0 quando vazio — preço é opcional, 0 vira null.
      unit_price: form.value.unit_price > 0 ? form.value.unit_price : null,
    };
    const { error } = props.loteToEdit
      ? await supabase.from('estoque_lotes').update(payload).eq('id', props.loteToEdit.id)
      : await supabase.from('estoque_lotes').insert(payload);
    if (error) throw error;
    toastSuccess(props.loteToEdit ? 'Lote atualizado.' : 'Lote adicionado.');
    if (continueScanning) emit('saved-continue', form.value.quantity);
    else emit('saved');
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível salvar o lote.');
  } finally {
    saving.value = false;
  }
};

// estoque_movements.lote_id é ON DELETE SET NULL — excluir o lote não quebra
// o histórico de movimentações, só desvincula o registro do lote apagado.
const handleDelete = async () => {
  if (!props.loteToEdit) return;
  saving.value = true;
  try {
    const { error } = await supabase.from('estoque_lotes').delete().eq('id', props.loteToEdit.id);
    if (error) throw error;
    toastSuccess('Lote excluído.');
    emit('deleted');
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível excluir o lote.');
  } finally {
    saving.value = false;
  }
};
</script>
