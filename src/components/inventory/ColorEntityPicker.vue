<template>
  <div class="relative">
    <span class="absolute left-0 top-1/2 -translate-y-1/2 px-2.5 py-2 text-gray-500 dark:text-gray-400">
      <div v-if="selectedOption" class="w-3.5 h-3.5 rounded-full shrink-0" :style="{ backgroundColor: selectedOption.color || '#6366f1' }"></div>
      <VIcon v-else :name="icon" class="w-4 h-4" />
    </span>
    <input
      v-model="search"
      @focus="onFocus"
      @blur="onBlur"
      @input="filter"
      type="text"
      :placeholder="placeholder"
      :aria-label="placeholder.replace(/\.+$/, '')"
      autocomplete="off"
      class="h-9 w-full rounded-md border border-gray-300 bg-white pl-8 pr-2 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-1 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white/90"
    />

    <div
      v-if="showDropdown"
      class="absolute z-50 w-full min-w-[200px] mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
    >
      <div
        @mousedown="select(null)"
        class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
      >
        <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
          <VIcon :name="icon" class="w-3.5 h-3.5 text-gray-400" />
        </div>
        <span class="text-gray-500 dark:text-gray-400">{{ emptyLabel }}</span>
      </div>
      <div
        v-for="option in filteredOptions"
        :key="option.id"
        @mousedown="select(option)"
        class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
      >
        <div class="w-3.5 h-3.5 rounded-full shrink-0 mr-3" :style="{ backgroundColor: option.color || '#6366f1' }"></div>
        <span class="text-gray-900 dark:text-white truncate">{{ option.name }}</span>
      </div>
      <div v-if="filteredOptions.length === 0" class="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">
        Nenhum resultado
      </div>
      <div
        v-if="canCreate"
        @mousedown="handleCreate"
        class="flex items-center gap-2 px-3 py-2 border-t border-gray-100 dark:border-gray-700 text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 cursor-pointer font-medium"
      >
        <VIcon name="fa-plus" class="w-3 h-3 shrink-0" />
        <span class="truncate">Criar "{{ search }}"</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Mesmo padrão visual/UX do AccountPicker.vue (busca + dropdown), com 1
// adição: linha "Criar ..." no fim quando o texto digitado não bate com
// nenhuma opção existente — cria inline sem precisar sair do formulário.
// Componente só emite, quem grava de fato (insert em estoque_brands/
// estoque_locations) é o pai.
import { ref, computed, watch } from 'vue';

interface Option {
  id: string;
  name: string;
  color?: string | null;
}

const props = withDefaults(defineProps<{
  modelValue: string | null;
  options: Option[];
  placeholder?: string;
  emptyLabel?: string;
  icon?: string;
}>(), {
  placeholder: 'Buscar...',
  emptyLabel: 'Nenhum',
  icon: 'fa-tag',
});

const emit = defineEmits<{ 'update:modelValue': [value: string | null]; create: [name: string] }>();

const search = ref('');
const showDropdown = ref(false);
const filteredOptions = ref<Option[]>([]);

const selectedOption = computed(() => props.options.find((o) => o.id === props.modelValue) ?? null);

const canCreate = computed(() => {
  const term = search.value.trim();
  if (!term) return false;
  return !props.options.some((o) => o.name.toLowerCase() === term.toLowerCase());
});

watch(
  () => props.modelValue,
  () => {
    if (!showDropdown.value) search.value = selectedOption.value?.name ?? '';
  },
  { immediate: true },
);

const filter = () => {
  const term = search.value.toLowerCase();
  filteredOptions.value = term ? props.options.filter((o) => o.name.toLowerCase().includes(term)) : props.options;
};

const onFocus = () => {
  search.value = '';
  showDropdown.value = true;
  filter();
};

const onBlur = () => {
  // Espera o @mousedown do item (ou do "criar") processar antes de fechar.
  setTimeout(() => {
    showDropdown.value = false;
    search.value = selectedOption.value?.name ?? '';
  }, 200);
};

const select = (option: Option | null) => {
  emit('update:modelValue', option?.id ?? null);
  search.value = option?.name ?? '';
  showDropdown.value = false;
};

const handleCreate = () => {
  const name = search.value.trim();
  if (!name) return;
  emit('create', name);
  showDropdown.value = false;
};
</script>
