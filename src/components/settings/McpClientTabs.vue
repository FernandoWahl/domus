<template>
  <div class="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-gray-100 p-1 dark:bg-white/[0.04]" role="tablist" aria-label="Cliente MCP">
    <button
      v-for="c in MCP_CLIENTS"
      :key="c.value"
      type="button"
      role="tab"
      :aria-selected="modelValue === c.value"
      class="h-9 shrink-0 rounded-lg px-3.5 text-sm font-medium transition-colors"
      :class="modelValue === c.value ? 'bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
      @click="emit('update:modelValue', c.value)"
    >{{ c.label }}</button>
  </div>
</template>

<script setup lang="ts">
// Abas Claude Code / Claude Desktop / n8n e outros (Configurações › Integrações).
import { MCP_CLIENTS, type McpClient } from '@/composables/useMcpTokens';

defineProps<{ modelValue: McpClient }>();
const emit = defineEmits<{ 'update:modelValue': [value: McpClient] }>();
</script>
