<template>
  <div class="relative" v-click-outside="close">
    <button
      type="button"
      @click="isOpen = !isOpen"
      class="h-11 w-full flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
      :class="{ 'border-brand-500 ring-1 ring-brand-500': isOpen || modelValue.length > 0 }"
    >
      <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"></path></svg>
      <span>Tags</span>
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
          placeholder="Buscar tags..."
          class="w-full pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 focus:outline-none focus:border-brand-500"
        />
        <svg class="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
      </div>

      <!-- Tag List -->
      <div class="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
        <div
          v-for="tag in filteredTags"
          :key="tag.id"
          class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded cursor-pointer"
          @click="toggleTag(tag.id)"
        >
          <div
            class="w-4 h-4 rounded border flex items-center justify-center transition-colors"
            :class="modelValue.includes(tag.id) ? 'bg-brand-500 border-brand-500' : 'border-gray-300 dark:border-gray-600'"
          >
            <svg v-if="modelValue.includes(tag.id)" class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
          </div>
          <span class="px-1.5 py-0.5 rounded text-[10px] font-medium text-white" :style="{ backgroundColor: tag.color || '#64748b' }">
            #{{ tag.name }}
          </span>
        </div>
        <div v-if="filteredTags.length === 0" class="text-xs text-gray-400 text-center py-2">
          Nenhuma tag encontrada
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
// Único filtro de tags do app (dropdown com busca + multi-seleção) — usado
// em toda tela que filtra lista por tag, em vez de cada uma ter seu próprio
// dropdown (Transactions.vue, Statement.vue e Items.vue tinham o mesmo
// bloco copiado 3x). Não confundir com TagMultiSelect.vue, que é pra
// ATRIBUIR tags a um registro num form, não filtrar uma lista.
import { ref, computed } from 'vue'
import vClickOutside from './v-click-outside.vue'

interface Tag {
  id: string
  name: string
  color?: string | null
}

const props = defineProps<{
  modelValue: string[]
  tags: Tag[]
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const isOpen = ref(false)
const search = ref('')

const filteredTags = computed(() => props.tags.filter((t) => t.name.toLowerCase().includes(search.value.toLowerCase())))

const toggleTag = (tagId: string) => {
  emit('update:modelValue', props.modelValue.includes(tagId) ? props.modelValue.filter((id) => id !== tagId) : [...props.modelValue, tagId])
}

const close = () => { isOpen.value = false }

// Exposto pra abrir o painel de fora (ex: link com ?tag=x navega pra cá,
// abre o modal de filtros e expande esse painel pra mostrar o que foi
// pré-selecionado) — chamado via template ref, já que isOpen é interno.
defineExpose({ open: () => { isOpen.value = true } })
</script>
