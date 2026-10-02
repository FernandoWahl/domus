<template>
  <div class="relative">
    <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
      Ícone (opcional)
    </label>
    
    <button
      type="button"
      @click="showModal = true"
      class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white text-left flex items-center gap-2"
    >
      <VIcon v-if="selectedIcon" :name="selectedIcon" class="text-lg" />
      <span v-else class="w-5 h-5 bg-gray-300 rounded"></span>
      <span class="text-sm text-gray-500">{{ getIconName(selectedIcon) || 'Selecionar ícone' }}</span>
    </button>

    <!-- Modal de seleção — full page abaixo de sm, cartão centralizado a partir dali -->
    <div
      v-if="showModal"
      class="fixed inset-0 flex items-stretch justify-center sm:items-center sm:overflow-y-auto modal z-[99999]"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        @click="showModal = false"
      ></div>
      <div
        class="bg-white dark:bg-gray-900 border-0 sm:border sm:border-gray-200 sm:dark:border-gray-800 p-4 sm:p-6 w-full h-dvh rounded-none sm:rounded-2xl sm:w-[460px] sm:max-w-[90vw] relative z-10 sm:h-auto sm:max-h-[96vh] overflow-y-auto sm:overflow-hidden flex flex-col"
        style="padding-top: max(env(safe-area-inset-top, 0px), 1rem)"
        @click.stop
      >
        <div class="flex items-center justify-between mb-4 shrink-0">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            Selecionar Ícone
          </h3>
          <button
            @click="showModal = false"
            type="button"
            class="flex items-center justify-center w-11 h-11 -m-2.5 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <VIcon name="md-close" class="w-6 h-6" />
          </button>
        </div>

        <!-- Busca -->
        <div class="mb-4 shrink-0">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Buscar ícones..."
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          />
        </div>

        <!-- Grid de ícones por categoria -->
        <div
          class="flex-1 min-h-0 sm:max-h-80 overflow-y-auto space-y-4"
          style="padding-bottom: env(safe-area-inset-bottom, 0px)"
        >
          <div v-for="(icons, categoryName) in filteredCategories" :key="categoryName">
            <h4 class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{{ categoryName }}</h4>
            <div class="grid grid-cols-4 gap-2">
              <button
                v-for="iconData in icons"
                :key="iconData.icon"
                type="button"
                @click.stop="selectIcon(iconData.icon)"
                class="p-3 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg flex flex-col items-center justify-center border border-gray-200 dark:border-gray-700 transition-colors"
                :class="{ 'bg-brand-100 dark:bg-brand-900/30 border-brand-300 dark:border-brand-600': selectedIcon === iconData.icon }"
                :title="iconData.name"
              >
                <VIcon :name="iconData.icon" class="text-xl text-gray-700 dark:text-gray-200" />
                <span class="text-xs text-gray-500 dark:text-gray-400 mt-1 text-center leading-tight">{{ iconData.name }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useOverlayHistory } from '@/composables/useOverlayHistory'
import iconCategoriesData from '@/assets/fontawesome_categories.json'

const props = defineProps<{
  modelValue: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const showModal = ref(false)
useOverlayHistory(showModal, () => { showModal.value = false })
const searchQuery = ref('')

const selectedIcon = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

// Converter dados do JSON para formato usado no componente
const iconCategories = computed(() => {
  const categories: Record<string, any[]> = {}
  iconCategoriesData.categories.forEach((category: any) => {
    categories[category.name] = category.icons
  })
  return categories
})

const filteredCategories = computed(() => {
  if (!searchQuery.value) return iconCategories.value

  const filtered: Record<string, any[]> = {}
  Object.entries(iconCategories.value).forEach(([category, icons]) => {
    const matchingIcons = icons.filter((iconData: any) => {
      const searchTerm = searchQuery.value.toLowerCase()
      return iconData.icon.toLowerCase().includes(searchTerm) ||
             iconData.name.toLowerCase().includes(searchTerm)
    })
    if (matchingIcons.length > 0) {
      filtered[category] = matchingIcons
    }
  })
  return filtered
})

const selectIcon = (icon: string) => {
  selectedIcon.value = icon
  showModal.value = false
}

const getIconName = (icon: string) => {
  if (!icon) return ''
  
  for (const category of iconCategoriesData.categories) {
    const iconData = category.icons.find(i => i.icon === icon)
    if (iconData) return iconData.name
  }
  return icon
}
</script>
