<template>
  <BaseModal :show="show" size="sm" :full-screen-on-mobile="false" z-index-class="z-[100000]" :title="`Nova categoria de ${typeLabel}`" @close="$emit('close')" :footer-close="false">
    <form class="space-y-4" @submit.prevent="save">
      <div>
        <label for="quick-category-name" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
        <input
          id="quick-category-name"
          ref="nameInput"
          v-model="name"
          type="text"
          required
          maxlength="60"
          placeholder="Ex: Academia, Pet, Freelance"
          class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90"
        />
      </div>

      <div>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Ícone</label>
        <IconSelector v-model="iconSlug" />
      </div>

      <ColorSwatchPicker :model-value="color" @update:model-value="(v) => (color = v || color)" />

      <div v-if="parentOptions.length > 0">
        <label for="quick-category-parent" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Dentro de (opcional)</label>
        <select
          id="quick-category-parent"
          v-model="parentId"
          class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90"
        >
          <option :value="null">Nenhuma — categoria principal</option>
          <option v-for="parent in parentOptions" :key="parent.id" :value="parent.id">{{ parent.name }}</option>
        </select>
      </div>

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
import { computed, nextTick, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import IconSelector from '@/components/common/IconSelector.vue';
import ColorSwatchPicker from '@/components/common/ColorSwatchPicker.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { friendlyInsertError, randomPresetColor } from '@/components/common/quickCreate';

type CategoryType = 'income' | 'expense' | 'estoque' | 'goal';

export interface CreatedCategory {
  id: string;
  name: string;
  type: CategoryType;
  color: string | null;
  icon_slug: string | null;
  parent_id: string | null;
  workspace_id: string | null;
}

interface CategoryOption { id: string; name: string; type: string; parent_id?: string | null }

const props = defineProps<{
  show: boolean;
  type: CategoryType;
  categories: CategoryOption[];
  initialName?: string;
}>();
const emit = defineEmits<{ close: []; created: [category: CreatedCategory] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success: toastSuccess } = useToast();

const TYPE_LABELS: Record<CategoryType, string> = { income: 'receita', expense: 'despesa', estoque: 'estoque', goal: 'objetivo' };
const typeLabel = computed(() => TYPE_LABELS[props.type]);

// Só categorias principais do mesmo tipo podem ser "pai" (mesma regra da
// tela de Categorias: subcategoria herda o tipo do pai).
const parentOptions = computed(() => props.categories.filter((c) => c.type === props.type && !c.parent_id));

const name = ref('');
const iconSlug = ref('fa-tag');
const color = ref(randomPresetColor());
const parentId = ref<string | null>(null);
const saving = ref(false);
const errorMessage = ref('');
const nameInput = ref<HTMLInputElement | null>(null);

watch(() => props.show, async (isShown) => {
  if (!isShown) return;
  name.value = props.initialName?.trim() || '';
  iconSlug.value = 'fa-tag';
  color.value = randomPresetColor();
  parentId.value = null;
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
      .from('categories')
      .insert({
        name: trimmed,
        type: props.type,
        color: color.value,
        icon_slug: iconSlug.value || null,
        parent_id: parentId.value,
        workspace_id: currentWorkspace.value.id,
      })
      .select('id, name, type, color, icon_slug, parent_id, workspace_id')
      .single();
    if (error) throw error;
    toastSuccess(`Categoria "${data.name}" criada e selecionada.`);
    emit('created', data as CreatedCategory);
    emit('close');
  } catch (err) {
    errorMessage.value = friendlyInsertError(err, 'categoria');
  } finally {
    saving.value = false;
  }
};
</script>
