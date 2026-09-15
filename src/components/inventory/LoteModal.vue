<template>
  <BaseModal :show="show" size="sm" :title="loteToEdit ? 'Editar Lote' : 'Novo Lote'" @close="$emit('close')" :footer-close="false">
    <div class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Quantidade</label>
        <input
          v-model.number="form.quantity"
          type="number" min="0" step="0.01"
          class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
        />
      </div>

      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Validade (opcional)</label>
        <DateInput v-model="form.expiration_date" />
      </div>

      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Comprado em</label>
        <DateInput v-model="form.purchased_at" />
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
          <Button variant="primary" size="sm" icon="save" :disabled="saving || !form.quantity" :on-click="handleSave">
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
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';

interface Lote {
  id: string;
  item_id: string;
  workspace_id: string;
  quantity: number;
  expiration_date: string | null;
  purchased_at: string | null;
}

const props = defineProps<{
  show: boolean;
  itemId: string | null;
  workspaceId: string | null;
  loteToEdit: Lote | null;
}>();

const emit = defineEmits<{ close: []; saved: []; deleted: [] }>();

const { success: toastSuccess, error: toastError } = useToast();

const saving = ref(false);
const form = ref({ quantity: 1, expiration_date: '', purchased_at: new Date().toISOString().slice(0, 10) });

watch(() => props.show, (isShown) => {
  if (!isShown) return;
  if (props.loteToEdit) {
    form.value = {
      quantity: Number(props.loteToEdit.quantity),
      expiration_date: props.loteToEdit.expiration_date || '',
      purchased_at: props.loteToEdit.purchased_at || new Date().toISOString().slice(0, 10),
    };
  } else {
    form.value = { quantity: 1, expiration_date: '', purchased_at: new Date().toISOString().slice(0, 10) };
  }
});

const handleSave = async () => {
  if (!props.itemId || !props.workspaceId || !form.value.quantity) return;
  saving.value = true;
  try {
    const payload = {
      item_id: props.itemId,
      workspace_id: props.workspaceId,
      quantity: form.value.quantity,
      expiration_date: form.value.expiration_date || null,
      purchased_at: form.value.purchased_at || null,
    };
    const { error } = props.loteToEdit
      ? await supabase.from('estoque_lotes').update(payload).eq('id', props.loteToEdit.id)
      : await supabase.from('estoque_lotes').insert(payload);
    if (error) throw error;
    toastSuccess(props.loteToEdit ? 'Lote atualizado.' : 'Lote adicionado.');
    emit('saved');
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
