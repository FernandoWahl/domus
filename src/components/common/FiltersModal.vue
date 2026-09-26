<template>
  <BaseModal :show="show" :title="isRoot ? 'Filtros' : activeLabel" size="sm" :footer-close="isRoot" @close="emit('close')">
    <div class="flex flex-col gap-3">
      <button
        v-if="!isRoot"
        type="button"
        class="inline-flex items-center gap-1.5 self-start text-sm font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
        @click="activeId = null"
      ><ActionIcon name="back" size="sm" />Filtros</button>

      <!-- Raiz: lista dos filtros disponíveis (Categorias/Tags/Conta.../Marcas —
           configurável por tela via `sections`). Cada um vira sua própria tela
           dentro do modal (nada flutua por cima de nada, sem clipping). -->
      <template v-if="isRoot">
        <ul class="flex flex-col divide-y divide-gray-100 border-y border-gray-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
          <li v-for="section in sections" :key="section.id">
            <button
              type="button"
              class="flex w-full items-center gap-3 py-3 text-left"
              @click="activeId = section.id"
            >
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 dark:bg-white/[0.06]">
                <slot :name="`icon-${section.id}`"><ActionIcon name="filter" size="sm" /></slot>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium text-gray-800 dark:text-gray-100">{{ section.label }}</span>
                <span class="block text-xs text-gray-400 dark:text-gray-500">{{ section.summary }}</span>
              </span>
              <ActionIcon name="next" size="sm" class="shrink-0 text-gray-300 dark:text-gray-600" />
            </button>
          </li>
        </ul>
        <button
          v-if="hasActive"
          type="button"
          class="inline-flex items-center justify-center gap-1.5 py-1 text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          @click="emit('clear')"
        ><ActionIcon name="filter" size="sm" />Limpar filtros</button>
      </template>

      <!-- Uma tela por filtro — o conteúdo é da tela dona (categoria tem
           hierarquia, tag/marca são lista simples, conta é seleção única). -->
      <template v-else>
        <slot :name="activeId!" />
      </template>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
// Modal de Filtros compartilhado (Transações/Extrato/Estoque) — uma tela por
// filtro em vez de dropdown empilhado dentro do modal (o dropdown abria
// dentro do corpo com scroll do BaseModal e cortava/sumia; ver histórico).
// `sections` define o que aparece na raiz (cada tela passa só os filtros que
// tem); o conteúdo de cada filtro vem de um slot nomeado com o `id` dele.
import { ref, computed, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ActionIcon from '@/components/ui/ActionIcon.vue';

export interface FilterSection {
  id: string;
  label: string;
  /** "Todas", "3 selecionadas", "Conta Corrente" etc. */
  summary: string;
}

const props = defineProps<{
  show: boolean;
  sections: FilterSection[];
  hasActive: boolean;
  /** Abre direto numa tela (ex.: link com ?tag=x) em vez da raiz. */
  initialSection?: string | null;
}>();

const emit = defineEmits<{ close: []; clear: [] }>();

const activeId = ref<string | null>(null);
const isRoot = computed(() => activeId.value === null);
const activeLabel = computed(() => props.sections.find((s) => s.id === activeId.value)?.label || 'Filtros');

watch(
  () => props.show,
  (open) => {
    if (open) activeId.value = props.initialSection ?? null;
  },
);
</script>
