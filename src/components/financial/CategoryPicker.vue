<template>
  <div class="flex gap-1.5">
  <div ref="triggerRef" class="relative flex-1 min-w-0">
    <span class="absolute left-0 top-1/2 -translate-y-1/2 px-2.5 py-2 text-gray-500 dark:text-gray-400">
      <div v-if="selectedCategory" class="w-4 h-4 rounded overflow-hidden flex items-center justify-center" :style="{ backgroundColor: selectedCategory.color ?? undefined }">
        <VIcon :name="selectedCategory.icon_slug || 'fa-tag'" class="w-2.5 h-2.5 text-white" />
      </div>
      <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
      </svg>
    </span>
    <input aria-label="Buscar categoria"
      v-model="search"
      @focus="onFocus"
      @blur="onBlur"
      @input="filterCategories"
      type="text"
      placeholder="Buscar categoria..."
      autocomplete="off"
      :class="compact ? 'h-9 rounded-md' : 'h-11 rounded-lg'"
      class="w-full border border-gray-300 bg-white pl-8 pr-2 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-1 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white/90"
    />

    <Teleport to="body">
      <div
        v-if="showDropdown"
        ref="panelRef"
        :style="panelStyle"
        class="min-w-[200px] bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600 z-[100050]"
      >
        <div
          @mousedown="selectCategory(null)"
          class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
        >
          <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
            <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
            </svg>
          </div>
          <span class="text-gray-500 dark:text-gray-400">Nenhuma categoria</span>
        </div>
        <div
          v-for="category in filteredCategories"
          :key="category.id"
          @mousedown="selectCategory(category)"
          class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
          :class="{ 'pl-8': category.parent_id }"
        >
          <div class="w-6 h-6 rounded-lg mr-3 flex items-center justify-center shrink-0" :style="{ backgroundColor: category.color ?? undefined }">
            <VIcon :name="category.icon_slug || 'fa-tag'" class="w-4 h-4 text-white" />
          </div>
          <span class="text-gray-900 dark:text-white truncate">{{ category.name }}</span>
        </div>
        <div v-if="filteredCategories.length === 0" class="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">
          Nenhuma categoria encontrada
        </div>
        <div
          v-if="allowCreate && lastTyped.trim()"
          @mousedown="openCreate"
          class="flex items-center gap-2 px-3 py-2 border-t border-gray-100 dark:border-gray-700 text-sm text-brand-600 dark:text-brand-400 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
        >
          <VIcon name="fa-plus" class="w-3 h-3" />
          Criar categoria "{{ lastTyped.trim() }}"
        </div>
      </div>
    </Teleport>
  </div>
  <button
    v-if="allowCreate"
    type="button"
    class="shrink-0 flex items-center justify-center border border-gray-300 text-gray-500 hover:border-brand-500 hover:text-brand-600 dark:border-gray-600 dark:text-gray-400 dark:hover:text-brand-400"
    :class="compact ? 'h-9 w-9 rounded-md' : 'h-11 w-11 rounded-lg'"
    title="Nova categoria"
    aria-label="Nova categoria"
    @click="openCreate"
  >
    <VIcon name="fa-plus" class="w-3.5 h-3.5" />
  </button>
  <QuickCategoryModal
    v-if="allowCreate"
    :show="showCreate"
    :type="type"
    :categories="categories"
    :initial-name="createInitialName"
    @close="showCreate = false"
    @created="onCreated"
  />
  </div>
</template>

<script setup lang="ts">
// Mesmo padrão visual/UX do seletor de categoria de TransactionModal.vue /
// CardTransactionModal.vue (input com busca + dropdown com ícone/cor,
// incluindo a árvore pai/filho — buildFlatTree + classe pl-8 quando
// parent_id) — virou componente reusável porque precisa de 1 instância
// isolada POR LINHA da tabela de preview do import (Import.vue), coisa que
// o padrão inline original (pensado pra 1 campo de formulário só) não
// suporta direto.
import { ref, computed, watch } from 'vue'
import QuickCategoryModal, { type CreatedCategory } from '@/components/common/QuickCategoryModal.vue'
import { useFloatingPanel } from '@/composables/useFloatingPanel'

interface Category {
  id: string
  name: string
  type: 'income' | 'expense' | 'both' | 'estoque' | 'goal'
  color?: string | null
  icon_slug?: string | null
  parent_id?: string | null
  // Categoria padrão oculta no workspace (categories_resolved): fora das
  // opções, mas ainda exibida se já estiver selecionada (lançamento antigo).
  is_hidden?: boolean | null
}

const props = defineProps<{
  modelValue: string | null
  categories: Category[]
  type: 'income' | 'expense' | 'estoque' | 'goal'
  // Mostra o "+" ao lado do campo (e "Criar categoria …" na busca): abre
  // QuickCategoryModal, grava e já seleciona. A tela dona da lista precisa
  // ouvir @created e incluir a categoria em `categories`.
  allowCreate?: boolean
  // Altura reduzida (36px) pra uso dentro de tabela (preview do Import);
  // padrão 44px = mesma altura dos demais campos de formulário.
  compact?: boolean
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string | null]; created: [category: CreatedCategory] }>()

const search = ref('')
const lastTyped = ref('')
const showDropdown = ref(false)
const showCreate = ref(false)
const createInitialName = ref('')
const filteredCategories = ref<Category[]>([])
const triggerRef = ref<HTMLElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const { style: panelStyle } = useFloatingPanel(triggerRef, panelRef, showDropdown)

// 'both' cobre categorias globais compartilhadas entre receita/despesa (ex:
// "Ajuste de Saldo") — os modais originais filtram só por igualdade exata de
// tipo; aqui optei por incluir 'both' de propósito (senão essas categorias
// nunca apareceriam nesse picker). Não se aplica a estoque/objetivo, que têm
// tipo próprio sem equivalente "both".
const availableCategories = computed(() =>
  props.categories.filter((c) => !c.is_hidden && (c.type === props.type || (c.type === 'both' && props.type !== 'estoque' && props.type !== 'goal')))
)

// Mesma função de TransactionModal.vue (buildFlatTree): ordena categoria pai
// seguida imediatamente de cada filha, em vez da ordem crua do array — é o
// que permite a classe `pl-8` (acima) comunicar visualmente a hierarquia.
const buildFlatTree = (list: Category[], parentId: string | null = null): Category[] => {
  const result: Category[] = []
  for (const category of list.filter((c) => (c.parent_id ?? null) === parentId)) {
    result.push(category)
    result.push(...buildFlatTree(list, category.id))
  }
  return result
}

const selectedCategory = computed(() => props.categories.find((c) => c.id === props.modelValue) ?? null)

// Mantém o texto exibido em dia com o valor externo (categoria pré-preenchida
// da planilha, sugestão de IA aplicada pelo botão da linha etc) — só não
// pisa em cima enquanto o dropdown tá aberto (usuário digitando/buscando).
watch(
  () => props.modelValue,
  () => {
    if (!showDropdown.value) search.value = selectedCategory.value?.name ?? ''
  },
  { immediate: true },
)

const filterCategories = () => {
  lastTyped.value = search.value
  const term = search.value.toLowerCase()
  filteredCategories.value = term
    ? availableCategories.value.filter((c) => c.name.toLowerCase().includes(term))
    : buildFlatTree(availableCategories.value)
}

const onFocus = () => {
  search.value = ''
  lastTyped.value = ''
  showDropdown.value = true
  filterCategories()
}

const onBlur = () => {
  // Espera o @mousedown do item processar antes de fechar (senão o clique
  // no item nunca chega a disparar — mesmo truque do padrão original).
  setTimeout(() => {
    showDropdown.value = false
    search.value = selectedCategory.value?.name ?? ''
  }, 200)
}

const selectCategory = (category: Category | null) => {
  emit('update:modelValue', category?.id ?? null)
  search.value = category?.name ?? ''
  showDropdown.value = false
}

const openCreate = () => {
  // Nome digitado na busca vira sugestão de nome da nova categoria.
  createInitialName.value = lastTyped.value.trim()
  showDropdown.value = false
  showCreate.value = true
}

const onCreated = (category: CreatedCategory) => {
  // `created` antes do update: a tela inclui na lista e o watch de
  // modelValue já encontra a categoria pra mostrar o nome no campo.
  emit('created', category)
  emit('update:modelValue', category.id)
  search.value = category.name
  lastTyped.value = ''
}
</script>
