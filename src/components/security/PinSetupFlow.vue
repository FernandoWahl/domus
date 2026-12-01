<template>
  <div class="flex flex-col items-center text-center">
    <h2 class="text-xl font-semibold text-gray-800 dark:text-white/90">{{ heading }}</h2>
    <p class="mt-1.5 max-w-xs text-sm leading-relaxed text-gray-500 dark:text-gray-400">{{ hint }}</p>

    <div class="mt-6 w-full">
      <PinPad
        v-model="value"
        :error="!!error"
        :disabled="busy"
        :large="large"
        @complete="onComplete"
      />
    </div>

    <p role="alert" class="mt-4 min-h-5 text-sm font-medium text-rose-400">{{ error }}</p>

    <button
      v-if="showCancel"
      type="button"
      class="mt-3 rounded-lg px-3 py-2 text-sm text-gray-500 hover:text-gray-700 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-gray-400 dark:hover:text-gray-200"
      @click="emit('cancel')"
    >
      {{ cancelLabel }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import PinPad from './PinPad.vue';
import { useAppLock, type VerifyResult } from '@/composables/useAppLock';
import { weakPinReason } from '@/lib/pinLock';

const props = withDefaults(
  defineProps<{
    /** reset = esqueceu o PIN: cria outro sem o atual (só logo depois de entrar com a senha). */
    mode: 'create' | 'change' | 'remove' | 'reset';
    large?: boolean;
    showCancel?: boolean;
    cancelLabel?: string;
  }>(),
  { large: false, showCancel: true, cancelLabel: 'Cancelar' },
);

const emit = defineEmits<{ done: []; cancel: [] }>();

const lock = useAppLock();

type Step = 'current' | 'new' | 'confirm';
const step = ref<Step>(props.mode === 'create' || props.mode === 'reset' ? 'new' : 'current');
const value = ref('');
const error = ref('');
const busy = ref(false);
let currentPin = '';
let firstPin = '';

const heading = computed(() => {
  if (step.value === 'current') return props.mode === 'remove' ? 'Digite seu PIN para remover' : 'Digite seu PIN atual';
  if (step.value === 'new') return props.mode === 'change' ? 'Escolha o novo PIN' : 'Crie seu PIN';
  return 'Repita o PIN';
});

const hint = computed(() => {
  if (step.value === 'current') return 'É o PIN que você usa para destravar o Domus.';
  if (step.value === 'new') return 'São 6 números. Evite datas de aniversário e sequências como 123456.';
  return 'Digite o mesmo PIN mais uma vez para confirmar.';
});

const failureMessage = (result: VerifyResult): string => {
  if (result.reason === 'offline') return 'Sem conexão para conferir o PIN. Tente de novo.';
  if (result.reason === 'wait') {
    const seconds = Math.ceil((result.lockoutMs ?? 0) / 1000);
    return `Muitas tentativas. Tente de novo em ${seconds} s.`;
  }
  const left = result.attemptsLeft ?? 0;
  return `PIN incorreto. ${left === 1 ? 'Resta 1 tentativa' : `Restam ${left} tentativas`}.`;
};

const fail = (message: string, nextStep?: Step) => {
  error.value = message;
  value.value = '';
  if (nextStep) step.value = nextStep;
};

const onComplete = async (pin: string) => {
  error.value = '';
  busy.value = true;
  try {
    if (step.value === 'current') {
      if (props.mode === 'remove') {
        const result = await lock.deletePin(pin);
        if (!result.ok) return fail(failureMessage(result));
        return emit('done');
      }
      const result = await lock.verify(pin);
      if (!result.ok) return fail(failureMessage(result));
      currentPin = pin;
      value.value = '';
      step.value = 'new';
      return;
    }

    if (step.value === 'new') {
      const weak = weakPinReason(pin);
      if (weak) return fail(weak);
      firstPin = pin;
      value.value = '';
      step.value = 'confirm';
      return;
    }

    // confirm
    if (pin !== firstPin) return fail('Os PINs não são iguais. Escolha de novo.', 'new');
    if (props.mode === 'create') {
      await lock.createPin(firstPin);
    } else if (props.mode === 'reset') {
      await lock.resetPin(firstPin);
    } else {
      const result = await lock.changePin(currentPin, firstPin);
      if (!result.ok) return fail(failureMessage(result), 'current');
    }
    emit('done');
  } catch (err) {
    console.error('Erro ao salvar o PIN:', err);
    fail(err instanceof Error ? err.message : 'Não foi possível salvar o PIN.', 'new');
  } finally {
    busy.value = false;
  }
};
</script>
