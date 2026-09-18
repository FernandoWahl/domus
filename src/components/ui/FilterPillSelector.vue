<template>
  <div>
    <!-- Desktop: tabs completas lado a lado -->
    <div class="hidden sm:block">
      <PillTabs :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)" :options="options" :wrap="wrap" />
    </div>

    <!-- Mobile: pill única que abre um seletor (bottom sheet) — evita N
         tabs lado a lado estourando a tela em telas estreitas. -->
    <button
      type="button"
      class="sm:hidden shrink-0 inline-flex h-9 items-center gap-1.5 rounded-full bg-gray-100 px-3.5 text-sm font-medium dark:bg-gray-800"
      :class="current?.activeColor || 'text-brand-600 dark:text-brand-400'"
      @click="showSheet = true"
    >
      <VIcon v-if="current?.icon" :name="current.icon" class="w-3.5 h-3.5" />
      {{ current?.label }}
      <span v-if="current?.count !== undefined" class="text-xs text-gray-400 dark:text-gray-500">{{ current.count }}</span>
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <ActionSheet :show="showSheet" :title="sheetTitle" @close="showSheet = false">
      <button
        v-for="opt in options"
        :key="opt.value"
        type="button"
        @click="$emit('update:modelValue', opt.value); showSheet = false"
        class="flex items-center justify-between gap-3 px-3 py-3 text-left text-sm font-medium rounded-lg hover:bg-gray-100 dark:hover:bg-white/5"
        :class="modelValue === opt.value ? (opt.activeColor || 'text-brand-600 dark:text-brand-400') : 'text-gray-700 dark:text-gray-300'"
      >
        <span class="flex items-center gap-2">
          <VIcon v-if="opt.icon" :name="opt.icon" class="w-4 h-4 shrink-0" />
          {{ opt.label }}
        </span>
        <span v-if="opt.count !== undefined" class="text-xs text-gray-400 dark:text-gray-500">{{ opt.count }}</span>
      </button>
    </ActionSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import PillTabs from './PillTabs.vue'
import ActionSheet from '../common/ActionSheet.vue'

interface Option {
  value: string
  label: string
  activeColor?: string
  count?: number
  icon?: string
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: Option[]
    sheetTitle?: string
    wrap?: boolean
  }>(),
  { wrap: false }
)

defineEmits<{ 'update:modelValue': [value: string] }>()

const showSheet = ref(false)

const current = computed(() => props.options.find(o => o.value === props.modelValue) || props.options[0])
</script>
