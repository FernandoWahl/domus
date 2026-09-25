<template>
  <BaseModal
    :show="show"
    size="sm"
    title="Aplicar alteração em"
    :full-screen-on-mobile="false"
    :footer-close="false"
    z-index-class="z-[100020]"
    @close="$emit('close')"
  >
    <div class="space-y-2">
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        class="flex w-full flex-col items-start rounded-xl border border-gray-300 px-4 py-3 text-left hover:border-brand-500 hover:bg-brand-500/10 dark:border-gray-700 dark:bg-gray-800"
        @click="$emit('choose', option.value)"
      >
        <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ option.title }}</span>
        <span class="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{{ option.description }}</span>
      </button>
    </div>
    <template #footer>
      <div class="flex justify-end">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Ao salvar a edição de uma transação de série: só ela ou ela e as próximas
// (update_recurrence_forward — pendentes; efetivadas e passado não mudam).
import { computed } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';

const props = defineProps<{ show: boolean; fixed?: boolean }>();
defineEmits<{ close: []; choose: [scope: 'one' | 'forward'] }>();

const options = computed(() => [
  { value: 'one' as const, title: 'Só esta', description: 'As outras da série continuam como estão.' },
  {
    value: 'forward' as const,
    title: 'Esta e as próximas',
    description: props.fixed
      ? 'Muda as próximas pendentes e os lançamentos automáticos dos meses seguintes.'
      : 'Muda as próximas ainda pendentes. Efetivadas e meses anteriores ficam iguais.',
  },
]);
</script>
