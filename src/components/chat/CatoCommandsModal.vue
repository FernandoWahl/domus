<template>
  <BaseModal :show="show" size="sm" title="Comandos" @close="emit('close')">
    <p class="mb-3 text-xs text-gray-500 dark:text-gray-400">
      Os mesmos comandos do Telegram. Respondem na hora, sem usar IA.
    </p>

    <div v-if="loading" class="flex justify-center py-8">
      <LoadingSpinner size="md" />
    </div>

    <div v-else-if="error" class="py-6 text-center">
      <p class="text-sm text-gray-500 dark:text-gray-400">{{ error }}</p>
      <button type="button" class="mt-2 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400" @click="load">
        Tentar de novo
      </button>
    </div>

    <ul v-else class="divide-y divide-gray-100 dark:divide-gray-800">
      <li v-for="info in commands" :key="info.command">
        <button
          type="button"
          class="flex min-h-14 w-full items-center gap-3 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-white/5"
          @click="emit('pick', info)"
        >
          <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-lg dark:bg-gray-800" aria-hidden="true">{{ info.emoji }}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
              /{{ info.command }}<span v-if="info.usage" class="font-normal text-gray-400"> {{ info.usage }}</span>
            </span>
            <span class="block truncate text-xs text-gray-500 dark:text-gray-400">{{ info.description }}</span>
          </span>
        </button>
      </li>
    </ul>
  </BaseModal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import { supabase } from '@/lib/supabase';

export interface CatoCommand {
  command: string;
  emoji: string;
  description: string;
  usage: string | null;
  requiresArgs: boolean;
}

const props = defineProps<{ show: boolean; workspaceId: string | null }>();
const emit = defineEmits<{ close: []; pick: [command: CatoCommand] }>();

const commands = ref<CatoCommand[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);

// O catálogo vem da function chat (fonte única, a mesma do Telegram). Carrega
// na primeira abertura e reaproveita depois.
const load = async () => {
  if (!props.workspaceId) return;
  loading.value = true;
  error.value = null;
  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: { action: 'list_commands', workspaceId: props.workspaceId },
    });
    if (invokeError) throw invokeError;
    commands.value = (data?.commands as CatoCommand[]) ?? [];
  } catch (err) {
    console.error('Erro ao carregar comandos do Cato:', err);
    error.value = 'Não foi possível carregar os comandos.';
  } finally {
    loading.value = false;
  }
};

watch(
  () => props.show,
  (open) => {
    if (open && commands.value.length === 0) void load();
  },
);
</script>
