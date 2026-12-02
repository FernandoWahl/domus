<template>
  <div class="flex flex-col gap-3">
    <div class="relative">
      <svg class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
      <input aria-label="Buscar categorias"
        v-model="search"
        type="text"
        placeholder="Buscar categorias..."
        class="h-11 w-full rounded-lg border border-gray-300 pl-10 pr-4 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
      />
    </div>
    <div class="flex max-h-[45vh] flex-col gap-0.5 overflow-y-auto custom-scrollbar">
      <button
        v-for="category in filteredCategories"
        :key="category.id"
        type="button"
        class="flex items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/[0.04]"
        :class="{ 'pl-8': !search && category.parent_id }"
        @click="toggleCategory(category.id)"
      >
        <span
          class="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border transition-colors"
          :class="modelValue.includes(category.id) ? 'border-brand-500 bg-brand-500' : 'border-gray-300 dark:border-gray-600'"
        >
          <svg v-if="modelValue.includes(category.id)" class="h-3 w-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
        </span>
        <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg" :style="{ backgroundColor: category.color || '#6b7280' }">
          <VIcon :name="category.icon_slug || 'md-category'" class="h-3.5 w-3.5 text-white" />
        </span>
        <span class="truncate text-sm text-gray-700 dark:text-gray-300">{{ category.name }}</span>
      </button>
      <p v-if="filteredCategories.length === 0" class="py-4 text-center text-xs text-gray-400">Nenhuma categoria encontrada</p>
    </div>
    <button
      v-if="modelValue.length > 0"
      type="button"
      class="inline-flex items-center justify-center gap-1.5 py-1 text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
      @click="emit('update:modelValue', [])"
    ><ActionIcon name="filter" size="sm" />Limpar categorias</button>
  </div>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Conteúdo do filtro de categoria, usado dentro do FiltersModal (uma tela
// por filtro — ver esse componente). Não confundir com CategoryPicker.vue,
// que ATRIBUI uma categoria a um registro num form (single-select); aqui é
// multi-seleção pra filtrar uma lista. Mesma regra de hierarquia do
// CategoryPicker (pai seguido de cada filha, indentado) — sem ela, três
// telas mostravam a categoria em ordem alfabética crua, sem juntar com a mãe.
import { ref, computed } from 'vue';

interface Category {
  id: string;
  name: string;
  color?: string | null;
  icon_slug?: string | null;
  parent_id?: string | null;
}

const props = defineProps<{
  modelValue: string[];
  categories: Category[];
}>();

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();

const search = ref('');

// Pai seguido de cada filha; tolerante a órfã — categoria cujo pai não está
// na lista (ex.: Extrato só lista categorias já usadas nas transações
// carregadas) vira raiz em vez de sumir.
const buildFlatTree = (list: Category[]): Category[] => {
  const ids = new Set(list.map((c) => c.id));
  const isRoot = (c: Category) => !c.parent_id || !ids.has(c.parent_id);
  const walk = (parentId: string): Category[] =>
    list.filter((c) => c.parent_id === parentId).flatMap((c) => [c, ...walk(c.id)]);
  return list.filter(isRoot).flatMap((root) => [root, ...walk(root.id)]);
};

const filteredCategories = computed(() => {
  const term = search.value.toLowerCase();
  if (!term) return buildFlatTree(props.categories);
  return props.categories.filter((c) => c.name.toLowerCase().includes(term));
});

const toggleCategory = (categoryId: string) => {
  emit('update:modelValue', props.modelValue.includes(categoryId) ? props.modelValue.filter((id) => id !== categoryId) : [...props.modelValue, categoryId]);
};
</script>
