<template>
  <BaseModal :show="show" size="sm" :full-screen-on-mobile="false" z-index-class="z-[100000]" :close-on-backdrop="!loading" @close="emit('cancel')" :footer-close="false">
    <template #header>
      <h3 :class="['text-lg font-semibold', variant === 'danger' ? 'text-red-600 dark:text-red-400' : 'text-gray-800 dark:text-white/90']">
        {{ title }}
      </h3>
    </template>

    <div class="mb-6">
      <p v-if="message" class="text-gray-700 dark:text-gray-300 mb-2">{{ message }}</p>
      <slot name="extra"></slot>
    </div>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="() => emit('cancel')">Cancelar</Button>
        <Button
          :variant="variant === 'danger' ? 'danger' : 'primary'"
          :icon="variant === 'danger' ? 'delete' : 'save'"
          size="sm"
          :disabled="loading"
          :on-click="() => emit('confirm')"
        >
          {{ loading ? confirmingLabel : confirmLabel }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import BaseModal from "./BaseModal.vue";
import Button from "./Button.vue";

withDefaults(
  defineProps<{
    show: boolean;
    title?: string;
    message?: string;
    confirmLabel?: string;
    confirmingLabel?: string;
    loading?: boolean;
    variant?: "danger" | "default";
  }>(),
  {
    title: "Excluir",
    confirmLabel: "Excluir",
    confirmingLabel: "Excluindo...",
    loading: false,
    variant: "danger",
  }
);

const emit = defineEmits<{ confirm: []; cancel: [] }>();
</script>
