<template>
  <div class="flex w-full flex-col items-center">
    <div
      role="group"
      :aria-label="`PIN digitado: ${modelValue.length} de ${length} números`"
      class="flex justify-center gap-3.5"
    >
      <span
        v-for="i in length"
        :key="i"
        class="h-3.5 w-3.5 rounded-full border-2 transition-colors"
        :class="dotClass(i - 1)"
      ></span>
    </div>

    <div class="mt-5 grid w-full grid-cols-3 gap-3" :class="large ? 'max-w-[330px]' : 'max-w-[360px]'">
      <button
        v-for="key in keys"
        :key="key.id"
        type="button"
        :aria-label="key.aria"
        :disabled="disabled"
        class="flex items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 font-medium text-gray-800 transition-colors hover:bg-gray-100 active:bg-gray-200 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-800 dark:bg-gray-800/50 dark:text-white/90 dark:hover:bg-gray-800 dark:active:bg-gray-700"
        :class="large ? 'h-16 text-2xl' : 'h-14 text-xl'"
        @click="key.action"
      >
        <svg v-if="key.id === 'back'" class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
          <path d="m16 9-5 6M11 9l5 6" />
        </svg>
        <span v-else>{{ key.label }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    length?: number;
    /** Pontos e mensagem em vermelho (PIN errado). */
    error?: boolean;
    disabled?: boolean;
    /** Teclas maiores (celular/PWA). */
    large?: boolean;
    /** Aceita o teclado físico (desktop). Desligue se houver outro campo na tela. */
    captureKeys?: boolean;
  }>(),
  { length: 6, error: false, disabled: false, large: false, captureKeys: true },
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  complete: [value: string];
}>();

const press = (digit: string) => {
  if (props.disabled || props.modelValue.length >= props.length) return;
  const next = props.modelValue + digit;
  emit('update:modelValue', next);
  if (next.length === props.length) emit('complete', next);
};

const back = () => {
  if (props.disabled || !props.modelValue) return;
  emit('update:modelValue', props.modelValue.slice(0, -1));
};

const clear = () => {
  if (props.disabled || !props.modelValue) return;
  emit('update:modelValue', '');
};

const keys = computed(() => [
  ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => ({
    id: d,
    label: d,
    aria: `Número ${d}`,
    action: () => press(d),
  })),
  { id: 'clear', label: 'C', aria: 'Limpar', action: clear },
  { id: '0', label: '0', aria: 'Número 0', action: () => press('0') },
  { id: 'back', label: '', aria: 'Apagar último número', action: back },
]);

const dotClass = (index: number) => {
  if (index >= props.modelValue.length) return 'border-gray-300 bg-transparent dark:border-gray-600';
  return props.error ? 'border-rose-400 bg-rose-400' : 'border-brand-500 bg-brand-500';
};

const onKeydown = (event: KeyboardEvent) => {
  if (!props.captureKeys || props.disabled || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement | null;
  if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
  if (/^\d$/.test(event.key)) {
    event.preventDefault();
    press(event.key);
  } else if (event.key === 'Backspace') {
    event.preventDefault();
    back();
  }
};

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>
