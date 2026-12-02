<template>
  <div class="flex flex-col gap-3">
    <div class="relative">
      <svg class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
      <input aria-label="Buscar tags"
        v-model="search"
        type="text"
        placeholder="Buscar tags..."
        class="h-11 w-full rounded-lg border border-gray-300 pl-10 pr-4 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
      />
    </div>
    <div class="flex max-h-[45vh] flex-col gap-0.5 overflow-y-auto custom-scrollbar">
      <button
        v-for="tag in filteredTags"
        :key="tag.id"
        type="button"
        class="flex items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/[0.04]"
        @click="toggleTag(tag.id)"
      >
        <span
          class="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border transition-colors"
          :class="modelValue.includes(tag.id) ? 'border-brand-500 bg-brand-500' : 'border-gray-300 dark:border-gray-600'"
        >
          <svg v-if="modelValue.includes(tag.id)" class="h-3 w-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
        </span>
        <span class="rounded px-1.5 py-0.5 text-[10px] font-medium text-white" :style="{ backgroundColor: tag.color || '#64748b' }">#{{ tag.name }}</span>
      </button>
      <p v-if="filteredTags.length === 0" class="py-4 text-center text-xs text-gray-400">Nenhuma tag encontrada</p>
    </div>
    <button
      v-if="modelValue.length > 0"
      type="button"
      class="inline-flex items-center justify-center gap-1.5 py-1 text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
      @click="emit('update:modelValue', [])"
    ><ActionIcon name="filter" size="sm" />Limpar tags</button>
  </div>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Conteúdo do filtro de tags, usado dentro do FiltersModal (uma tela por
// filtro). Não confundir com TagMultiSelect.vue, que ATRIBUI tags a um
// registro num form.
import { ref, computed } from 'vue';

interface Tag {
  id: string;
  name: string;
  color?: string | null;
}

const props = defineProps<{
  modelValue: string[];
  tags: Tag[];
}>();

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();

const search = ref('');

const filteredTags = computed(() => props.tags.filter((t) => t.name.toLowerCase().includes(search.value.toLowerCase())));

const toggleTag = (tagId: string) => {
  emit('update:modelValue', props.modelValue.includes(tagId) ? props.modelValue.filter((id) => id !== tagId) : [...props.modelValue, tagId]);
};
</script>
