<template>
  <BaseModal :show="show" size="lg" title="Lançamentos com outra categoria" :footer-close="false" @close="$emit('close')">
    <div class="space-y-4">
      <div class="space-y-1 text-sm text-gray-500 dark:text-gray-400">
        <p>
          Batem com <span class="font-medium text-gray-800 dark:text-gray-100">{{ ruleTitle }}</span> mas estão em outra categoria.
          Marque os que devem ir para
          <span class="inline-flex items-center gap-1.5 font-medium text-gray-900 dark:text-white">
            <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: targetColor || '#71717a' }"></span>{{ targetLabel }}</span>.
        </p>
        <p class="text-xs">Últimos 12 meses. Desmarcados vêm os que você escolheu à mão e os que outra regra acima já decide.</p>
      </div>

      <div v-if="loading" class="flex items-center gap-3 rounded-xl border border-gray-200 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
        <svg class="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
        Buscando lançamentos...
      </div>

      <p v-else-if="groups.length === 0" class="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        Nenhum lançamento com outra categoria — tudo que a regra pega já está em {{ targetLabel }}.
      </p>

      <template v-else>
      <section v-for="group in groups" :key="group.categoryId" class="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700">
        <label class="flex cursor-pointer items-center gap-3 bg-gray-50 px-4 py-2.5 dark:bg-white/[0.03]">
          <input
            type="checkbox"
            class="h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800"
            :checked="groupState(group) === 'all'"
            :indeterminate.prop="groupState(group) === 'some'"
            @change="toggleGroup(group, ($event.target as HTMLInputElement).checked)"
          />
          <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ backgroundColor: group.color || '#71717a' }"></span>
          <span class="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">Hoje em {{ group.name }}</span>
          <span class="text-xs text-gray-500 dark:text-gray-400">{{ selectedIn(group) }}/{{ group.items.length }}</span>
        </label>
        <ul class="divide-y divide-gray-100 dark:divide-gray-800">
          <li v-for="item in group.items" :key="item.transaction_id">
            <label class="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-white/[0.02]">
              <input
                v-model="selected[item.transaction_id]"
                type="checkbox"
                class="h-4 w-4 shrink-0 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800"
              />
              <span class="w-12 shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">{{ shortDate(item.date) }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm text-gray-800 dark:text-gray-100">{{ item.merchant_name || 'Sem descrição' }}</span>
                <span class="flex flex-wrap gap-1.5 text-[11px]">
                  <span class="text-gray-500 dark:text-gray-400">{{ SOURCE_LABEL[item.category_source ?? ''] ?? 'origem desconhecida' }}</span>
                  <span v-if="isShadowed(item)" class="rounded-full bg-amber-500/10 px-1.5 font-semibold text-amber-700 dark:text-amber-300">outra regra acima pega</span>
                </span>
              </span>
              <span class="shrink-0 text-sm font-medium tabular-nums" :class="item.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-white'">
                {{ formatBRL(item.amount) }}
              </span>
            </label>
          </li>
        </ul>
      </section>
      </template>
    </div>

    <template #footer>
      <div class="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div v-if="items.length > 1" class="flex gap-3 text-sm">
          <button type="button" class="font-medium text-brand-600 hover:underline dark:text-brand-400" @click="setAll(true)">Marcar todos</button>
          <button type="button" class="font-medium text-gray-500 hover:underline dark:text-gray-400" @click="setAll(false)">Desmarcar</button>
        </div>
        <span v-else></span>
        <div class="flex justify-end gap-3">
          <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Fechar</Button>
          <Button type="button" variant="primary" size="sm" icon="save" :disabled="saving || selectedIds.length === 0" :on-click="apply">
            {{ saving ? 'Aplicando...' : `Mover ${selectedIds.length} para ${targetLabel}` }}
          </Button>
        </div>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Regras › selo "Conflito" / "Revisar divergentes": lançamentos que batem com
// a regra mas estão em outra categoria, agrupados pela categoria atual, pra
// escolher quais trocar (force_apply_categorization_rule).
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { forceApplyRule, getRuleConflicts, type RuleConflict } from '@/composables/useCategorizationRules';
import { shortDate } from '@/utils/categorizationRules';

const props = defineProps<{
  show: boolean;
  ruleId: string | null;
  ruleTitle: string;
  targetLabel: string;
  targetColor: string | null;
}>();

const emit = defineEmits<{ close: []; applied: [count: number] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const SOURCE_LABEL: Record<string, string> = {
  manual: 'você escolheu',
  ai: 'IA',
  import: 'importação',
  cato: 'Cato',
  mcp: 'Integração (MCP)',
  rule: 'outra regra',
};

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatBRL = (value: number) => BRL.format(Math.abs(Number(value) || 0));

const items = ref<RuleConflict[]>([]);
const selected = ref<Record<string, boolean>>({});
const loading = ref(false);
const saving = ref(false);

const isShadowed = (item: RuleConflict) => !!item.effective_rule_id && item.effective_rule_id !== props.ruleId;

// Escolha manual e regra acima pedem decisão consciente: começam desmarcados.
const defaultSelected = (item: RuleConflict) => item.category_source !== 'manual' && !isShadowed(item);

const load = async () => {
  if (!currentWorkspace.value || !props.ruleId) return;
  loading.value = true;
  items.value = [];
  selected.value = {};
  try {
    items.value = await getRuleConflicts(currentWorkspace.value.id, props.ruleId);
    selected.value = Object.fromEntries(items.value.map((i) => [i.transaction_id, defaultSelected(i)]));
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível buscar os lançamentos.');
  } finally {
    loading.value = false;
  }
};

watch(() => [props.show, props.ruleId] as const, ([show]) => { if (show) void load(); }, { immediate: true });

interface Group { categoryId: string; name: string; color: string | null; items: RuleConflict[] }
const groups = computed<Group[]>(() => {
  const byCategory = new Map<string, Group>();
  for (const item of items.value) {
    const g = byCategory.get(item.category_id)
      ?? { categoryId: item.category_id, name: item.category_name || 'Categoria', color: item.category_color, items: [] };
    g.items.push(item);
    byCategory.set(item.category_id, g);
  }
  return [...byCategory.values()].sort((a, b) => b.items.length - a.items.length);
});

const selectedIds = computed(() => items.value.filter((i) => selected.value[i.transaction_id]).map((i) => i.transaction_id));
const selectedIn = (g: Group) => g.items.filter((i) => selected.value[i.transaction_id]).length;
const groupState = (g: Group) => {
  const n = selectedIn(g);
  return n === 0 ? 'none' : n === g.items.length ? 'all' : 'some';
};
const toggleGroup = (g: Group, checked: boolean) => {
  for (const i of g.items) selected.value[i.transaction_id] = checked;
};
const setAll = (checked: boolean) => {
  for (const i of items.value) selected.value[i.transaction_id] = checked;
};

const apply = async () => {
  if (!currentWorkspace.value || !props.ruleId || selectedIds.value.length === 0) return;
  saving.value = true;
  try {
    const n = await forceApplyRule(currentWorkspace.value.id, props.ruleId, selectedIds.value);
    success(n ? `${n} lançamento${n === 1 ? '' : 's'} movido${n === 1 ? '' : 's'} para ${props.targetLabel}.` : 'Nenhum lançamento mudou — eles já não batem mais com a regra.');
    emit('applied', n);
    const moved = new Set(selectedIds.value);
    items.value = items.value.filter((i) => !moved.has(i.transaction_id));
    if (items.value.length === 0) emit('close');
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível aplicar a regra.');
  } finally {
    saving.value = false;
  }
};
</script>
