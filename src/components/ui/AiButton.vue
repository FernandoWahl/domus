<template>
  <button
    type="button"
    :class="['inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium', sizeClasses[size], AI_SURFACE_CLASS]"
    :disabled="disabled || loading"
    :title="title"
    :aria-label="size === 'icon' ? title : undefined"
    :aria-busy="loading"
    @click="$emit('click', $event)"
  >
    <svg v-if="loading" class="h-4 w-4 shrink-0 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
      <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
    </svg>
    <ActionIcon v-else name="ai" />
    <slot v-if="size !== 'icon'"></slot>
  </button>
</template>

<script setup lang="ts">
// Botão padrão de toda ação que chama IA (identidade em aiStyles.ts).
//   size="icon"  quadrado 36px ao lado de um campo (Sugerir categoria/tags);
//                title obrigatório — vira o aria-label.
//   size="sm"    compacto com texto (Gerar com IA ao lado de um label).
//   size="md"    mesma altura do Button md.
// loading troca o ícone por spinner e desabilita — o texto de progresso
// ("Gerando...") fica a cargo de quem usa, pelo slot.
import ActionIcon from './ActionIcon.vue';
import { AI_SURFACE_CLASS } from './aiStyles';

withDefaults(
  defineProps<{
    size?: 'icon' | 'sm' | 'md';
    loading?: boolean;
    disabled?: boolean;
    title?: string;
  }>(),
  { size: 'sm', loading: false, disabled: false },
);

defineEmits<{ click: [MouseEvent] }>();

const sizeClasses = {
  icon: 'h-9 w-9',
  sm: 'h-9 px-3 text-sm',
  md: 'px-5 py-3.5 text-sm',
};
</script>
