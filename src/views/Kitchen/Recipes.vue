<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Receitas">
      <template #actions>
        <PageAddButton label="Nova receita" :items="addItems" sheet-title="Nova receita" />
      </template>
    </PageBreadcrumb>

    <div class="space-y-5">
      <!-- Busca e filtros -->
      <PageCard bare>
        <div class="space-y-3">
          <div class="flex flex-wrap gap-2">
            <label class="flex h-11 min-w-0 flex-[1_1_280px] items-center gap-2 rounded-xl border border-gray-300 bg-transparent px-3 focus-within:border-brand-500 dark:border-gray-700">
              <VIcon name="md-search" class="h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />
              <span class="sr-only">Buscar receitas</span>
              <input
                v-model="search"
                type="search"
                placeholder="Nome, ingrediente ou tag (ex.: abobrinha, air fryer)"
                class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-gray-800 placeholder:text-gray-400 focus:ring-0 dark:text-white/90"
              />
            </label>
            <label class="flex h-11 items-center gap-2 rounded-xl border border-gray-300 px-3 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
              Ordenar
              <select
                :value="filters.sort ?? (filters.q ? 'relevance' : 'rating')"
                class="h-9 border-0 bg-transparent p-0 pr-7 text-sm text-gray-800 focus:ring-0 dark:bg-gray-900 dark:text-white"
                @change="setSort(($event.target as HTMLSelectElement).value as RecipeSort)"
              >
                <option v-if="filters.q" value="relevance">Mais relevantes</option>
                <option value="rating">Mais bem avaliadas</option>
                <option value="recent">Recentes</option>
                <option value="most_cooked">Mais feitas</option>
                <option value="quickest">Mais rápidas</option>
              </select>
            </label>
          </div>

          <div class="relative -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            <span class="w-20 shrink-0 sm:w-24 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Proteína</span>
            <button
              v-for="(label, key) in PROTEIN_LABELS"
              :key="key"
              type="button"
              :class="chip(filters.protein === key)"
              :aria-pressed="filters.protein === key"
              @click="toggle('protein', key)"
            >{{ label }}</button>
          </div>
          <div class="relative -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            <span class="w-20 shrink-0 sm:w-24 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Tipo</span>
            <button
              v-for="(label, key) in MEAL_TYPE_LABELS"
              :key="key"
              type="button"
              :class="chip(filters.mealType === key)"
              :aria-pressed="filters.mealType === key"
              @click="toggle('mealType', key)"
            >{{ label }}</button>
          </div>
          <div class="relative -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            <span class="w-20 shrink-0 sm:w-24 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Mais</span>
            <button type="button" :class="chip(filters.maxMinutes === 30)" :aria-pressed="filters.maxMinutes === 30" @click="toggle('maxMinutes', 30)">Até 30 min</button>
            <button type="button" :class="chip(filters.minRating === 4)" :aria-pressed="filters.minRating === 4" @click="toggle('minRating', 4)">4 estrelas ou mais</button>
            <button type="button" :class="chip(filters.neverCooked)" :aria-pressed="filters.neverCooked" @click="update({ neverCooked: !filters.neverCooked })">Nunca fiz</button>
            <button
              v-for="ing in filters.ingredients"
              :key="`ing-${ing}`"
              type="button"
              :class="chip(true)"
              :aria-label="`Tirar filtro ${ing}`"
              @click="update({ ingredients: filters.ingredients.filter((i) => i !== ing) })"
            >{{ ing }} <VIcon name="md-close" class="h-3.5 w-3.5" aria-hidden="true" /></button>
            <button
              v-for="tag in filters.tags"
              :key="`tag-${tag}`"
              type="button"
              :class="chip(true)"
              :aria-label="`Tirar filtro ${tag}`"
              @click="update({ tags: filters.tags.filter((t) => t !== tag) })"
            >#{{ tag }} <VIcon name="md-close" class="h-3.5 w-3.5" aria-hidden="true" /></button>
            <form class="flex shrink-0" @submit.prevent="addIngredient">
              <label class="sr-only" for="recipe-ing-filter">Filtrar por ingrediente principal</label>
              <input
                id="recipe-ing-filter"
                v-model="ingredientDraft"
                type="text"
                placeholder="+ ingrediente"
                class="h-9 w-36 rounded-full border border-dashed border-gray-300 bg-transparent px-3 text-sm text-gray-700 placeholder:text-gray-500 focus:border-brand-500 focus:ring-0 dark:border-gray-700 dark:text-gray-200"
              />
            </form>
            <button
              v-if="activeFilterCount(filters) || filters.q"
              type="button"
              class="h-9 shrink-0 rounded-full px-3 text-sm font-medium text-brand-500 hover:bg-brand-500/10"
              @click="clearFilters"
            >Limpar</button>
          </div>
        </div>
      </PageCard>

      <LoadingSpinner v-if="loading" size="md" />

      <template v-else>
        <p v-if="total" class="text-sm text-gray-500 dark:text-gray-400">
          {{ total === 1 ? '1 receita' : `${total} receitas` }}{{ hasAnyFilter ? ' com esses filtros' : '' }}
        </p>

        <!-- Nada salvo ainda -->
        <div
          v-if="!total && !hasAnyFilter"
          class="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-gray-300 p-6 dark:border-gray-700"
        >
          <p class="text-base font-semibold text-gray-800 dark:text-white/90">Nenhuma receita salva ainda</p>
          <p class="max-w-xl text-sm text-gray-500 dark:text-gray-400">
            Peça uma ao Cato, cole uma receita que veio do Gemini ou do ChatGPT, ou diga "salva essa receita no Domus" numa IA conectada.
          </p>
          <div class="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" :on-click="() => goNew('cato')">Pedir ao Cato</Button>
            <Button variant="outline" size="sm" :on-click="() => goNew('colar')">Colar receita</Button>
          </div>
        </div>

        <!-- Filtro sem resultado -->
        <div
          v-else-if="!total"
          class="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-gray-300 p-6 dark:border-gray-700"
        >
          <p class="text-base font-semibold text-gray-800 dark:text-white/90">Nenhuma receita com esses filtros</p>
          <Button variant="outline" size="sm" :on-click="clearFilters">Limpar filtros</Button>
        </div>

        <div v-else class="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
          <RecipeCard v-for="r in items" :key="r.id" :recipe="r" :photo-url="r.photo_path ? photoUrls[r.photo_path] : null" />
        </div>

        <div v-if="items.length < total" class="flex justify-center">
          <Button variant="outline" size="sm" :disabled="loadingMore" :on-click="loadMore">
            {{ loadingMore ? 'Carregando…' : `Mostrar mais (${total - items.length})` }}
          </Button>
        </div>
      </template>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
// Casa › Cozinha: biblioteca de receitas (docs/14-receitas.md, Fase 5).
// Filtros moram na URL (recipeFilters.ts) pra sobreviver a recarregar.
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import PageCard from '@/components/ui/PageCard.vue';
import Button from '@/components/ui/Button.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import RecipeCard from '@/components/kitchen/RecipeCard.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { recipePhotoUrls, searchRecipes, type RecipeSummary } from '@/composables/useRecipes';
import { MEAL_TYPE_LABELS, PROTEIN_LABELS } from '@/utils/recipes';
import {
  activeFilterCount, filtersFromQuery, filtersToQuery, type RecipeFilters, type RecipeSort,
} from '@/utils/recipeFilters';

const PAGE_SIZE = 48;

const route = useRoute();
const router = useRouter();
const toast = useToast();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const filters = computed<RecipeFilters>(() => filtersFromQuery(route.query));
const hasAnyFilter = computed(() => !!filters.value.q || activeFilterCount(filters.value) > 0);

const search = ref(filters.value.q);
const ingredientDraft = ref('');
const loading = ref(true);
const loadingMore = ref(false);
const items = ref<RecipeSummary[]>([]);
const total = ref(0);
const photoUrls = ref<Record<string, string>>({});

const addItems: { label: string; action: () => void }[] = [
  { label: 'Pedir ao Cato', action: () => goNew('cato') },
  { label: 'Colar receita', action: () => goNew('colar') },
  { label: 'Escrever na mão', action: () => goNew('manual') },
];

const chip = (on: boolean) => [
  'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500',
  on
    ? 'border-brand-500/60 bg-brand-500/15 font-semibold text-brand-600 dark:text-brand-400'
    : 'border-gray-300 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300',
];

const update = (patch: Partial<RecipeFilters>) => {
  void router.replace({ query: filtersToQuery({ ...filters.value, ...patch }) });
};

function toggle<K extends 'protein' | 'mealType' | 'maxMinutes' | 'minRating'>(key: K, value: RecipeFilters[K]) {
  update({ [key]: filters.value[key] === value ? null : value } as Partial<RecipeFilters>);
}

const setSort = (sort: RecipeSort) => update({ sort });

const addIngredient = () => {
  const ing = ingredientDraft.value.trim().toLowerCase();
  ingredientDraft.value = '';
  if (ing && !filters.value.ingredients.includes(ing)) update({ ingredients: [...filters.value.ingredients, ing] });
};

const clearFilters = () => {
  search.value = '';
  void router.replace({ query: {} });
};

const goNew = (modo: 'cato' | 'colar' | 'manual') => void router.push({ path: '/kitchen/recipes/new', query: { modo } });

const loadPhotos = async (list: RecipeSummary[]) => {
  const urls = await recipePhotoUrls(list.map((r) => r.photo_path));
  photoUrls.value = { ...photoUrls.value, ...urls };
};

let requestId = 0;
const load = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  const current = ++requestId;
  loading.value = true;
  try {
    const result = await searchRecipes(ws, filters.value, PAGE_SIZE, 0);
    if (current !== requestId) return;
    items.value = result.items;
    total.value = result.total;
    void loadPhotos(result.items);
  } catch (err) {
    if (current === requestId) toast.error(err instanceof Error ? err.message : 'Não foi possível carregar as receitas.');
  } finally {
    if (current === requestId) loading.value = false;
  }
};

const loadMore = async () => {
  const ws = currentWorkspace.value?.id;
  if (!ws) return;
  loadingMore.value = true;
  try {
    const result = await searchRecipes(ws, filters.value, PAGE_SIZE, items.value.length);
    items.value = [...items.value, ...result.items];
    total.value = result.total;
    void loadPhotos(result.items);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível carregar mais receitas.');
  } finally {
    loadingMore.value = false;
  }
};

// Busca com espera de 300 ms; o resto dos filtros aplica na hora.
let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(search, (value) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    if (value.trim() !== filters.value.q) update({ q: value, sort: value.trim() ? filters.value.sort : null });
  }, 300);
});
watch(() => filters.value.q, (q) => { if (q !== search.value.trim()) search.value = q; });

watch([() => currentWorkspace.value?.id, () => JSON.stringify(filters.value)], load, { immediate: true });
</script>
