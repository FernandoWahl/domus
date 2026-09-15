<template>
  <BaseModal :show="show" :size="size" @close="$emit('close')">
    <template #header>
      <div class="flex items-center gap-3 min-w-0">
        <div
          v-if="iconSlug || avatarColor"
          class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
          :style="{ backgroundColor: (avatarColor || '#6b7280') + '33' }"
        >
          <VIcon :name="iconSlug || 'md-category'" class="w-5 h-5" :style="{ color: avatarColor || '#6b7280' }" />
        </div>
        <div class="min-w-0">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90 truncate">{{ title }}</h3>
          <p v-if="subtitle" class="text-xs text-gray-400 truncate">{{ subtitle }}</p>
        </div>
      </div>
    </template>

    <template #subheader>
      <div class="flex items-center gap-1 border-b border-gray-100 dark:border-gray-800">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          @click="activeTab = tab.key"
          class="px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors"
          :class="activeTab === tab.key
            ? 'border-brand-500 text-brand-600 dark:text-brand-400'
            : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'"
        >
          {{ tab.label }}
          <span v-if="tab.count !== undefined" class="ml-1 text-xs text-gray-400">({{ tab.count }})</span>
        </button>
      </div>
    </template>

    <div v-show="activeTab === 'details'" class="space-y-5 pt-4">
      <slot name="details" />
      <div v-if="$slots.chart">
        <slot name="chart" />
      </div>
    </div>

    <div v-show="activeTab === 'transactions'" class="pt-4">
      <slot name="transactions" />
    </div>

    <div v-for="tab in extraTabs" :key="tab.key" v-show="activeTab === tab.key" class="pt-4">
      <slot :name="tab.key" />
    </div>

    <template #footer>
      <div class="flex items-center gap-2">
        <button
          @click="$emit('edit')"
          class="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
          </svg>
          Editar
        </button>
        <button
          @click="$emit('delete')"
          class="flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg transition-colors"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
          Excluir
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';

const props = withDefaults(
  defineProps<{
    show: boolean;
    title: string;
    subtitle?: string;
    iconSlug?: string | null;
    avatarColor?: string | null;
    // Abas além de "details"/"transactions" — ex: [{ key: 'deposits', label: 'Depósitos', count: 3 }]
    tabs?: { key: string; label: string; count?: number }[];
    // xl (padrão) pra conteúdo mais denso (ex: item com foto); lg/md pra
    // grids curtos de estatística que sobram espaço vazio em xl.
    size?: 'md' | 'lg' | 'xl';
  }>(),
  { size: 'xl' }
);

defineEmits<{ close: []; edit: []; delete: [] }>();

const defaultTabs = computed(() => props.tabs || [
  { key: 'details', label: 'Detalhes' },
  { key: 'transactions', label: 'Transações' },
]);
const extraTabs = computed(() => defaultTabs.value.filter(t => t.key !== 'details' && t.key !== 'transactions'));
const tabs = computed(() => defaultTabs.value);

const activeTab = ref('details');
// Reabrir sempre na primeira aba (evita herdar a aba da última vez que abriu
// um item diferente).
watch(() => props.show, (v) => { if (v) activeTab.value = 'details'; });
</script>
