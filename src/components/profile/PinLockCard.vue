<template>
  <section
    v-if="!isEmbedded"
    aria-labelledby="pin-lock-title"
    class="mt-6 rounded-2xl border border-gray-200 p-5 dark:border-gray-800 lg:p-6"
  >
    <div class="flex items-start justify-between gap-4">
      <div>
        <h4 id="pin-lock-title" class="text-lg font-semibold text-gray-800 dark:text-white/90">Bloqueio por PIN</h4>
        <p class="mt-1 max-w-xl text-sm leading-relaxed text-gray-500 dark:text-gray-400">
          Quando ficar um tempo sem usar, o Domus se esconde atrás de um PIN de 6 números. O PIN e estas opções
          ficam salvos na sua conta e valem em qualquer navegador. Esqueceu? Saia da conta, entre de novo com a
          senha e use "Esqueci o PIN" aqui.
        </p>
      </div>
      <ToggleSwitch
        :model-value="lock.config.value.enabled"
        label="Ligado"
        class="shrink-0"
        @update:model-value="(value: boolean) => saveConfig({ enabled: value })"
      />
    </div>

    <div class="mt-5 space-y-5">
      <!-- Tempo de inatividade -->
      <div :class="{ 'pointer-events-none opacity-50': !lock.config.value.enabled }">
        <div class="text-sm font-medium text-gray-700 dark:text-gray-300">Bloquear depois de</div>
        <p class="mt-0.5 mb-2.5 text-sm text-gray-500 dark:text-gray-400">
          Tempo parado, sem mouse, teclado ou toque. Um aviso aparece 30 segundos antes.
        </p>
        <div role="radiogroup" aria-label="Tempo de inatividade" class="inline-flex flex-wrap gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-gray-800/50">
          <button
            v-for="option in TIMEOUT_OPTIONS_MIN"
            :key="option"
            type="button"
            role="radio"
            :aria-checked="lock.config.value.timeoutMin === option"
            :disabled="!lock.config.value.enabled"
            class="h-10 rounded-lg px-4 text-sm font-medium focus:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
            :class="lock.config.value.timeoutMin === option
              ? 'bg-brand-500 text-gray-900'
              : 'text-gray-700 hover:bg-gray-100 dark:text-white/90 dark:hover:bg-gray-800'"
            @click="saveConfig({ timeoutMin: option })"
          >
            {{ timeoutLabel(option) }}
          </button>
        </div>
      </div>

      <!-- O PIN -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-5 dark:border-gray-800">
        <div>
          <div class="text-sm font-medium text-gray-700 dark:text-gray-300">Seu PIN</div>
          <p class="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            {{ lock.hasPin.value ? `Definido em ${createdLabel}` : 'Nenhum PIN criado ainda.' }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <template v-if="lock.hasPin.value">
            <Button variant="outline" size="sm" :on-click="() => openFlow('change')">Alterar PIN</Button>
            <Button variant="outline" size="sm" :on-click="() => openFlow('remove')">Remover PIN</Button>
            <Button variant="outline" size="sm" :on-click="() => openFlow('reset')">Esqueci o PIN</Button>
          </template>
          <Button v-else variant="primary" size="sm" :on-click="() => openFlow('create')">Criar PIN</Button>
        </div>
      </div>

      <!-- Pedir ao abrir -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-5 dark:border-gray-800">
        <div>
          <div class="text-sm font-medium text-gray-700 dark:text-gray-300">Pedir o PIN ao abrir o Domus</div>
          <p class="mt-0.5 text-sm text-gray-500 dark:text-gray-400">Também em janela ou aba nova.</p>
        </div>
        <ToggleSwitch
          :model-value="lock.config.value.lockOnOpen"
          label="Ao abrir"
          :disabled="!lock.hasPin.value"
          @update:model-value="(value: boolean) => saveConfig({ lockOnOpen: value })"
        />
      </div>

      <!-- Bloquear agora -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-5 dark:border-gray-800">
        <p class="max-w-md text-sm text-gray-500 dark:text-gray-400">
          Vai se afastar? Bloqueie agora, sem esperar o tempo de inatividade.
        </p>
        <Button
          variant="outline"
          size="sm"
          :on-click="() => (lock.hasPin.value ? lock.lock() : openFlow('create'))"
        >
          {{ lock.hasPin.value ? 'Bloquear agora' : 'Criar PIN para bloquear' }}
        </Button>
      </div>
    </div>

    <BaseModal :show="flow !== null" size="sm" :title="flowTitle" :footer-close="false" @close="flow = null">
      <PinSetupFlow
        v-if="flow"
        :key="flow"
        :mode="flow"
        :large="true"
        @done="onFlowDone"
        @cancel="flow = null"
      />
    </BaseModal>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue';
import PinSetupFlow from '@/components/security/PinSetupFlow.vue';
import { useAppLock } from '@/composables/useAppLock';
import { useEmbedded } from '@/composables/useEmbedded';
import { useToast } from '@/composables/useToast';
import { TIMEOUT_OPTIONS_MIN, type LockConfig } from '@/lib/pinLock';

const lock = useAppLock();
// No app Android o bloqueio é o nativo (digital), não este.
const { isEmbedded } = useEmbedded();
const { success, error: toastError } = useToast();

type Flow = 'create' | 'change' | 'remove' | 'reset';
const flow = ref<Flow | null>(null);

const flowTitle = computed(() => {
  if (flow.value === 'create') return 'Criar PIN';
  if (flow.value === 'change') return 'Alterar PIN';
  if (flow.value === 'reset') return 'Criar um PIN novo';
  return 'Remover PIN';
});

const createdLabel = computed(() =>
  lock.pinCreatedAt.value ? new Date(lock.pinCreatedAt.value).toLocaleDateString('pt-BR') : '—',
);

const timeoutLabel = (minutes: number) => (minutes === 60 ? '1 h' : `${minutes} min`);

// As opções vão para o servidor; se falhar, a tela volta ao que era e avisa.
const saveConfig = async (patch: Partial<LockConfig>) => {
  try {
    await lock.updateConfig(patch);
  } catch (err) {
    toastError(err instanceof Error ? err.message : 'Não foi possível salvar.');
  }
};

const openFlow = (mode: Flow) => {
  flow.value = mode;
};

const onFlowDone = () => {
  const done = flow.value;
  flow.value = null;
  if (done === 'create') success('PIN criado.');
  else if (done === 'change' || done === 'reset') success('PIN alterado.');
  else success('PIN removido.');
};
</script>
