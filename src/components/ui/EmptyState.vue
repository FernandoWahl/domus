<template>
  <div class="text-center py-12">
    <VIcon v-if="icon" :name="icon" class="w-12 h-12 text-gray-400 mx-auto mb-4" />
    <svg v-else class="w-12 h-12 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
    <h3 class="text-lg font-medium text-gray-900 dark:text-white mb-2">{{ title }}</h3>
    <p v-if="description" class="text-gray-500 dark:text-gray-400">{{ description }}</p>
    <Button v-if="actionLabel" variant="primary" size="sm" :class-name="`mt-4 ${actionClass || ''}`" :on-click="onAction">{{ actionLabel }}</Button>
  </div>
</template>

<script setup lang="ts">
import Button from "./Button.vue";

defineProps<{
  icon?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  // Classes extras pro botão de ação — ex: esconder em mobile/app quando o
  // fluxo de criação já tem outra entrada nesse contexto (ver Items.vue).
  actionClass?: string;
}>();
</script>
