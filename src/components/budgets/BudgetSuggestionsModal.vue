<template>
  <BaseModal :show="show" size="lg" title="Orçamentos sugeridos" :footer-close="false" @close="$emit('close')">
    <div class="space-y-4">
      <p class="text-sm text-gray-500 dark:text-gray-400">
        Calculado com o que a família gastou em cada categoria nos últimos {{ months }} meses completos. Ajuste o valor antes de criar.
      </p>

      <div v-if="loading" class="flex items-center gap-3 rounded-xl border border-gray-200 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
        <svg class="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
        Analisando seu histórico...
      </div>

      <p v-else-if="rows.length === 0" class="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        Nenhuma sugestão por enquanto — precisa de pelo menos 3 meses com gasto na categoria.
      </p>

      <ul v-else class="space-y-2">
        <li
          v-for="row in rows"
          :key="row.s.category_id"
          class="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center"
          :class="row.selected ? 'border-brand-500/50 bg-brand-500/5' : 'border-gray-200 dark:border-gray-700'"
        >
          <label class="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
            <input v-model="row.selected" type="checkbox" class="mt-1 h-4 w-4 shrink-0 rounded border-gray-300 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800" />
            <span class="min-w-0 flex-1 space-y-1">
              <span class="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
                <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: row.s.color || '#6b7280' }"></span>
                {{ row.s.category_name }}
                <span v-if="row.s.existing_budget_id" class="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                  já tem orçamento de {{ formatCurrency(row.s.existing_limit || 0) }}
                </span>
                <span v-if="row.s.trend !== 'flat'" class="text-xs" :class="row.s.trend === 'up' ? 'text-red-500' : 'text-emerald-500'">
                  {{ row.s.trend === 'up' ? '↑ subindo' : '↓ caindo' }}
                </span>
              </span>
              <span class="block text-xs text-gray-500 dark:text-gray-400">{{ row.s.reason }}</span>
              <span class="block text-xs text-gray-400 dark:text-gray-500">Mês passado: {{ formatCurrency(row.s.last_month_amount) }}</span>
            </span>
          </label>
          <!-- CurrencyInput ocupa ~112px com "R$" + calculadora; 208px deixa
               espaço pra valores de 4-5 dígitos ("12.500,00"). -->
          <div class="w-full shrink-0 sm:w-52">
            <CurrencyInput v-model="row.amount" :aria-label="`Limite mensal de ${row.s.category_name}`" />
          </div>
        </li>
      </ul>
    </div>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Fechar</Button>
        <Button type="button" variant="primary" size="sm" icon="save" :disabled="saving || selectedCount === 0" :on-click="saveSelected">
          {{ saving ? 'Salvando...' : `Salvar selecionados (${selectedCount})` }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Lista de orçamentos sugeridos (Orçamentos → "Sugerir do histórico").
// Categorias que já têm orçamento mensal vêm desmarcadas; marcar atualiza o
// limite do existente em vez de criar outro.
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useNotification } from '@/composables/useNotification';
import { saveBudgetSuggestion, type BudgetSuggestion } from '@/composables/useBudgetSuggestions';
import { formatCurrency } from '@/utils/chartTheme';

const props = defineProps<{
  show: boolean;
  loading: boolean;
  months: number;
  suggestions: BudgetSuggestion[];
}>();

const emit = defineEmits<{ close: []; saved: [count: number] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useNotification();

interface Row { s: BudgetSuggestion; amount: number; selected: boolean }
const rows = ref<Row[]>([]);
const saving = ref(false);

watch(() => props.suggestions, (list) => {
  rows.value = list.map((s) => ({ s, amount: s.suggested_limit, selected: !s.existing_budget_id }));
}, { immediate: true });

const selectedCount = computed(() => rows.value.filter((r) => r.selected).length);

const saveSelected = async () => {
  if (!currentWorkspace.value) return;
  saving.value = true;
  let saved = 0;
  try {
    // Tira da lista cada um salvo: se um falhar no meio, tentar de novo não
    // recria (e não bate no índice único) os que já foram.
    for (const row of rows.value.filter((r) => r.selected)) {
      await saveBudgetSuggestion(currentWorkspace.value.id, row.s, row.amount);
      rows.value = rows.value.filter((r) => r !== row);
      saved++;
    }
    success('Sucesso', `${saved} ${saved === 1 ? 'orçamento salvo' : 'orçamentos salvos'}.`);
    emit('saved', saved);
    emit('close');
  } catch (err) {
    const message = (err as { code?: string; message?: string });
    showError('Erro', `${saved ? `${saved} salvos; ` : ''}${message.code === '23505' ? 'já existe um orçamento pra essa categoria nesse período.' : message.message || 'Não foi possível salvar.'}`);
    if (saved) emit('saved', saved);
  } finally {
    saving.value = false;
  }
};
</script>
