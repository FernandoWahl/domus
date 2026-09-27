<template>
  <BaseModal :show="show" size="lg" :title="title" :footer-close="false" @close="$emit('close')">
    <div class="space-y-4">
      <p class="text-sm text-gray-500 dark:text-gray-400">{{ subtitle }}</p>

      <div v-if="loading" class="flex items-center gap-3 rounded-xl border border-gray-200 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
        <svg class="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
        Analisando seu histórico...
      </div>

      <p v-else-if="items.length === 0" class="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        {{ emptyText }}
      </p>

      <ul v-else class="space-y-2">
        <li
          v-for="(draft, index) in items"
          :key="index"
          class="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700 sm:flex-row sm:items-center"
        >
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="txTypeBadge(draft.tx_type).classes">{{ txTypeBadge(draft.tx_type).label }}</span>
              <span>Descrição {{ MATCH_TYPE_LABELS[draft.match_type] }}</span>
              <span
                v-for="term in draft.terms"
                :key="term"
                class="rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 font-mono text-xs font-semibold text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              >{{ term }}</span>
              <svg class="h-4 w-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 12h14M13 6l6 6-6 6" /></svg>
              <span class="flex items-center gap-1.5 font-medium text-gray-900 dark:text-white">
                <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: categoryOf(draft.category_id)?.color || '#6b7280' }"></span>
                {{ categoryLabel(draft.category_id) }}
              </span>
            </div>
            <p v-if="draft.reason" class="text-xs text-gray-500 dark:text-gray-400">{{ draft.reason }}</p>
            <p v-if="draft.samples?.length" class="truncate text-xs text-gray-400 dark:text-gray-500">
              {{ draft.count ? `${draft.count}× · ` : '' }}ex: {{ draft.samples.join(' · ') }}
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <button
              type="button"
              class="h-10 rounded-lg px-3 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5"
              @click="discard(index)"
            >Descartar</button>
            <button
              type="button"
              class="h-10 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/5"
              @click="$emit('edit', draft); discard(index)"
            >Editar</button>
            <button
              type="button"
              class="h-10 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-gray-900 hover:bg-brand-600 disabled:opacity-50"
              :disabled="savingIndex !== null"
              @click="accept(index)"
            >{{ savingIndex === index ? 'Salvando...' : 'Criar regra' }}</button>
          </div>
        </li>
      </ul>
    </div>

    <template #footer>
      <div class="flex justify-end gap-3">
        <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="() => $emit('close')">Fechar</Button>
        <Button v-if="items.length > 1" type="button" variant="primary" size="sm" icon="save" :disabled="savingIndex !== null || acceptingAll" :on-click="acceptAll">
          {{ acceptingAll ? 'Criando...' : `Criar todas (${items.length})` }}
        </Button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
// Lista de regras sugeridas (IA "Sugerir regras" e "Refinar com IA"): criar
// (salva e já aplica nos lançamentos sem categoria), editar no formulário ou
// descartar. No refino, a regra criada vai pra cima da regra original.
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { applyRules, draftToInput, placeRuleAbove, saveRule, type RuleDraft } from '@/composables/useCategorizationRules';
import { MATCH_TYPE_LABELS, normalizeRuleText, ruleTextMatches, txTypeBadge } from '@/utils/categorizationRules';

interface CategoryOption { id: string; name: string; color?: string | null; parent_id?: string | null }

const props = defineProps<{
  show: boolean;
  drafts: RuleDraft[];
  loading: boolean;
  mode: 'suggest' | 'refine';
  placeAboveRuleId?: string | null;
  categories: CategoryOption[];
}>();

const emit = defineEmits<{ close: []; edit: [draft: RuleDraft]; created: [count: number, applied: number] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const items = ref<RuleDraft[]>([]);
const savingIndex = ref<number | null>(null);
const acceptingAll = ref(false);

watch(() => props.drafts, (d) => { items.value = [...d]; }, { immediate: true });

const title = computed(() => (props.mode === 'refine' ? 'Refinar regra com IA' : 'Regras sugeridas'));
const subtitle = computed(() => (props.mode === 'refine'
  ? 'Regras mais específicas pros lançamentos que a regra pega mas estão em outra categoria. Elas entram acima da original.'
  : 'A partir de descrições que se repetem no seu histórico. Ao criar, a regra já é aplicada nos lançamentos sem categoria.'));
const emptyText = computed(() => (props.mode === 'refine'
  ? 'A IA não encontrou uma divisão melhor pra essa regra.'
  : 'Nenhuma sugestão por enquanto — elas aparecem conforme você categoriza lançamentos parecidos.'));

const categoryOf = (id: string | null) => props.categories.find((c) => c.id === id) ?? null;
const categoryLabel = (id: string | null) => {
  const c = categoryOf(id);
  if (!c) return 'Só tags';
  const parent = c.parent_id ? props.categories.find((p) => p.id === c.parent_id) : null;
  return parent ? `${parent.name} › ${c.name}` : c.name;
};

const discard = (index: number) => { items.value.splice(index, 1); };

// Depois de criar uma regra, tira da lista as sugestões que ela já cobre
// (mesmo termo ou exemplos que a regra nova pega).
const dropCoveredBy = (created: RuleDraft) => {
  const createdTerms = new Set(created.terms.map(normalizeRuleText));
  items.value = items.value.filter((d) =>
    !d.terms.some((t) => createdTerms.has(normalizeRuleText(t)))
    && !(d.samples ?? []).some((s) => ruleTextMatches(created.match_type, created.terms, s)),
  );
};

// Salva, posiciona (refino) e aplica. Devolve quantos lançamentos categorizou.
const createOne = async (draft: RuleDraft): Promise<number> => {
  const ws = currentWorkspace.value!.id;
  const id = await saveRule(ws, draftToInput(draft), null, props.mode === 'refine' ? 'ai' : 'suggested');
  if (props.mode === 'refine' && props.placeAboveRuleId) await placeRuleAbove(ws, id, props.placeAboveRuleId);
  return applyRules(ws, id);
};

const accept = async (index: number) => {
  if (!currentWorkspace.value) return;
  savingIndex.value = index;
  try {
    const created = items.value[index];
    const applied = await createOne(created);
    items.value.splice(index, 1);
    dropCoveredBy(created);
    success(`Regra criada${applied ? ` e aplicada em ${applied} lançamento${applied === 1 ? '' : 's'}` : ''}.`);
    emit('created', 1, applied);
  } catch (err) {
    showError((err as { message?: string })?.message || 'Não foi possível criar a regra.');
  } finally {
    savingIndex.value = null;
  }
};

const acceptAll = async () => {
  if (!currentWorkspace.value) return;
  acceptingAll.value = true;
  let created = 0;
  let applied = 0;
  try {
    while (items.value.length) {
      const next = items.value[0];
      applied += await createOne(next);
      items.value.splice(0, 1);
      dropCoveredBy(next);
      created++;
    }
    success(`${created} regras criadas${applied ? `, aplicadas em ${applied} lançamentos` : ''}.`);
  } catch (err) {
    showError(`${created ? `${created} criadas; ` : ''}${(err as { message?: string })?.message || 'Não foi possível criar as regras.'}`);
  } finally {
    acceptingAll.value = false;
    if (created) emit('created', created, applied);
  }
};
</script>
