<template>
  <div class="flex flex-col gap-3">
    <div class="relative">
      <svg class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
      <input aria-label="Buscar marcas"
        v-model="search"
        type="text"
        placeholder="Buscar marcas..."
        class="h-11 w-full rounded-lg border border-gray-300 pl-10 pr-4 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
      />
    </div>
    <div class="flex max-h-[45vh] flex-col gap-0.5 overflow-y-auto custom-scrollbar">
      <button
        v-for="brand in filteredBrands"
        :key="brand.id"
        type="button"
        class="flex items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/[0.04]"
        @click="toggleBrand(brand.id)"
      >
        <span
          class="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border transition-colors"
          :class="modelValue.includes(brand.id) ? 'border-brand-500 bg-brand-500' : 'border-gray-300 dark:border-gray-600'"
        >
          <svg v-if="modelValue.includes(brand.id)" class="h-3 w-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
        </span>
        <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ backgroundColor: brand.color || '#6366f1' }"></span>
        <span class="truncate text-sm text-gray-700 dark:text-gray-300">{{ brand.name }}</span>
      </button>
      <p v-if="filteredBrands.length === 0" class="py-4 text-center text-xs text-gray-400">Nenhuma marca encontrada</p>
    </div>
    <button
      v-if="modelValue.length > 0"
      type="button"
      class="inline-flex items-center justify-center gap-1.5 py-1 text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
      @click="emit('update:modelValue', [])"
    ><ActionIcon name="filter" size="sm" />Limpar marcas</button>
  </div>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Conteúdo do filtro de marca, usado dentro do FiltersModal (uma tela por
// filtro), só no Estoque.
import { ref, computed } from 'vue';

interface Brand {
  id: string;
  name: string;
  color?: string | null;
}

const props = defineProps<{
  modelValue: string[];
  brands: Brand[];
}>();

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();

const search = ref('');

const filteredBrands = computed(() => props.brands.filter((b) => b.name.toLowerCase().includes(search.value.toLowerCase())));

const toggleBrand = (brandId: string) => {
  emit('update:modelValue', props.modelValue.includes(brandId) ? props.modelValue.filter((id) => id !== brandId) : [...props.modelValue, brandId]);
};
</script>
