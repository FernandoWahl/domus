<template>
  <fieldset>
    <legend class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
      {{ label }}<span v-if="optional" class="font-normal text-gray-400"> (opcional)</span>
    </legend>
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-if="optional"
        type="button"
        class="w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-110"
        :class="!normalized ? 'border-gray-900 dark:border-white scale-110' : 'border-gray-300 dark:border-gray-600'"
        aria-label="Sem cor"
        title="Sem cor"
        :aria-pressed="!normalized"
        @click="$emit('update:modelValue', null)"
      >
        <span class="block w-4 h-0.5 bg-gray-400 rotate-45"></span>
      </button>
      <button
        v-for="preset in PRESET_COLORS"
        :key="preset"
        type="button"
        class="w-7 h-7 rounded-full border-2 transition-transform hover:scale-110"
        :class="preset === normalized ? 'border-gray-900 dark:border-white scale-110' : 'border-transparent'"
        :style="{ backgroundColor: preset }"
        :aria-label="`Cor ${preset}`"
        :aria-pressed="preset === normalized"
        @click="$emit('update:modelValue', preset)"
      ></button>
      <!-- Outra cor: mostra a cor personalizada escolhida (fora da paleta) -->
      <label
        class="relative w-7 h-7 rounded-full border-2 flex items-center justify-center cursor-pointer overflow-hidden transition-transform hover:scale-110"
        :class="isCustom ? 'border-gray-900 dark:border-white scale-110' : 'border-dashed border-gray-400 dark:border-gray-500'"
        :style="isCustom ? { backgroundColor: normalized ?? undefined } : undefined"
        title="Outra cor"
      >
        <span class="sr-only">Outra cor</span>
        <VIcon v-if="!isCustom" name="fa-plus" class="w-3 h-3 text-gray-400" />
        <input
          type="color"
          :value="normalized || '#6366f1'"
          class="absolute inset-0 opacity-0 cursor-pointer"
          @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
        />
      </label>
    </div>
    <p v-if="hint" class="text-xs text-gray-500 mt-1.5">{{ hint }}</p>
  </fieldset>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { PRESET_COLORS } from '@/utils/colors';

const props = withDefaults(
  defineProps<{
    modelValue: string | null | undefined;
    label?: string;
    // Mostra a opção "Sem cor" (emite null) e o sufixo "(opcional)".
    optional?: boolean;
    hint?: string;
  }>(),
  { label: 'Cor', optional: false, hint: undefined },
);

defineEmits<{ 'update:modelValue': [value: string | null] }>();

const normalized = computed(() => (props.modelValue || '').toLowerCase() || null);
const isCustom = computed(() => !!normalized.value && !PRESET_COLORS.includes(normalized.value));
</script>
