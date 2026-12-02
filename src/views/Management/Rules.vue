<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Regras">
      <template #actions>
        <PageAddButton label="Nova regra" @click="openCreate(null)" />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <div class="mb-6 space-y-4">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Categoria e tags aplicadas na hora, sem IA, sempre do mesmo jeito. A primeira regra que bate vence.
        </p>

        <!-- Cobertura (previsão de quanto as regras resolvem sozinhas) -->
        <section
          v-if="coverage && coverage.total > 0"
          aria-label="Cobertura das regras"
          class="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900 sm:flex-row sm:items-center sm:gap-6"
        >
          <div class="flex items-baseline gap-2">
            <span class="text-3xl font-semibold tabular-nums text-gray-900 dark:text-white">{{ coveragePct }}%</span>
            <span class="text-sm text-gray-500 dark:text-gray-400">dos lançamentos dos últimos {{ coverage.days }} dias</span>
          </div>
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800" role="progressbar" :aria-valuenow="coveragePct" aria-valuemin="0" aria-valuemax="100">
              <div class="h-full rounded-full bg-brand-500" :style="{ width: `${coveragePct}%` }"></div>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              {{ coverage.covered }} de {{ coverage.total }} seriam categorizados por regras (sem custo de IA).
              {{ coverage.applied_by_rules }} já foram · {{ coverage.categorized_by_ai }} pela IA · {{ coverage.uncategorized }} sem categoria.
            </p>
          </div>
        </section>

        <!-- Sugestões a partir do histórico -->
        <section
          v-if="candidatesCount > 0"
          aria-label="Regras sugeridas"
          class="flex flex-col gap-3 rounded-2xl border border-brand-500/30 bg-brand-500/[0.08] p-4 sm:flex-row sm:items-center"
        >
          <ActionIcon name="ai" class="!h-5 !w-5 text-brand-600 dark:text-brand-400" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-brand-700 dark:text-brand-300">
              {{ candidatesCount }} {{ candidatesCount === 1 ? 'regra possível' : 'regras possíveis' }} no seu histórico
            </p>
            <p class="text-xs text-gray-600 dark:text-gray-300">Descrições que se repetem e você categoriza sempre igual (ou que ainda estão sem categoria).</p>
          </div>
          <button v-role="'finance'"
            type="button"
            class="h-10 shrink-0 rounded-lg border border-brand-500/40 px-4 text-sm font-semibold text-brand-700 hover:bg-brand-500/10 dark:text-brand-300"
            @click="openSuggestions"
          >Revisar sugestões</button>
        </section>

        <!-- Status + busca + IA -->
        <div class="flex flex-row items-center justify-between gap-3 sm:gap-4">
          <FilterPillSelector v-model="statusFilter" sheet-title="Status" :options="statusOptions" />
          <div class="flex w-full max-w-md flex-1 items-center gap-2">
            <div class="relative min-w-0 flex-1">
              <svg class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Buscar por texto, categoria ou tag..."
                aria-label="Buscar regras"
                class="h-11 w-full rounded-lg border border-gray-300 pl-10 pr-10 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              />
              <button v-if="searchQuery" type="button" class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" title="Limpar busca" @click="searchQuery = ''">
                <ActionIcon name="cancel" />
              </button>
            </div>
            <DropdownMenu v-role="'finance'"
              v-if="hasOpenRouterKey !== false"
              root-class="relative shrink-0"
              :buttonClass="AI_TRIGGER_CLASS"
              menuClass="absolute right-0 top-full mt-2 z-40 w-64 p-2 space-y-1 bg-white border border-gray-200 rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
            >
              <template #icon>
                <ActionIcon name="ai" />
                <span>IA</span>
                <svg class="h-3 w-3 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </template>
              <template #menu>
                <button type="button" class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700" @click="openSuggestions">
                  <ActionIcon name="ai" class="text-gray-400" />
                  Sugerir regras do histórico
                </button>
                <button type="button" class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700" @click="openCreate(null)">
                  <ActionIcon name="plus" class="text-gray-400" />
                  Criar regra descrevendo
                </button>
                <button type="button" :disabled="applyingAll || rules.length === 0" class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700" @click="handleApplyAll">
                  <ActionIcon name="sync" class="text-gray-400" />
                  {{ applyingAll ? 'Aplicando...' : 'Aplicar regras nos sem categoria' }}
                </button>
              </template>
            </DropdownMenu>
          </div>
        </div>
      </div>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="visibleRules.length === 0"
        :title="rules.length ? 'Nenhuma regra encontrada' : 'Nenhuma regra ainda'"
        :description="rules.length ? 'Tente outro filtro ou termo.' : 'Crie a primeira — ou deixe a IA sugerir a partir do seu histórico.'"
      />

      <template v-else>
        <draggable
          v-if="canReorder"
          v-model="rules"
          item-key="id"
          handle=".rule-drag"
          :animation="150"
          class="space-y-2.5"
          @end="persistOrder"
        >
          <template #item="{ element }">
            <RuleRow
              :rule="element"
              :draggable-row="true"
              v-bind="rowBindings(element)"
              @toggle="toggleActive(element)"
              @edit="openEdit(element)"
              @apply="handleApplyOne(element)"
              @refine="openRefine(element)"
              @conflicts="openConflicts(element)"
              @delete="confirmDelete(element)"
            />
          </template>
        </draggable>
        <div v-else class="space-y-2.5">
          <RuleRow
            v-for="rule in visibleRules"
            :key="rule.id"
            :rule="rule"
            :draggable-row="false"
            v-bind="rowBindings(rule)"
            @toggle="toggleActive(rule)"
            @edit="openEdit(rule)"
            @apply="handleApplyOne(rule)"
            @refine="openRefine(rule)"
            @conflicts="openConflicts(rule)"
            @delete="confirmDelete(rule)"
          />
        </div>
        <p class="mt-4 text-xs text-gray-500 dark:text-gray-400">
          {{ canReorder ? 'Arraste pela alça pra mudar a ordem. ' : 'Limpe a busca e o filtro pra reordenar. ' }}Regras só preenchem lançamentos sem categoria; a IA entra quando nenhuma regra bate. Pra trocar os que já estão em outra categoria, use o selo “Conflito”.
        </p>
      </template>
    </PageCard>

    <RuleFormModal
      :show="form.show"
      :rule-id="form.ruleId"
      :initial="form.initial"
      :origin="form.origin"
      :categories="categories"
      :tags="tags"
      :accounts="accounts"
      :cards="cards"
      @close="closeForm"
      @saved="handleSaved"
    />

    <RuleSuggestionsModal
      :show="suggestions.show"
      :drafts="suggestions.drafts"
      :loading="suggestions.loading"
      :mode="suggestions.mode"
      :place-above-rule-id="suggestions.placeAbove"
      :categories="categories"
      @close="suggestions.show = false"
      @edit="editDraft"
      @created="loadAll"
    />

    <RuleConflictsModal
      :show="conflictsModal.show"
      :rule-id="conflictsModal.rule?.id ?? null"
      :rule-title="conflictsModal.rule ? ruleTitle(conflictsModal.rule) : ''"
      :target-label="conflictsModal.rule ? categoryName(conflictsModal.rule.category_id) : ''"
      :target-color="conflictsModal.rule ? categories.find((c) => c.id === conflictsModal.rule?.category_id)?.color ?? null : null"
      @close="conflictsModal.show = false"
      @applied="loadAll"
    />

    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir regra"
      message="Excluir a regra:"
      :loading="deleteModal.loading"
      @cancel="deleteModal.show = false"
      @confirm="handleDelete"
    >
      <template #extra>
        <p class="font-semibold text-gray-900 dark:text-white">{{ deleteModal.rule ? ruleTitle(deleteModal.rule) : '' }}</p>
        <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Lançamentos já categorizados por ela continuam como estão.</p>
      </template>
    </ConfirmModal>
  </AdminLayout>
</template>

<script setup lang="ts">
// Regras de categorização (menu Gestão, abaixo de Tags) — ver mockup
// "Domus — Regras de categorização" e migration 20260927010000.
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import draggable from 'vuedraggable';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import PageCard from '@/components/ui/PageCard.vue';
import FilterPillSelector from '@/components/ui/FilterPillSelector.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import ActionIcon from '@/components/ui/ActionIcon.vue';
import RuleRow from '@/components/rules/RuleRow.vue';
import RuleFormModal from '@/components/rules/RuleFormModal.vue';
import RuleSuggestionsModal from '@/components/rules/RuleSuggestionsModal.vue';
import RuleConflictsModal from '@/components/rules/RuleConflictsModal.vue';
import { AI_TRIGGER_CLASS } from '@/components/ui/aiStyles';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import {
  aiRefineRule,
  aiSuggestRules,
  applyRules,
  deleteRule,
  draftToInput,
  draftsFromCandidates,
  getRuleCandidates,
  getRulesCoverage,
  getRulesHealth,
  listRules,
  reorderRules,
  setRuleActive,
  type CategorizationRule,
  type RuleDraft,
  type RuleInput,
} from '@/composables/useCategorizationRules';
import { coveragePercent, filterChips, healthBadges, MATCH_TYPE_LABELS, normalizeRuleText, type RuleCoverage, type RuleHealth } from '@/utils/categorizationRules';

interface CategoryRow { id: string; name: string; type: 'income' | 'expense' | 'both' | 'estoque' | 'goal'; color: string | null; icon_slug: string | null; parent_id: string | null; is_hidden: boolean }
interface Named { id: string; name: string }
interface TagRow { id: string; name: string; color: string }

const route = useRoute();
const router = useRouter();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const loading = ref(false);
const rules = ref<CategorizationRule[]>([]);
const health = ref<Record<string, RuleHealth>>({});
const coverage = ref<RuleCoverage | null>(null);
const candidatesCount = ref(0);
const categories = ref<CategoryRow[]>([]);
const tags = ref<TagRow[]>([]);
const accounts = ref<Named[]>([]);
const cards = ref<Named[]>([]);

const coveragePct = computed(() => coveragePercent(coverage.value));

// ---- filtros ----
type StatusFilter = 'all' | 'active' | 'paused';
const statusFilter = ref<StatusFilter>('all');
const searchQuery = ref('');
const isPaused = (r: CategorizationRule) => !r.is_active || !!health.value[r.id]?.category_hidden;
const statusOptions = computed(() => [
  { value: 'all' as StatusFilter, label: 'Todas', count: rules.value.length },
  { value: 'active' as StatusFilter, label: 'Ativas', count: rules.value.filter((r) => !isPaused(r)).length },
  { value: 'paused' as StatusFilter, label: 'Pausadas', count: rules.value.filter(isPaused).length },
]);

const categoryName = (id: string | null) => {
  const c = categories.value.find((x) => x.id === id);
  if (!c) return '';
  const parent = c.parent_id ? categories.value.find((p) => p.id === c.parent_id) : null;
  return parent ? `${parent.name} › ${c.name}` : c.name;
};
const tagNames = (ids: string[]) => ids.map((id) => tags.value.find((t) => t.id === id)?.name).filter((n): n is string => !!n);
const ruleTitle = (r: CategorizationRule) => `Descrição ${MATCH_TYPE_LABELS[r.match_type]} ${r.terms.join(' ou ')}`;

const visibleRules = computed(() => {
  const term = normalizeRuleText(searchQuery.value);
  return rules.value.filter((r) => {
    if (statusFilter.value === 'active' && isPaused(r)) return false;
    if (statusFilter.value === 'paused' && !isPaused(r)) return false;
    if (!term) return true;
    const haystack = normalizeRuleText([...r.terms, categoryName(r.category_id), ...tagNames(r.tag_ids)].join(' '));
    return haystack.includes(term);
  });
});
// Reordenar só com a lista completa (a ordem é global).
const canReorder = computed(() => statusFilter.value === 'all' && !searchQuery.value.trim());

const rowBindings = (r: CategorizationRule) => {
  const cat = categories.value.find((c) => c.id === r.category_id);
  const h = health.value[r.id];
  return {
    categoryLabel: categoryName(r.category_id),
    categoryColor: cat?.color || '#71717a',
    tagLabels: tagNames(r.tag_ids),
    filterChips: filterChips({
      tx_type: r.tx_type,
      min_amount: r.min_amount,
      max_amount: r.max_amount,
      account_name: accounts.value.find((a) => a.id === r.account_id)?.name,
      card_name: cards.value.find((c) => c.id === r.credit_card_id)?.name,
    }),
    badges: healthBadges(h, r.is_active),
    health: h,
    canRefine: hasOpenRouterKey.value !== false && (h?.conflicts ?? 0) + (h?.corrected ?? 0) > 0,
  };
};

// ---- carga ----
const loadAll = async () => {
  if (!currentWorkspace.value) return;
  const ws = currentWorkspace.value.id;
  loading.value = rules.value.length === 0;
  try {
    const [ruleList, healthRows, cov, candidates, cats, tagRes, accRes, cardRes] = await Promise.all([
      listRules(ws),
      getRulesHealth(ws),
      getRulesCoverage(ws),
      getRuleCandidates(ws),
      supabase.from('categories_resolved').select('id, name, type, color, icon_slug, parent_id, is_hidden').eq('workspace_id', ws).order('name'),
      supabase.from('tags').select('id, name, color').eq('workspace_id', ws).order('name'),
      supabase.from('accounts').select('id, name').eq('workspace_id', ws).eq('archived', false).order('name'),
      supabase.from('credit_cards').select('id, name').eq('workspace_id', ws).eq('archived', false).order('name'),
    ]);
    for (const res of [cats, tagRes, accRes, cardRes]) if (res.error) throw res.error;
    rules.value = ruleList;
    health.value = Object.fromEntries(healthRows.map((h) => [h.rule_id, h]));
    coverage.value = cov;
    candidatesCount.value = candidates.length;
    categories.value = (cats.data ?? []) as CategoryRow[];
    tags.value = (tagRes.data ?? []) as TagRow[];
    accounts.value = (accRes.data ?? []) as Named[];
    cards.value = (cardRes.data ?? []) as Named[];
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível carregar as regras.');
  } finally {
    loading.value = false;
  }
};

// ---- ordem / ativa / excluir / aplicar ----
const persistOrder = async () => {
  if (!currentWorkspace.value) return;
  try {
    await reorderRules(currentWorkspace.value.id, rules.value.map((r) => r.id));
    rules.value = rules.value.map((r, i) => ({ ...r, position: i + 1 }));
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível salvar a ordem.');
    await loadAll();
  }
};

const toggleActive = async (rule: CategorizationRule) => {
  if (!currentWorkspace.value) return;
  try {
    await setRuleActive(currentWorkspace.value.id, rule.id, !rule.is_active);
    rule.is_active = !rule.is_active;
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível alterar a regra.');
  }
};

const applyingAll = ref(false);
const handleApplyAll = async () => {
  if (!currentWorkspace.value) return;
  applyingAll.value = true;
  try {
    const n = await applyRules(currentWorkspace.value.id);
    success(n ? `${n} lançamento${n === 1 ? '' : 's'} categorizado${n === 1 ? '' : 's'} pelas regras.` : 'Nenhum lançamento sem categoria bate com as regras.');
    await loadAll();
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível aplicar as regras.');
  } finally {
    applyingAll.value = false;
  }
};

// Selo "Conflito" / "Revisar divergentes": escolher quais lançamentos que a
// regra pega (mas estão em outra categoria) passam pra categoria dela.
const conflictsModal = ref<{ show: boolean; rule: CategorizationRule | null }>({ show: false, rule: null });
const openConflicts = (rule: CategorizationRule) => {
  if (!rule.category_id) return;
  conflictsModal.value = { show: true, rule };
};

const handleApplyOne = async (rule: CategorizationRule) => {
  if (!currentWorkspace.value) return;
  try {
    const n = await applyRules(currentWorkspace.value.id, rule.id);
    success(n ? `Regra aplicada em ${n} lançamento${n === 1 ? '' : 's'}.` : 'Nenhum lançamento pendente bate com essa regra.');
    await loadAll();
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível aplicar a regra.');
  }
};

const deleteModal = ref<{ show: boolean; loading: boolean; rule: CategorizationRule | null }>({ show: false, loading: false, rule: null });
const confirmDelete = (rule: CategorizationRule) => { deleteModal.value = { show: true, loading: false, rule }; };
const handleDelete = async () => {
  const rule = deleteModal.value.rule;
  if (!rule || !currentWorkspace.value) return;
  deleteModal.value.loading = true;
  try {
    await deleteRule(currentWorkspace.value.id, rule.id);
    deleteModal.value.show = false;
    success('Regra excluída.');
    await loadAll();
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível excluir a regra.');
  } finally {
    deleteModal.value.loading = false;
  }
};

// ---- formulário ----
const form = ref<{ show: boolean; ruleId: string | null; initial: RuleInput | null; origin: string }>({ show: false, ruleId: null, initial: null, origin: 'manual' });
const openCreate = (initial: RuleInput | null, origin = 'manual') => { form.value = { show: true, ruleId: null, initial, origin }; };
const openEdit = (rule: CategorizationRule) => {
  form.value = {
    show: true,
    ruleId: rule.id,
    origin: rule.origin,
    initial: {
      match_type: rule.match_type, terms: [...rule.terms], tx_type: rule.tx_type,
      min_amount: rule.min_amount, max_amount: rule.max_amount, account_id: rule.account_id,
      credit_card_id: rule.credit_card_id, category_id: rule.category_id, tag_ids: [...rule.tag_ids], only_if_empty: rule.only_if_empty,
    },
  };
};
const editDraft = (draft: RuleDraft) => openCreate(draftToInput(draft), draft.origin);
const closeForm = () => {
  form.value.show = false;
  if (route.query.draft) void router.replace({ query: {} });
};
const handleSaved = async ({ applied }: { id: string; applied: number }) => {
  success(`Regra salva${applied ? ` e aplicada em ${applied} lançamento${applied === 1 ? '' : 's'}` : ''}.`);
  closeForm();
  await loadAll();
};

// ---- IA: sugestões e refino ----
const suggestions = ref<{ show: boolean; loading: boolean; drafts: RuleDraft[]; mode: 'suggest' | 'refine'; placeAbove: string | null }>({
  show: false, loading: false, drafts: [], mode: 'suggest', placeAbove: null,
});

const openSuggestions = async () => {
  if (!currentWorkspace.value) return;
  suggestions.value = { show: true, loading: true, drafts: [], mode: 'suggest', placeAbove: null };
  try {
    // Sem chave de IA: só as candidatas já consistentes no histórico.
    suggestions.value.drafts = hasOpenRouterKey.value === false
      ? draftsFromCandidates(await getRuleCandidates(currentWorkspace.value.id))
      : await aiSuggestRules(currentWorkspace.value.id);
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível sugerir regras.');
    suggestions.value.show = false;
  } finally {
    suggestions.value.loading = false;
  }
};

const openRefine = async (rule: CategorizationRule) => {
  if (!currentWorkspace.value) return;
  suggestions.value = { show: true, loading: true, drafts: [], mode: 'refine', placeAbove: rule.id };
  try {
    const r = await aiRefineRule(currentWorkspace.value.id, rule.id);
    suggestions.value.drafts = r.drafts;
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível refinar a regra.');
    suggestions.value.show = false;
  } finally {
    suggestions.value.loading = false;
  }
};

// "Ajustar regra" do aviso de correção: /rules?draft=<json RuleInput>.
const openDraftFromQuery = () => {
  const raw = route.query.draft;
  if (typeof raw !== 'string' || !raw) return;
  try {
    const parsed = JSON.parse(raw) as Partial<RuleInput>;
    if (!Array.isArray(parsed.terms)) return;
    openCreate({
      match_type: parsed.match_type ?? 'contains', terms: parsed.terms.map(String), tx_type: parsed.tx_type ?? null,
      min_amount: null, max_amount: null, account_id: null, credit_card_id: null,
      category_id: parsed.category_id ?? null, tag_ids: [], only_if_empty: true,
    }, 'correction');
  } catch {
    // rascunho inválido na URL: ignora
  }
};

watch(() => currentWorkspace.value?.id, loadAll);
watch(() => route.query.draft, openDraftFromQuery);
onMounted(async () => {
  await loadAll();
  openDraftFromQuery();
});
</script>
