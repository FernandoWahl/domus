<template>
  <div
    :role="readonly ? 'img' : 'radiogroup'"
    :aria-label="readonly ? (modelValue ? `${modelValue} de 5 estrelas` : 'Sem nota') : 'Nota da receita'"
    class="inline-flex items-center"
    :class="readonly ? 'gap-0.5' : '-ml-2'"
  >
    <template v-if="readonly">
      <VIcon
        v-for="i in 5"
        :key="i"
        :name="i <= (modelValue ?? 0) ? 'md-star' : 'md-starborder'"
        :class="[iconSize, i <= (modelValue ?? 0) ? 'text-brand-400' : 'text-gray-600']"
        aria-hidden="true"
      />
    </template>
    <template v-else>
      <button
        v-for="i in 5"
        :key="i"
        type="button"
        role="radio"
        :aria-checked="modelValue === i"
        :aria-label="`Nota ${i}${modelValue === i ? ' (toque de novo pra tirar)' : ''}`"
        :disabled="disabled"
        class="flex h-11 w-11 items-center justify-center rounded-lg transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-50"
        @click="pick(i)"
      >
        <VIcon
          :name="i <= (modelValue ?? 0) ? 'md-star' : 'md-starborder'"
          :class="[iconSize, i <= (modelValue ?? 0) ? 'text-brand-400' : 'text-gray-500']"
          aria-hidden="true"
        />
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
// Nota de 1 a 5. Editável: tocar na nota atual tira a nota (null).
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  modelValue: number | null;
  readonly?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
}>(), { readonly: false, disabled: false, size: 'md' });

const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>();

const iconSize = computed(() => ({ sm: 'h-3.5 w-3.5', md: 'h-6 w-6', lg: 'h-7 w-7' })[props.size]);

const pick = (i: number) => emit('update:modelValue', props.modelValue === i ? null : i);
</script>
