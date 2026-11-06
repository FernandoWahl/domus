<template>
  <div>
    <div
      class="flex items-center gap-3 border-t border-gray-100 py-3 px-5 cursor-pointer dark:border-gray-800 lg:px-6"
      @click="$emit('view-transactions', category)"
    >
      <!-- Slot 1 (20px, sempre presente): chevron pra categoria-raiz com filhos, vazio no resto -->
      <button
        v-if="level === 0 && hasChildren"
        @click.stop="toggleExpanded"
        class="relative w-5 h-5 shrink-0 flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
      >
        <span class="absolute -inset-2.5"></span>
        <svg class="w-4 h-4 transition-transform" :class="{ 'rotate-90': isExpanded }" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
        </svg>
      </button>
      <div v-else class="w-5 h-5 shrink-0"></div>

      <!-- Slot 2 (24px, só subcategoria): conector "└" -->
      <span v-if="level > 0" class="w-6 h-5 shrink-0 flex items-center justify-center text-sm text-gray-300 dark:text-gray-700">└</span>

      <!-- Ícone — mesma largura (20px) em qualquer nível, garante coluna alinhada -->
      <VIcon
        :name="category.icon_slug || 'md-category'"
        class="w-5 h-5 shrink-0"
        :style="{ color: category.color || getTypeColor(category.type) }"
      />

      <!-- Nome + badges + barra mini (mobile) -->
      <div class="flex-1 min-w-0 flex flex-col gap-1.5">
        <div class="flex items-center gap-2 min-w-0">
          <span
            class="truncate text-gray-900 dark:text-white"
            :class="level === 0 ? 'font-medium' : 'text-sm'"
          >
            {{ category.name }}
          </span>
          <span
            v-if="category.is_essential"
            class="shrink-0 px-2 py-0.5 text-[11px] font-medium text-gray-600 bg-gray-200 rounded-full dark:text-gray-400 dark:bg-gray-700"
          >
            Essencial
          </span>
          <span
            v-if="category.is_customized"
            class="shrink-0 px-2 py-0.5 text-[11px] font-medium text-brand-700 bg-brand-500/10 rounded-full dark:text-brand-400"
            title="Categoria padrão personalizada neste espaço"
          >
            Personalizada
          </span>
          <span
            v-if="category.system_key"
            class="shrink-0 px-2 py-0.5 text-[11px] font-medium text-gray-500 border border-gray-200 rounded-full dark:text-gray-400 dark:border-gray-700"
            title="Usada pelo sistema (fatura, transferência, ajuste de saldo) — o nome não pode ser alterado e ela não pode ser removida"
          >
            Sistema
          </span>
          <span v-if="subCountShort" class="hidden shrink-0 text-xs text-gray-400 dark:text-gray-500 sm:inline">
            {{ subCountShort }}
          </span>
        </div>
        <!-- Barra de participação — só no mobile; no desktop vira coluna própria -->
        <div
          v-if="showSpending"
          class="h-[3px] rounded-full bg-gray-100 overflow-hidden dark:bg-gray-800 sm:hidden"
        >
          <div class="h-full rounded-full" :style="{ width: shareWidth, background: category.color || getTypeColor(category.type) }"></div>
        </div>
      </div>

      <!-- Participação — só desktop -->
      <div v-if="showSpending" class="hidden shrink-0 items-center gap-3 w-[240px] sm:flex">
        <div class="h-1 flex-1 rounded-full bg-gray-100 overflow-hidden dark:bg-gray-800">
          <div
            class="h-full rounded-full"
            :style="{ width: shareWidth, background: category.color || getTypeColor(category.type), opacity: level === 0 ? 1 : 0.6 }"
          ></div>
        </div>
        <span
          class="w-9 shrink-0 text-right text-xs text-gray-400 dark:text-gray-500"
          :title="displayedShare === null ? 'Pagamento de fatura: não entra no total do mês (as compras já estão nas categorias delas)' : undefined"
        >{{ shareLabel }}</span>
      </div>

      <!-- Valor -->
      <div v-if="showSpending" class="flex shrink-0 flex-col items-end sm:w-28">
        <span class="font-semibold text-gray-900 tabular-nums dark:text-white" :class="level > 0 ? 'text-sm' : ''">
          {{ formatCurrency(displayedSpending) }}
        </span>
        <span v-if="subCountShort" class="text-[11px] text-gray-400 dark:text-gray-500 sm:hidden">{{ subCountShort }}</span>
      </div>

      <!-- Ações — mobile: menu único (bottom sheet) -->
      <button v-role="category.type === 'estoque' ? null : 'finance'"
        class="shrink-0 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 sm:hidden"
        title="Mais ações"
        @click.stop="showSheet = true"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
        </svg>
      </button>

      <!-- Ações — desktop: botões visíveis na linha -->
      <div v-role="category.type === 'estoque' ? null : 'finance'" class="hidden shrink-0 items-center justify-end gap-1 sm:flex sm:w-20" @click.stop>
        <button
          v-if="level === 0 && !hiddenMode"
          @click="$emit('create-child', category)"
          class="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-500 hover:text-green-600 dark:bg-gray-800 dark:text-gray-400 dark:hover:text-green-400"
          title="Adicionar subcategoria"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </button>

        <DropdownMenu
          buttonClass="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-500 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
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
                v-if="hiddenMode"
                @click="$emit('unhide', category)"
                class="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 whitespace-nowrap"
              >
                <ActionIcon name="sync" />
                Restaurar
              </button>
              <button
                v-if="!hiddenMode"
                @click="$emit('edit', category)"
                class="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 whitespace-nowrap"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Editar
              </button>
              <button
                v-if="!hiddenMode && category.is_customized"
                @click="$emit('restore-default', category)"
                class="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5 whitespace-nowrap"
              >
                <ActionIcon name="sync" />
                Restaurar padrão
              </button>
              <button
                v-if="canRemove"
                @click="$emit('delete', category)"
                class="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-red-600 rounded-lg hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/10 whitespace-nowrap"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                {{ removeLabel }}
              </button>
            </div>
          </template>
        </DropdownMenu>
      </div>
    </div>

    <!-- Bottom sheet de ações — mobile -->
    <ActionSheet :show="showSheet" :title="category.name" @close="showSheet = false">
      <button
        v-if="hiddenMode"
        @click="showSheet = false; $emit('unhide', category)"
        class="flex items-center gap-3 px-3 py-3 text-left text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
      >
        <ActionIcon name="sync" class="!h-5 !w-5" />
        Restaurar
      </button>
      <button
        v-if="level === 0 && !hiddenMode"
        @click="showSheet = false; $emit('create-child', category)"
        class="flex items-center gap-3 px-3 py-3 text-left text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
        Nova subcategoria
      </button>
      <button
        v-if="!hiddenMode"
        @click="showSheet = false; $emit('edit', category)"
        class="flex items-center gap-3 px-3 py-3 text-left text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
        Editar
      </button>
      <button
        v-if="!hiddenMode && category.is_customized"
        @click="showSheet = false; $emit('restore-default', category)"
        class="flex items-center gap-3 px-3 py-3 text-left text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
      >
        <ActionIcon name="sync" class="!h-5 !w-5" />
        Restaurar padrão
      </button>
      <button
        v-if="canRemove"
        @click="showSheet = false; $emit('delete', category)"
        class="flex items-center gap-3 px-3 py-3 text-left text-sm font-medium text-red-600 rounded-lg hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/10"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
        {{ removeLabel }}
      </button>
    </ActionSheet>

    <!-- Subcategorias — fundo levemente diferenciado pra agrupar visualmente -->
    <div v-if="hasChildren && isExpanded" class="bg-gray-50/60 dark:bg-white/[0.02]">
      <CategoryItem
        v-for="child in category.children"
        :key="child.id"
        :category="child"
        :level="level + 1"
        :hidden-mode="hiddenMode"
        @edit="$emit('edit', $event)"
        @delete="$emit('delete', $event)"
        @create-child="$emit('create-child', $event)"
        @view-transactions="$emit('view-transactions', $event)"
        @restore-default="$emit('restore-default', $event)"
        @unhide="$emit('unhide', $event)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import DropdownMenu from '@/components/common/DropdownMenu.vue'
import ActionSheet from '@/components/common/ActionSheet.vue'
import ActionIcon from '@/components/ui/ActionIcon.vue'

const props = defineProps<{
  category: any
  level: number
  // Lista "Ocultas": só a ação Restaurar.
  hiddenMode?: boolean
  // Busca ativa na tela: abre pra mostrar as subcategorias que bateram.
  expanded?: boolean
}>()

defineEmits<{
  edit: [category: any]
  delete: [category: any]
  'create-child': [category: any]
  'view-transactions': [category: any]
  'restore-default': [category: any]
  unhide: [category: any]
}>()

// Categoria de sistema não sai; padrão "sai" ocultando só neste espaço;
// própria é excluída de verdade.
const canRemove = computed(() => !props.hiddenMode && !props.category.system_key)
const removeLabel = computed(() => (props.category.is_global ? 'Ocultar' : 'Excluir'))

const isExpanded = ref(false)
watch(() => props.expanded, (open) => { if (open) isExpanded.value = true }, { immediate: true })
const showSheet = ref(false)

const toggleExpanded = () => {
  isExpanded.value = !isExpanded.value
}

const hasChildren = computed(() => !!props.category.children?.length)

const showSpending = computed(() => props.category.type !== 'estoque' && props.category.type !== 'goal')

const subCountShort = computed(() => {
  const count = props.category.children?.length || 0
  if (!count) return ''
  return count === 1 ? '1 sub' : `${count} subs`
})

// Fechada com subcategorias: valor e participação do grupo inteiro (ela +
// filhas). Aberta: só o próprio — cada filha mostra o dela logo abaixo.
const showsGroup = computed(() => hasChildren.value && !isExpanded.value && props.category.group_spending != null)
const displayedSpending = computed(() => (showsGroup.value ? props.category.group_spending : props.category.current_spending) || 0)
// share null = não entra no total do mês (pagamento de fatura): mostra "—".
const displayedShare = computed<number | null>(() => {
  const share = showsGroup.value ? props.category.group_share : props.category.share
  return share === null ? null : share || 0
})
const shareLabel = computed(() => (displayedShare.value === null ? '—' : `${Math.round(displayedShare.value)}%`))
const shareWidth = computed(() => `${displayedShare.value ?? 0}%`)

const getTypeColor = (type: string) => {
  const colors: Record<string, string> = {
    expense: '#ef4444',
    income: '#22c55e',
    estoque: '#f59e0b',
    goal: '#8b5cf6',
  }
  return colors[type] || '#6b7280'
}

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}
</script>
