<template>
  <div class="relative" v-click-outside="() => (open = false)">
    <button
      type="button"
      @click="open = !open"
      class="h-9 w-full flex items-center justify-between px-3 rounded-md border border-gray-300 bg-white text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-1 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white/90"
    >
      <span class="truncate">{{ selectedLabel }}</span>
      <svg
        class="w-4 h-4 text-gray-400 shrink-0 transition-transform"
        :class="{ 'rotate-180': open }"
        fill="none" stroke="currentColor" viewBox="0 0 24 24"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <div
      v-if="open"
      class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg overflow-hidden dark:bg-gray-800 dark:border-gray-600"
    >
      <div
        v-for="opt in options" :key="opt.value"
        @click="select(opt.value)"
        class="px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700"
        :class="opt.value === modelValue ? 'text-brand-600 dark:text-brand-400 font-medium' : 'text-gray-800 dark:text-white/90'"
      >
        {{ opt.label }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Select customizado pra listas curtas fixas (ex: Unidade em ItemModal.vue)
// — o <select> nativo abre o picker do sistema, que no mobile aparece
// minúsculo/longe do campo em vez de logo abaixo dele. Sem busca/criação
// (diferente do ColorEntityPicker) porque a lista é pequena e fechada.
import { ref, computed } from 'vue';
import vClickOutside from '@/components/common/v-click-outside.vue';

interface UnitSelectOption {
  value: string;
  label: string;
}

const props = defineProps<{
  modelValue: string;
  options: UnitSelectOption[];
}>();

const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const open = ref(false);

const selectedLabel = computed(() => props.options.find((o) => o.value === props.modelValue)?.label ?? props.modelValue);

const select = (value: string) => {
  emit('update:modelValue', value);
  open.value = false;
};
</script>
