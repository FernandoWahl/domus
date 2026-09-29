<template>
  <div
    class="flex cursor-pointer flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 transition-colors hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-700 lg:flex-row lg:items-center lg:gap-4"
    :class="{ 'opacity-60': !rule.is_active }"
    @click="$emit('edit')"
  >
    <div class="flex min-w-0 flex-1 items-start gap-3">
      <!-- Alça + posição -->
      <div class="flex w-10 shrink-0 items-center gap-1.5 pt-0.5 text-gray-400 dark:text-gray-600" @click.stop>
        <button
          v-if="draggableRow"
          type="button"
          class="rule-drag -m-2 flex h-9 w-7 cursor-grab items-center justify-center active:cursor-grabbing"
          :aria-label="`Arrastar regra ${rule.position}`"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>
        </button>
        <span class="text-xs font-semibold text-gray-500 dark:text-gray-400">{{ rule.position }}</span>
      </div>

      <!-- Condição -->
      <div class="min-w-0 flex-1 space-y-1.5">
        <div class="flex flex-wrap items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
          <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="typeBadge.classes">{{ typeBadge.label }}</span>
          <span>Descrição {{ MATCH_TYPE_LABELS[rule.match_type] }}</span>
          <template v-for="(term, i) in rule.terms" :key="term">
            <span v-if="i > 0" class="text-xs text-gray-400">ou</span>
            <span class="rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 font-mono text-xs font-semibold text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100">{{ term }}</span>
          </template>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <span v-for="chip in filterChips" :key="chip" class="rounded-full border border-gray-200 px-2.5 py-0.5 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">{{ chip }}</span>
        </div>
      </div>
    </div>

    <svg class="hidden h-5 w-5 shrink-0 text-gray-400 dark:text-gray-600 lg:block" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 12h14M13 6l6 6-6 6" /></svg>

    <!-- Ação + selos -->
    <div class="min-w-0 space-y-1.5 pl-[52px] lg:w-80 lg:pl-0">
      <div v-if="categoryLabel" class="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
        <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ backgroundColor: categoryColor }"></span>
        <span class="truncate">{{ categoryLabel }}</span>
      </div>
      <div v-if="tagLabels.length" class="flex flex-wrap gap-1.5">
        <span v-for="tag in tagLabels" :key="tag" class="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300">#{{ tag }}</span>
      </div>
      <div v-if="badges.length || health?.next_expected_date" class="flex flex-wrap items-center gap-1.5">
        <template v-for="badge in badges" :key="badge.kind">
          <!-- "Conflito" abre a lista pra escolher quais trocar -->
          <button
            v-if="badge.kind === 'conflict'"
            type="button"
            :title="badge.title"
            class="rounded-full px-2 py-0.5 text-[11px] font-semibold underline-offset-2 hover:underline"
            :class="BADGE_CLASSES[badge.kind]"
            @click.stop="$emit('conflicts')"
          >{{ badge.label }}</button>
          <span
            v-else
            :title="badge.title"
            class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
            :class="BADGE_CLASSES[badge.kind]"
          >{{ badge.label }}</span>
        </template>
        <span
          v-if="health?.next_expected_date"
          class="text-xs text-gray-500 dark:text-gray-400"
          :title="'Lançamento que se repete todo mês — próxima ocorrência prevista'"
        >próximo ~{{ shortDate(health.next_expected_date) }}{{ health.next_expected_amount ? ` · ${formatBRL(health.next_expected_amount)}` : '' }}</span>
      </div>
    </div>

    <!-- Uso + controles -->
    <div class="flex items-center justify-between gap-3 pl-[52px] lg:justify-end lg:pl-0">
      <div class="flex flex-col lg:w-24 lg:items-end">
        <span class="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">{{ rule.hits }}×</span>
        <span class="text-xs text-gray-500 dark:text-gray-400">última {{ shortDate(rule.last_applied_at) }}</span>
      </div>
      <div class="flex items-center gap-2" @click.stop>
        <button v-role="'finance'"
          type="button"
          role="switch"
          :aria-checked="rule.is_active"
          :aria-label="rule.is_active ? 'Pausar regra' : 'Ativar regra'"
          class="relative h-6 w-11 shrink-0 rounded-full transition-colors"
          :class="rule.is_active ? 'bg-brand-500' : 'bg-gray-300 dark:bg-gray-700'"
          @click="$emit('toggle')"
        >
          <span class="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all" :class="rule.is_active ? 'left-[22px]' : 'left-0.5'"></span>
        </button>
        <DropdownMenu
          buttonClass="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-500 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
          menuClass="absolute right-0 z-40 w-56 p-2 space-y-1 bg-white border border-gray-200 top-full rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
        >
          <template #icon>
            <span class="sr-only">Mais ações da regra</span>
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
          </template>
          <template #menu>
            <button v-role="'finance'" type="button" class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5" @click="$emit('edit')">
              <ActionIcon name="edit" /> Editar
            </button>
            <button v-role="'finance'" type="button" class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5" @click="$emit('apply')">
              <ActionIcon name="sync" /> Aplicar agora
            </button>
            <button v-role="'finance'" v-if="conflictCount > 0 && rule.category_id" type="button" class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5" @click="$emit('conflicts')">
              <ActionIcon name="sync" /> Revisar divergentes ({{ conflictCount }})
            </button>
            <button v-role="'finance'" v-if="canRefine" type="button" class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-brand-700 hover:bg-brand-500/10 dark:text-brand-400" @click="$emit('refine')">
              <ActionIcon name="ai" /> Refinar com IA
            </button>
            <button v-role="'finance'" type="button" class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/10" @click="$emit('delete')">
              <ActionIcon name="delete" /> Excluir
            </button>
          </template>
        </DropdownMenu>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Uma regra na lista (mockup): condição → ação, selos de saúde, próxima
// ocorrência prevista, uso, ativar/pausar e ações.
import ActionIcon from '@/components/ui/ActionIcon.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import type { CategorizationRule } from '@/composables/useCategorizationRules';
import { computed } from 'vue';
import { MATCH_TYPE_LABELS, shortDate, txTypeBadge, type HealthBadge, type HealthBadgeKind, type RuleHealth } from '@/utils/categorizationRules';

const props = defineProps<{
  rule: CategorizationRule;
  draggableRow: boolean;
  categoryLabel: string;
  categoryColor: string;
  tagLabels: string[];
  filterChips: string[];
  badges: HealthBadge[];
  health?: RuleHealth;
  canRefine: boolean;
}>();

defineEmits<{ toggle: []; edit: []; apply: []; refine: []; conflicts: []; delete: [] }>();

const conflictCount = computed(() => props.health?.conflicts ?? 0);

const typeBadge = computed(() => txTypeBadge(props.rule.tx_type));

const BADGE_CLASSES: Record<HealthBadgeKind, string> = {
  'paused-hidden': 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  review: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  conflict: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  idle: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
};

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatBRL = (value: number) => BRL.format(Math.abs(Number(value) || 0));
</script>
