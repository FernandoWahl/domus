<template>
  <div class="relative" v-click-outside="close">
    <button
      type="button"
      @click="isOpen = !isOpen"
      class="h-11 w-full flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
      :class="{ 'border-brand-500 ring-1 ring-brand-500': isOpen || modelValue.length > 0 }"
    >
      <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>
      <span>Categorias</span>
      <span v-if="modelValue.length" class="bg-brand-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
        {{ modelValue.length }}
      </span>
      <svg class="w-3 h-3 text-gray-400 ml-auto transition-transform" :class="{ 'rotate-180': isOpen }" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
    </button>

    <div
      v-if="isOpen"
      class="absolute z-20 mt-2 w-full bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-100 dark:border-gray-700 p-2"
    >
      <!-- Search inside Dropdown -->
      <div class="relative mb-2">
        <input
          v-model="search"
          type="text"
          placeholder="Buscar categorias..."
          class="w-full pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 focus:outline-none focus:border-brand-500"
        />
        <svg class="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
      </div>

      <!-- Category List -->
      <div class="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
        <div
          v-for="category in filteredCategories"
          :key="category.id"
          class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded cursor-pointer"
          @click="toggleCategory(category.id)"
        >
          <div
            class="w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0"
            :class="modelValue.includes(category.id) ? 'bg-brand-500 border-brand-500' : 'border-gray-300 dark:border-gray-600'"
          >
            <svg v-if="modelValue.includes(category.id)" class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
          </div>
          <div class="w-5 h-5 rounded flex items-center justify-center shrink-0" :style="{ backgroundColor: category.color || '#6b7280' }">
            <VIcon :name="category.icon_slug || 'md-category'" class="w-3 h-3 text-white" />
          </div>
          <span class="text-gray-700 dark:text-gray-300 truncate">
            {{ category.name }}
          </span>
        </div>
        <div v-if="filteredCategories.length === 0" class="text-xs text-gray-400 text-center py-2">
          Nenhuma categoria encontrada
        </div>
      </div>

      <!-- Clear Button -->
      <div v-if="modelValue.length > 0" class="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
        <button
          type="button"
          @click="emit('update:modelValue', [])"
          class="inline-flex items-center gap-1.5 w-full text-xs text-brand-600 hover:text-brand-700 font-medium text-center"
        ><ActionIcon name="filter" size="sm" />
          Limpar Filtros
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Único filtro de categoria do app (dropdown com busca + multi-seleção) —
// usado em toda tela que filtra lista por categoria, em vez de cada uma ter
// seu próprio dropdown (Transactions.vue, Statement.vue e Items.vue tinham o
// mesmo bloco copiado 3x). Mesmo padrão do TagFilter.vue (irmão pra tags).
// Não confundir com CategoryPicker.vue, que é pra ATRIBUIR uma categoria a
// um registro num form (single-select), não filtrar uma lista.
import { ref, computed } from 'vue'
import vClickOutside from './v-click-outside.vue'

interface Category {
  id: string
  name: string
  color?: string | null
  icon_slug?: string | null
}

const props = defineProps<{
  modelValue: string[]
  categories: Category[]
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const isOpen = ref(false)
const search = ref('')

const filteredCategories = computed(() => props.categories.filter((c) => c.name.toLowerCase().includes(search.value.toLowerCase())))

const toggleCategory = (categoryId: string) => {
  emit('update:modelValue', props.modelValue.includes(categoryId) ? props.modelValue.filter((id) => id !== categoryId) : [...props.modelValue, categoryId])
}

const close = () => { isOpen.value = false }
</script>
