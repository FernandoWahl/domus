<template>
  <div>
    <div 
      class="flex items-center justify-between p-3 bg-gray-50 rounded-lg dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
      :style="{ marginLeft: `${level * 20}px` }"
    >
      <div class="flex items-center gap-3">
        <div class="flex items-center gap-2">
          <!-- Indicador de nível -->
          <div v-if="level > 0" class="w-4 h-px bg-gray-300 dark:bg-gray-600"></div>
          
          <!-- Botão expandir/recolher (só para categorias com filhos) -->
          <button
            v-if="category.children && category.children.length > 0"
            @click="toggleExpanded"
            class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <svg 
              class="w-4 h-4 transition-transform"
              :class="{ 'rotate-90': isExpanded }"
              fill="none" 
              stroke="currentColor" 
              viewBox="0 0 24 24"
            >
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
            </svg>
          </button>
          <div v-else class="w-6 h-6"></div>
          
          <!-- Ícone da categoria ou cor -->
          <div class="flex items-center justify-center w-6 h-6">
            <VIcon 
              v-if="category.icon_slug" 
              :name="category.icon_slug" 
              class="w-5 h-5"
              :style="{ color: category.color || getTypeColor(category.type) }"
            />
            <VIcon 
              v-else 
              name="md-category" 
              class="w-5 h-5"
              :style="{ color: category.color || getTypeColor(category.type) }"
            />
          </div>
          
          <h4 class="font-medium text-gray-900 dark:text-white">
            {{ category.name }}
          </h4>
          
          <!-- Badge essencial -->
          <span 
            v-if="category.is_essential"
            class="px-2 py-1 text-xs font-medium text-gray-600 bg-gray-200 rounded-full dark:text-gray-400 dark:bg-gray-700"
          >
            Essencial
          </span>
        </div>
      </div>
      
      <div class="flex items-center gap-2">

        <!-- Badge de Valor Gasto -->
        <span 
          class="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300"
        >
          {{ formatCurrency(category.current_spending || 0) }}
        </span>
        

        
        <!-- Botões de ação em box cinza -->
        <div class="flex items-center gap-1 px-2 py-1 bg-gray-100 rounded-md dark:bg-gray-700">
        <!-- Botão adicionar subcategoria (só no nível 0) ou espaço invisível -->
        <button
          v-if="level === 0"
          @click="$emit('create-child', category)"
          class="p-1 text-gray-400 hover:text-green-600 dark:hover:text-green-400"
          title="Adicionar subcategoria"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </button>
        <div v-else class="w-6 h-6"></div>
        
        <!-- Dropdown de Ações -->
        <DropdownMenu
          buttonClass="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          menuClass="absolute right-0 z-40 w-52 p-2 space-y-1 bg-white border border-gray-200 top-full rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
        >
          <template #icon>
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
            </svg>
          </template>

          <template #menu>
            <div class="p-1 space-y-1">
              <button
                @click="$emit('view-transactions', category)"
                class="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 whitespace-nowrap"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Ver lançamentos
              </button>

              <button
                @click="$emit('edit', category)"
                class="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 whitespace-nowrap"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Editar
              </button>
              
              <button 
                @click="$emit('delete', category)" 
                class="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-red-600 rounded-lg hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/10 whitespace-nowrap"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Excluir
              </button>
            </div>
          </template>
        </DropdownMenu>
        </div>
      </div>
    </div>
    
    <!-- Subcategorias (só mostra se expandido) -->
    <div 
      v-if="category.children && category.children.length > 0 && isExpanded" 
      class="mt-2 space-y-2"
    >
      <CategoryItem
        v-for="child in category.children"
        :key="child.id"
        :category="child"
        :level="level + 1"
        @edit="$emit('edit', $event)"
        @delete="$emit('delete', $event)"
        @create-child="$emit('create-child', $event)"
        @view-transactions="$emit('view-transactions', $event)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import DropdownMenu from '@/components/common/DropdownMenu.vue'

defineProps<{
  category: any
  level: number
}>()

defineEmits<{
  edit: [category: any]
  delete: [category: any]
  'create-child': [category: any]
  'view-transactions': [category: any]
}>()


const isExpanded = ref(false)

const toggleExpanded = () => {
  isExpanded.value = !isExpanded.value
}



const getTypeColor = (type: string) => {
  const colors: Record<string, string> = {
    'expense': '#ef4444',
    'income': '#22c55e'
  }
  return colors[type] || '#6b7280'
}

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value)
}
</script>
