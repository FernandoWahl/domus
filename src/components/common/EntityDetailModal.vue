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
      <div class="space-y-3">
        <div class="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-3">
          <div class="contents sm:flex sm:items-center sm:gap-3">
            <slot name="footer-left" />
          </div>
          <div class="contents sm:flex sm:justify-end sm:gap-3">
            <Button v-role="requires" variant="outline" size="sm" icon="edit" :on-click="() => $emit('edit')">Editar</Button>
            <Button v-role="requires" variant="danger" size="sm" icon="delete" :on-click="() => $emit('delete')">Excluir</Button>
          </div>
        </div>
        <Button variant="outline" size="sm" icon="cancel" class="w-full sm:hidden" :on-click="() => $emit('close')">Fechar</Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import type { RoleRequirement } from '@/composables/useWorkspaceRole';
import { ref, computed, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';

const props = withDefaults(
  defineProps<{
    show: boolean;
    title: string;
    // Papel exigido pra Editar/Excluir (docs/13); vazio = sem restrição.
    requires?: RoleRequirement | null;
    subtitle?: string;
    iconSlug?: string | null;
    avatarColor?: string | null;
    // Abas além de "details"/"transactions" — ex: [{ key: 'deposits', label: 'Depósitos', count: 3 }]
    tabs?: { key: string; label: string; count?: number }[];
    // xl (padrão) pra conteúdo mais denso (ex: item com foto); lg/md pra
    // grids curtos de estatística que sobram espaço vazio em xl.
    size?: 'md' | 'lg' | 'xl';
    // Aba que abre por padrão — ex: scanner de código de barras abre
    // achando um item já existente e quer cair direto em "Lotes".
    initialTab?: string;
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

const activeTab = ref(props.initialTab || 'details');
// Reabrir sempre na aba padrão (evita herdar a aba da última vez que abriu
// um item diferente).
watch(() => props.show, (v) => { if (v) activeTab.value = props.initialTab || 'details'; });
</script>
