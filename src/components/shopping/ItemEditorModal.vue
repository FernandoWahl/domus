<template>
  <BaseModal :show="show" size="md" :title="item ? 'Editar item' : 'Adicionar item'" :footer-close="false" @close="emit('close')">
    <form class="space-y-4" @submit.prevent="submit">
      <div class="space-y-1.5">
        <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Item</span>
        <div class="flex gap-2">
          <EstoqueSearchInput
            ref="searchRef"
            v-model="form.name"
            :workspace-id="workspaceId"
            placeholder="Ex.: 2 kg arroz, leite x4"
            @pick="link"
            @submit="submit"
          />
          <button
            v-if="!item"
            type="button"
            aria-label="Ler código de barras"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
            @click="emit('scan')"
          >
            <BarcodeIcon />
          </button>
        </div>
      </div>

      <div v-if="form.estoque_item_id" class="flex items-center gap-2 rounded-lg bg-blue-light-500/10 px-3 py-2 text-sm">
        <span class="rounded-full bg-blue-light-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-light-600 dark:text-blue-light-300">Estoque</span>
        <span class="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-200">Vinculado a {{ linkedName }}</span>
        <button type="button" class="h-9 text-sm font-medium text-blue-light-600 dark:text-blue-light-300" @click="unlink">Desvincular</button>
      </div>

      <p v-if="duplicate" class="rounded-lg bg-brand-500/10 px-3 py-2 text-sm text-brand-700 dark:text-brand-300">
        Já está na lista<template v-if="duplicate.quantity"> ({{ formatShoppingQuantity(duplicate.quantity, duplicate.unit) }})</template>. Salvar soma a quantidade.
      </p>

      <details class="group rounded-lg border border-gray-200 dark:border-gray-800" :open="detailsOpen">
        <summary class="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm font-semibold text-gray-700 dark:text-gray-200">
          Detalhes <span class="font-normal text-gray-500 dark:text-gray-400">— tudo opcional</span>
        </summary>
        <div class="space-y-4 border-t border-gray-200 p-3 dark:border-gray-800">
          <div class="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
            <label class="space-y-1.5">
              <span class="text-sm text-gray-600 dark:text-gray-300">Quantidade</span>
              <input
                v-model="quantityText"
                inputmode="decimal"
                placeholder="—"
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white"
              />
            </label>
            <div class="space-y-1.5">
              <span class="text-sm text-gray-600 dark:text-gray-300">Unidade</span>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="u in UNITS"
                  :key="u"
                  type="button"
                  class="h-9 rounded-full border px-3 text-sm"
                  :class="form.unit === u ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-600 dark:text-brand-400' : 'border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300'"
                  :aria-pressed="form.unit === u"
                  @click="form.unit = form.unit === u ? null : u"
                >{{ u }}</button>
              </div>
            </div>
          </div>
          <label class="block space-y-1.5">
            <span class="text-sm text-gray-600 dark:text-gray-300">Observação</span>
            <input
              v-model="form.note"
              maxlength="200"
              placeholder="ex.: sem lactose, marca preferida"
              class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:text-white"
            />
          </label>
          <label class="block space-y-1.5">
            <span class="text-sm text-gray-600 dark:text-gray-300">Seção do mercado</span>
            <select
              v-model="form.category_id"
              class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option :value="null">Outros</option>
              <option v-for="s in sections" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
            <span class="block text-xs text-gray-500 dark:text-gray-400">As seções são as categorias do estoque.</span>
          </label>
        </div>
      </details>
    </form>
    <template #footer>
      <div class="flex items-center gap-3">
        <button
          v-if="item"
          type="button"
          class="h-10 rounded-lg border border-red-300 px-3 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10"
          @click="emit('remove', item)"
        >Remover</button>
        <span class="flex-1" />
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => emit('close')">Cancelar</Button>
        <Button variant="primary" size="sm" icon="save" :disabled="saving || !form.name.trim()" :on-click="submit">
          {{ saving ? 'Salvando...' : item ? 'Salvar' : duplicate ? 'Somar na lista' : 'Adicionar' }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Adicionar (com detalhes opcionais) ou editar um item da lista de compras.
import { computed, nextTick, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import EstoqueSearchInput from '@/components/shopping/EstoqueSearchInput.vue';
import BarcodeIcon from '@/components/shopping/BarcodeIcon.vue';
import { formatShoppingQuantity, parseShoppingItem } from '@/utils/shoppingParse';
import type { AddItemInput, EstoqueOption, ItemPatch, Section, ShoppingItem } from '@/composables/useShopping';

const props = defineProps<{
  show: boolean;
  workspaceId: string | null;
  sections: Section[];
  items: ShoppingItem[];
  item?: ShoppingItem | null;
  initialName?: string;
  saving?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  add: [input: AddItemInput];
  update: [item: ShoppingItem, patch: ItemPatch];
  remove: [item: ShoppingItem];
  scan: [];
}>();

const UNITS = ['un', 'kg', 'g', 'L', 'ml', 'pct', 'cx', 'dúzia'];

const searchRef = ref<InstanceType<typeof EstoqueSearchInput> | null>(null);
const form = ref({ name: '', estoque_item_id: null as string | null, category_id: null as string | null, unit: null as string | null, note: '' });
const quantityText = ref('');
const linkedName = ref('');
const detailsOpen = ref(false);

const quantity = computed(() => {
  const n = Number(quantityText.value.replace(',', '.'));
  return quantityText.value.trim() && Number.isFinite(n) && n > 0 ? n : null;
});

watch(() => props.show, async (show) => {
  if (!show) return;
  const it = props.item;
  form.value = {
    name: it?.name ?? props.initialName ?? '',
    estoque_item_id: it?.estoque_item_id ?? null,
    category_id: it?.category_id ?? null,
    unit: it?.unit ?? null,
    note: it?.note ?? '',
  };
  quantityText.value = it?.quantity != null ? String(it.quantity).replace('.', ',') : '';
  linkedName.value = it?.estoque_item_id ? it.name : '';
  detailsOpen.value = !!it && (it.quantity != null || !!it.note || !!it.unit);
  await nextTick();
  searchRef.value?.focus();
});

const link = (o: EstoqueOption) => {
  form.value.name = o.name;
  form.value.estoque_item_id = o.id;
  form.value.category_id = form.value.category_id ?? o.category_id;
  linkedName.value = o.name;
  if (!quantityText.value && o.min_quantity > o.stock) quantityText.value = String(o.min_quantity - o.stock);
};

const unlink = () => {
  form.value.estoque_item_id = null;
  linkedName.value = '';
};

// Mesmo item ainda não marcado (vira soma no banco).
const duplicate = computed(() => {
  if (props.item) return null;
  const name = parseShoppingItem(form.value.name).name.toLowerCase();
  return props.items.find((i) => !i.checked && ((form.value.estoque_item_id && i.estoque_item_id === form.value.estoque_item_id) || i.name.toLowerCase() === name)) ?? null;
});

const submit = () => {
  if (!form.value.name.trim() || props.saving) return;
  if (props.item) {
    emit('update', props.item, {
      name: form.value.name.trim(),
      estoque_item_id: form.value.estoque_item_id,
      category_id: form.value.category_id,
      quantity: quantity.value,
      unit: form.value.unit,
      note: form.value.note.trim() || null,
    });
    return;
  }
  // Sem detalhes preenchidos, o texto já pode trazer quantidade/unidade.
  const parsed = form.value.estoque_item_id ? { name: form.value.name, quantity: null, unit: null, note: null } : parseShoppingItem(form.value.name);
  emit('add', {
    name: parsed.name,
    estoque_item_id: form.value.estoque_item_id,
    category_id: form.value.category_id,
    quantity: quantity.value ?? parsed.quantity,
    unit: form.value.unit ?? parsed.unit,
    note: form.value.note.trim() || parsed.note,
  });
};
</script>
