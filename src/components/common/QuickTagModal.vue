<template>
  <BaseModal :show="show" size="sm" :full-screen-on-mobile="false" z-index-class="z-[100000]" title="Nova Tag" @close="$emit('close')" :footer-close="false">
    <form class="space-y-4" @submit.prevent="save">
      <div>
        <label for="quick-tag-name" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
        <input
          id="quick-tag-name"
          ref="nameInput"
          v-model="name"
          type="text"
          required
          maxlength="60"
          placeholder="Ex: Viagem, Reforma, Trabalho"
          class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90"
        />
      </div>
      <ColorSwatchPicker :model-value="color" @update:model-value="(v) => (color = v || color)" />
      <p v-if="errorMessage" class="text-sm text-red-500">{{ errorMessage }}</p>
    </form>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" :disabled="saving || !name.trim()" :on-click="save">
          {{ saving ? 'Salvando...' : 'Criar e selecionar' }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import ColorSwatchPicker from '@/components/common/ColorSwatchPicker.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { friendlyInsertError, randomPresetColor } from '@/components/common/quickCreate';

export interface CreatedTag { id: string; name: string; color: string }

const props = defineProps<{ show: boolean; initialName?: string }>();
const emit = defineEmits<{ close: []; created: [tag: CreatedTag] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success: toastSuccess } = useToast();

const name = ref('');
const color = ref(randomPresetColor());
const saving = ref(false);
const errorMessage = ref('');
const nameInput = ref<HTMLInputElement | null>(null);

watch(() => props.show, async (isShown) => {
  if (!isShown) return;
  name.value = props.initialName?.trim() || '';
  color.value = randomPresetColor();
  errorMessage.value = '';
  await nextTick();
  nameInput.value?.focus();
});

const save = async () => {
  const trimmed = name.value.trim();
  if (!trimmed || !currentWorkspace.value || saving.value) return;
  saving.value = true;
  errorMessage.value = '';
  try {
    const { data, error } = await supabase
      .from('tags')
      .insert({ name: trimmed, color: color.value, workspace_id: currentWorkspace.value.id })
      .select('id, name, color')
      .single();
    if (error) throw error;
    toastSuccess(`Tag "${data.name}" criada e selecionada.`);
    emit('created', data as CreatedTag);
    emit('close');
  } catch (err) {
    errorMessage.value = friendlyInsertError(err, 'tag');
  } finally {
    saving.value = false;
  }
};
</script>
