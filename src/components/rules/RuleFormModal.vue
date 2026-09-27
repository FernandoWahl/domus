<template>
  <BaseModal :show="show" size="lg" :title="ruleId ? 'Editar regra' : 'Nova regra'" :footer-close="false" @close="$emit('close')">
    <form id="rule-form" class="space-y-6" @submit.prevent="handleSave">
      <!-- IA: descrever ou montar a partir de lançamentos -->
      <section v-if="hasOpenRouterKey !== false" class="space-y-3 rounded-xl border border-brand-500/30 bg-brand-500/[0.06] p-4">
        <label for="rule-ai-text" class="block text-xs font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-400">Criar com IA</label>
        <div class="relative">
          <input
            id="rule-ai-text"
            v-model="aiText"
            type="text"
            placeholder='Ex: "tudo de posto vai pra combustível"'
            class="h-11 w-full rounded-lg border border-gray-300 bg-white pl-3 pr-12 text-sm text-gray-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            @keydown.enter.prevent="handleAiText"
          />
          <AiButton
            size="icon"
            class="absolute right-1 top-1/2 -translate-y-1/2"
            :loading="aiTextLoading"
            :disabled="aiText.trim().length < 5"
            title="Montar a regra a partir da descrição"
            @click="handleAiText"
          />
        </div>
        <button
          type="button"
          class="text-sm font-medium text-brand-700 hover:underline dark:text-brand-400"
          @click="examplesOpen = !examplesOpen"
        >
          {{ examplesOpen ? 'Fechar exemplos' : 'Ou montar a partir de lançamentos que devem cair na regra' }}
        </button>

        <div v-if="examplesOpen" class="space-y-2">
          <input
            v-model="examplesSearch"
            type="text"
            placeholder="Buscar lançamentos por descrição..."
            aria-label="Buscar lançamentos"
            class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
          />
          <div class="max-h-52 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700">
            <p v-if="examplesLoading" class="px-3 py-2 text-sm text-gray-500 dark:text-gray-400">Carregando...</p>
            <p v-else-if="exampleOptions.length === 0" class="px-3 py-2 text-sm text-gray-500 dark:text-gray-400">Nenhum lançamento encontrado.</p>
            <label
              v-for="tx in exampleOptions"
              :key="tx.id"
              class="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2 text-sm last:border-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-white/5"
            >
              <input v-model="selectedExamples" type="checkbox" :value="tx.id" :disabled="!selectedExamples.includes(tx.id) && selectedExamples.length >= 10" class="h-4 w-4 accent-brand-500" />
              <span class="min-w-0 flex-1 truncate text-gray-800 dark:text-gray-200">{{ tx.merchant_name }}</span>
              <span class="shrink-0 text-xs text-gray-500 dark:text-gray-400">{{ formatBRL(tx.amount) }} · {{ shortDate(tx.date) }}</span>
            </label>
          </div>
          <div class="flex justify-end">
            <AiButton :loading="examplesAiLoading" :disabled="selectedExamples.length === 0" @click="handleAiExamples">
              {{ examplesAiLoading ? 'Montando...' : `Montar condição (${selectedExamples.length})` }}
            </AiButton>
          </div>
        </div>
      </section>

      <!-- Quando a descrição -->
      <section class="space-y-3">
        <h4 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Quando a descrição</h4>
        <div class="flex flex-col gap-2 sm:flex-row">
          <label class="sm:w-44">
            <span class="sr-only">Condição</span>
            <select v-model="form.match_type" class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white">
              <option value="contains">contém</option>
              <option value="starts_with">começa com</option>
              <option value="equals">é igual a</option>
            </select>
          </label>
          <div class="flex min-h-11 flex-1 flex-wrap items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2 py-1.5 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500 dark:border-gray-600 dark:bg-gray-900">
            <span
              v-for="term in form.terms"
              :key="term"
              class="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-gray-100 py-0.5 pl-2 pr-1 font-mono text-xs font-semibold text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            >
              {{ term }}
              <button type="button" class="flex h-5 w-5 items-center justify-center rounded text-gray-500 hover:text-red-500" :aria-label="`Remover ${term}`" @click="removeTerm(term)">
                <ActionIcon name="cancel" size="sm" />
              </button>
            </span>
            <input
              v-model="termInput"
              type="text"
              :placeholder="form.terms.length ? 'Outro termo (ou)...' : 'Ex: UBER — Enter pra adicionar'"
              aria-label="Termo da regra"
              class="h-8 min-w-[140px] flex-1 border-0 bg-transparent px-1 text-sm text-gray-900 focus:outline-hidden focus:ring-0 dark:text-white"
              @keydown="onTermKeydown"
              @blur="commitTermInput"
            />
          </div>
        </div>
        <p class="text-xs text-gray-500 dark:text-gray-400">Vários termos valem como "ou". Não diferencia maiúsculas nem acentos.</p>
      </section>

      <!-- Só se -->
      <section class="space-y-3">
        <h4 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Só se (opcional)</h4>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <span class="mb-1.5 block text-sm text-gray-700 dark:text-gray-300">Valor entre</span>
            <div class="flex items-center gap-2">
              <input v-model.number="minAmountInput" type="number" min="0" step="0.01" placeholder="mín." aria-label="Valor mínimo" class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white" />
              <span class="text-gray-400">e</span>
              <input v-model.number="maxAmountInput" type="number" min="0" step="0.01" placeholder="máx." aria-label="Valor máximo" class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white" />
            </div>
          </div>
          <label>
            <span class="mb-1.5 block text-sm text-gray-700 dark:text-gray-300">Conta ou cartão</span>
            <select v-model="sourceValue" class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white">
              <option value="">Qualquer conta ou cartão</option>
              <optgroup v-if="accounts.length" label="Contas">
                <option v-for="a in accounts" :key="a.id" :value="`acc:${a.id}`">{{ a.name }}</option>
              </optgroup>
              <optgroup v-if="cards.length" label="Cartões">
                <option v-for="c in cards" :key="c.id" :value="`card:${c.id}`">{{ c.name }}</option>
              </optgroup>
            </select>
          </label>
        </div>
      </section>

      <!-- Então -->
      <section class="space-y-3">
        <h4 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Então</h4>
        <div role="group" aria-label="Tipo do lançamento" class="inline-flex gap-1 rounded-xl border border-gray-200 p-1 dark:border-gray-700">
          <button
            v-for="opt in typeOptions"
            :key="opt.label"
            type="button"
            :aria-pressed="form.tx_type === opt.value"
            :disabled="opt.value === null && !!form.category_id"
            :title="opt.value === null ? 'Só pra regra sem categoria (só tags): categoria já define se é receita ou despesa' : undefined"
            class="h-9 rounded-lg px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            :class="form.tx_type === opt.value ? 'bg-gray-800 font-semibold text-white dark:bg-gray-700' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5'"
            @click="setTxType(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
        <div>
          <span class="mb-1.5 block text-sm text-gray-700 dark:text-gray-300">Categoria</span>
          <CategoryPicker
            :model-value="form.category_id"
            :categories="categories"
            :type="form.tx_type ?? 'expense'"
            @update:model-value="setCategory"
          />
        </div>
        <div>
          <span class="mb-1.5 block text-sm text-gray-700 dark:text-gray-300">Tags (opcional)</span>
          <TagMultiSelect v-model="form.tag_ids" :options="tags" />
        </div>
        <label class="flex cursor-pointer items-start gap-3 text-sm text-gray-700 dark:text-gray-300">
          <input v-model="form.only_if_empty" type="checkbox" class="mt-0.5 h-4 w-4 accent-brand-500" />
          <span>
            Só preencher quando o lançamento estiver sem categoria
            <span class="block text-xs text-gray-500 dark:text-gray-400">Desmarcado, "Aplicar agora" também troca a categoria de lançamentos antigos que batem.</span>
          </span>
        </label>
      </section>

      <!-- Prévia -->
      <section v-if="form.terms.length" aria-label="Prévia" class="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-950">
        <p v-if="previewLoading && !preview" class="text-sm text-gray-500 dark:text-gray-400">Calculando prévia...</p>
        <template v-else-if="preview">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <span class="text-sm font-semibold text-gray-900 dark:text-white">
              Bate com {{ preview.total }} {{ preview.total === 1 ? 'lançamento' : 'lançamentos' }} dos últimos 12 meses
            </span>
            <span class="text-xs text-gray-500 dark:text-gray-400">{{ preview.uncategorized }} sem categoria</span>
          </div>

          <div v-if="preview.conflicts.length" class="space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
            <p class="text-sm font-medium text-amber-700 dark:text-amber-300">Alguns já estão em outra categoria:</p>
            <p v-for="c in preview.conflicts" :key="c.category_id" class="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
              <span class="h-2 w-2 shrink-0 rounded-full" :style="{ backgroundColor: c.color || '#6b7280' }"></span>
              <span class="font-medium">{{ c.name }}</span> · {{ c.count }}× · ex: {{ c.samples.join(', ') }}
            </p>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              Se forem casos diferentes, crie uma regra mais específica (ex: "UBER EATS") acima desta{{ ruleId ? ' — ou use "Refinar com IA" na lista.' : '.' }}
            </p>
          </div>

          <div v-if="preview.shadowed_by.length" class="rounded-lg border border-gray-300 p-3 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300">
            <p class="font-medium">Regras acima já pegam parte destes lançamentos (a primeira que bate vence):</p>
            <p v-for="s in preview.shadowed_by" :key="s.rule_id" class="mt-1">
              #{{ s.position }} — {{ MATCH_TYPE_LABELS[s.match_type] }} {{ s.terms.join(' ou ') }} · {{ s.count }}×
            </p>
          </div>

          <ul v-if="preview.samples.length" class="space-y-1 text-sm">
            <li v-for="s in preview.samples" :key="s.id" class="flex justify-between gap-3">
              <span class="truncate text-gray-700 dark:text-gray-300">{{ s.merchant_name }}</span>
              <span class="shrink-0 text-xs" :class="s.conflict ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400'">
                {{ formatBRL(s.amount) }} · {{ shortDate(s.date) }}{{ s.conflict ? ' · outra categoria' : '' }}
              </span>
            </li>
          </ul>

          <label v-if="applyCount > 0" class="flex cursor-pointer items-center gap-3 pt-1 text-sm text-gray-900 dark:text-white">
            <input v-model="applyNow" type="checkbox" class="h-4 w-4 accent-brand-500" />
            Aplicar agora {{ form.only_if_empty ? `nos ${applyCount} sem categoria` : `nos ${applyCount} lançamentos que batem` }}
          </label>
        </template>
      </section>
    </form>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Cancelar</Button>
        <Button type="submit" form="rule-form" variant="primary" size="sm" icon="save" :disabled="saving || !canSave">
          {{ saving ? 'Salvando...' : 'Salvar regra' }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Criar/editar regra de categorização (mockup "Nova regra"): condição,
// filtros, ação, prévia com conflitos e regras acima que já pegam os mesmos
// lançamentos, e IA pra montar a regra (texto livre ou exemplos).
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import AiButton from '@/components/ui/AiButton.vue';
import ActionIcon from '@/components/ui/ActionIcon.vue';
import CategoryPicker from '@/components/financial/CategoryPicker.vue';
import TagMultiSelect from '@/components/common/TagMultiSelect.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import {
  aiRuleFromExamples,
  aiRuleFromText,
  applyRules,
  emptyRuleInput,
  previewRule,
  saveRule,
  type RuleDraft,
  type RuleInput,
  type RulePreview,
} from '@/composables/useCategorizationRules';
import { addTerms, MATCH_TYPE_LABELS, normalizeRuleText, shortDate, type RuleTxType } from '@/utils/categorizationRules';

interface Named { id: string; name: string }
interface CategoryOption { id: string; name: string; type: 'income' | 'expense' | 'both' | 'estoque' | 'goal'; color?: string | null; icon_slug?: string | null; parent_id?: string | null; is_hidden?: boolean | null }
interface TagOption { id: string; name: string; color: string }

const props = defineProps<{
  show: boolean;
  ruleId?: string | null;
  // Valores iniciais (regra existente, sugestão da IA ou atalho de correção).
  initial?: RuleInput | null;
  origin?: string;
  categories: CategoryOption[];
  tags: TagOption[];
  accounts: Named[];
  cards: Named[];
}>();

const emit = defineEmits<{ close: []; saved: [result: { id: string; applied: number }] }>();

const { currentWorkspace, hasOpenRouterKey } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const form = ref<RuleInput>(emptyRuleInput());
const termInput = ref('');
const saving = ref(false);
const applyNow = ref(true);

// Despesa/Receita primeiro; "Receita ou despesa" só vale pra regra sem
// categoria (só tags) — a categoria já define o tipo.
const typeOptions: { label: string; value: RuleTxType | null }[] = [
  { label: 'Despesa', value: 'expense' },
  { label: 'Receita', value: 'income' },
  { label: 'Receita ou despesa', value: null },
];

const categoryType = (id: string | null) => {
  const type = props.categories.find((c) => c.id === id)?.type;
  return type === 'income' || type === 'expense' ? type : null;
};

// Trocar o tipo tira a categoria do outro tipo (não existe combinação inválida).
const setTxType = (type: RuleTxType | null) => {
  if (type === null && form.value.category_id) return;
  form.value.tx_type = type;
  const current = categoryType(form.value.category_id);
  if (type && current && current !== type) form.value.category_id = null;
};

// Escolher a categoria ajusta o tipo ao dela.
const setCategory = (id: string | null) => {
  form.value.category_id = id || null;
  const type = categoryType(form.value.category_id);
  if (type) form.value.tx_type = type;
};

// Regras antigas/rascunhos: com categoria, o tipo é o dela; sem nada, despesa.
const normalizeType = (input: RuleInput): RuleInput => {
  const type = categoryType(input.category_id);
  if (type) return { ...input, tx_type: type };
  if (!input.category_id && input.tag_ids.length === 0 && input.tx_type === null) return { ...input, tx_type: 'expense' };
  return input;
};

// Valor vazio no input number vira '' — guarda null.
const minAmountInput = computed<number | ''>({
  get: () => form.value.min_amount ?? '',
  set: (v) => { form.value.min_amount = v === '' || v === null || Number.isNaN(Number(v)) ? null : Number(v); },
});
const maxAmountInput = computed<number | ''>({
  get: () => form.value.max_amount ?? '',
  set: (v) => { form.value.max_amount = v === '' || v === null || Number.isNaN(Number(v)) ? null : Number(v); },
});

// Conta OU cartão num select só ("acc:<id>" / "card:<id>").
const sourceValue = computed({
  get: () => (form.value.account_id ? `acc:${form.value.account_id}` : form.value.credit_card_id ? `card:${form.value.credit_card_id}` : ''),
  set: (v: string) => {
    form.value.account_id = v.startsWith('acc:') ? v.slice(4) : null;
    form.value.credit_card_id = v.startsWith('card:') ? v.slice(5) : null;
  },
});

const amountsValid = computed(() => form.value.min_amount === null || form.value.max_amount === null || form.value.min_amount <= form.value.max_amount);
const canSave = computed(() => form.value.terms.length > 0 && (!!form.value.category_id || form.value.tag_ids.length > 0) && amountsValid.value);

const commitTermInput = () => {
  if (!termInput.value.trim()) return;
  form.value.terms = addTerms(form.value.terms, termInput.value);
  termInput.value = '';
};
// Enter ou vírgula fecham o termo; Backspace no campo vazio tira o último.
const onTermKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault();
    commitTermInput();
  } else if (event.key === 'Backspace' && !termInput.value && form.value.terms.length) {
    form.value.terms = form.value.terms.slice(0, -1);
  }
};
const removeTerm = (term: string) => {
  form.value.terms = form.value.terms.filter((t) => normalizeRuleText(t) !== normalizeRuleText(term));
};

const applyDraft = (draft: RuleDraft | RuleInput) => {
  form.value = {
    ...form.value,
    match_type: draft.match_type,
    terms: [...draft.terms],
    tx_type: draft.tx_type,
    min_amount: draft.min_amount,
    max_amount: draft.max_amount,
    account_id: draft.account_id,
    credit_card_id: draft.credit_card_id,
    category_id: draft.category_id ?? form.value.category_id,
    tag_ids: draft.tag_ids?.length ? [...draft.tag_ids] : form.value.tag_ids,
  };
  form.value = normalizeType(form.value);
};

watch(() => props.show, (open) => {
  if (!open) return;
  form.value = normalizeType(props.initial ? { ...emptyRuleInput(), ...props.initial, terms: [...props.initial.terms], tag_ids: [...props.initial.tag_ids] } : emptyRuleInput());
  termInput.value = '';
  applyNow.value = true;
  preview.value = null;
  aiText.value = '';
  examplesOpen.value = false;
  selectedExamples.value = [];
  examplesSearch.value = '';
}, { immediate: true });

// ---- Prévia (debounce) ----
const preview = ref<RulePreview | null>(null);
const previewLoading = ref(false);
let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewSeq = 0;

const applyCount = computed(() => {
  if (!preview.value) return 0;
  return form.value.only_if_empty
    ? preview.value.uncategorized
    : preview.value.uncategorized + preview.value.conflicts.reduce((sum, c) => sum + c.count, 0);
});

watch(
  () => [props.show, form.value.match_type, form.value.terms.join('\u0001'), form.value.tx_type, form.value.min_amount, form.value.max_amount, form.value.account_id, form.value.credit_card_id, form.value.category_id],
  () => {
    clearTimeout(previewTimer);
    if (!props.show || !currentWorkspace.value || form.value.terms.length === 0 || !amountsValid.value) {
      preview.value = null;
      return;
    }
    previewTimer = setTimeout(async () => {
      const seq = ++previewSeq;
      previewLoading.value = true;
      try {
        const result = await previewRule(currentWorkspace.value!.id, form.value, props.ruleId);
        if (seq === previewSeq) preview.value = result;
      } catch (err) {
        console.error('Erro na prévia da regra:', err);
      } finally {
        if (seq === previewSeq) previewLoading.value = false;
      }
    }, 400);
  },
);

// ---- IA: texto livre ----
const aiText = ref('');
const aiTextLoading = ref(false);
const handleAiText = async () => {
  if (!currentWorkspace.value || aiText.value.trim().length < 5 || aiTextLoading.value) return;
  aiTextLoading.value = true;
  try {
    applyDraft(await aiRuleFromText(currentWorkspace.value.id, aiText.value.trim()));
    success('Regra montada pela IA — confira a prévia antes de salvar.');
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Não foi possível montar a regra.');
  } finally {
    aiTextLoading.value = false;
  }
};

// ---- IA: a partir de lançamentos ----
const examplesOpen = ref(false);
const examplesSearch = ref('');
const examplesLoading = ref(false);
const exampleOptions = ref<{ id: string; merchant_name: string; amount: number; date: string }[]>([]);
const selectedExamples = ref<string[]>([]);
const examplesAiLoading = ref(false);
let examplesTimer: ReturnType<typeof setTimeout> | undefined;

const loadExamples = async () => {
  if (!currentWorkspace.value) return;
  examplesLoading.value = true;
  try {
    let query = supabase
      .from('transactions')
      .select('id, merchant_name, amount, date')
      .eq('workspace_id', currentWorkspace.value.id)
      .in('type', ['income', 'expense'])
      .not('merchant_name', 'is', null)
      .order('date', { ascending: false })
      .limit(40);
    const term = examplesSearch.value.trim().replace(/[%,()]/g, '');
    if (term) query = query.ilike('merchant_name', `%${term}%`);
    const { data, error } = await query;
    if (error) throw error;
    // Mantém os já marcados visíveis mesmo fora da busca atual.
    const kept = exampleOptions.value.filter((t) => selectedExamples.value.includes(t.id));
    const fresh = (data ?? []) as typeof exampleOptions.value;
    exampleOptions.value = [...kept, ...fresh.filter((t) => !kept.some((k) => k.id === t.id))];
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Não foi possível carregar os lançamentos.');
  } finally {
    examplesLoading.value = false;
  }
};

watch(examplesOpen, (open) => { if (open && exampleOptions.value.length === 0) loadExamples(); });
watch(examplesSearch, () => {
  clearTimeout(examplesTimer);
  examplesTimer = setTimeout(loadExamples, 300);
});

const handleAiExamples = async () => {
  if (!currentWorkspace.value || selectedExamples.value.length === 0) return;
  examplesAiLoading.value = true;
  try {
    applyDraft(await aiRuleFromExamples(currentWorkspace.value.id, selectedExamples.value));
    examplesOpen.value = false;
    success('Condição montada a partir dos exemplos — confira a prévia.');
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Não foi possível montar a condição.');
  } finally {
    examplesAiLoading.value = false;
  }
};

// ---- Salvar ----
const handleSave = async () => {
  commitTermInput();
  if (!currentWorkspace.value || !canSave.value) return;
  saving.value = true;
  try {
    const id = await saveRule(currentWorkspace.value.id, form.value, props.ruleId, props.origin ?? 'manual');
    let applied = 0;
    if (applyNow.value && applyCount.value > 0) applied = await applyRules(currentWorkspace.value.id, id);
    emit('saved', { id, applied });
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível salvar a regra.');
  } finally {
    saving.value = false;
  }
};

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatBRL = (value: number) => BRL.format(Math.abs(Number(value) || 0));
</script>
