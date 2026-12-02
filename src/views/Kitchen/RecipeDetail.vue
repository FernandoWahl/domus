<template>
  <AdminLayout>
    <div class="mx-auto max-w-6xl space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <router-link to="/kitchen/recipes" class="inline-flex h-11 items-center gap-1 rounded-lg pr-2 text-sm text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white">
          <VIcon name="md-chevronleft" class="h-5 w-5" aria-hidden="true" /> Casa › Cozinha
        </router-link>
        <div v-if="recipe" class="flex gap-2">
          <router-link
            :to="`/kitchen/recipes/${recipe.id}/edit`"
            class="inline-flex h-11 items-center gap-2 rounded-xl border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
          ><VIcon name="md-edit" class="h-4 w-4" aria-hidden="true" /> Editar</router-link>
          <button
            type="button"
            class="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
            aria-label="Apagar receita"
            @click="confirmDelete = true"
          ><VIcon name="md-delete" class="h-5 w-5" aria-hidden="true" /></button>
        </div>
      </div>

      <LoadingSpinner v-if="loading" size="md" />

      <div v-else-if="!recipe" class="rounded-2xl border border-dashed border-gray-300 p-6 dark:border-gray-700">
        <p class="text-base font-semibold text-gray-800 dark:text-white/90">Receita não encontrada</p>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Pode ter sido apagada ou ser de outro espaço.</p>
      </div>

      <template v-else>
        <!-- Topo: foto + resumo -->
        <div class="flex flex-wrap gap-6 lg:gap-8">
          <div class="relative flex-[1_1_380px] overflow-hidden rounded-2xl bg-gray-100 dark:bg-gray-900" :class="photoUrl ? 'min-h-[260px] lg:min-h-[360px]' : 'min-h-[160px] lg:min-h-[300px]'">
            <img v-if="photoUrl" :src="photoUrl" :alt="`Foto de ${recipe.title}`" class="absolute inset-0 h-full w-full object-cover" />
            <div v-else class="absolute inset-0 flex flex-col items-center justify-center gap-2 pb-14 text-gray-500 lg:pb-0">
              <VIcon name="md-photocamera" class="h-8 w-8" aria-hidden="true" />
              <span class="text-sm">Sem foto ainda</span>
            </div>
            <div class="absolute bottom-3 right-3 flex gap-2">
              <button
                v-if="recipe.photo_path"
                type="button"
                class="h-11 rounded-xl bg-gray-950/85 px-4 text-sm font-medium text-gray-100 hover:bg-gray-950 disabled:opacity-60"
                :disabled="photoBusy"
                @click="removePhoto"
              >Remover foto</button>
              <!-- Celular: câmera direto (no app Android o WebView abre a câmera nativa pelo capture). -->
              <label
                class="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-gray-950/85 text-gray-100 hover:bg-gray-950 sm:hidden"
                :class="photoBusy ? 'pointer-events-none opacity-60' : ''"
                aria-label="Fotografar agora"
              >
                <VIcon name="md-photocamera" class="h-5 w-5" aria-hidden="true" />
                <input type="file" accept="image/*" capture="environment" class="sr-only" :disabled="photoBusy" @change="onPhoto" />
              </label>
              <label
                class="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-gray-950/85 px-4 text-sm font-medium text-gray-100 hover:bg-gray-950"
                :class="photoBusy ? 'pointer-events-none opacity-60' : ''"
              >
                <VIcon name="md-photocamera" class="hidden h-4 w-4 sm:inline" aria-hidden="true" />
                {{ photoBusy ? 'Enviando…' : recipe.photo_path ? 'Trocar foto' : 'Adicionar foto' }}
                <input type="file" accept="image/*" class="sr-only" :disabled="photoBusy" @change="onPhoto" />
              </label>
            </div>
          </div>

          <div class="flex min-w-0 flex-[1_1_420px] flex-col gap-4">
            <div v-if="recipe.tags.length || recipe.meal_type" class="flex flex-wrap gap-2">
              <span v-if="recipe.meal_type" class="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300">{{ MEAL_TYPE_LABELS[recipe.meal_type] }}</span>
              <router-link
                v-for="t in recipe.tags"
                :key="t"
                :to="{ path: '/kitchen/recipes', query: { tags: t } }"
                class="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
              >{{ t }}</router-link>
            </div>
            <h1 class="text-3xl font-semibold leading-tight text-gray-900 dark:text-white/90 lg:text-4xl">{{ recipe.title }}</h1>
            <p v-if="recipe.description" class="text-[15px] text-gray-600 dark:text-gray-300">{{ recipe.description }}</p>

            <div class="flex flex-wrap items-center gap-3">
              <StarRating :model-value="recipe.rating" :disabled="savingRating" size="lg" @update:model-value="setRating" />
              <span class="text-sm text-gray-600 dark:text-gray-300">{{ recipe.rating ? `${recipe.rating} de 5 · sua nota` : 'Sem nota' }}</span>
            </div>

            <dl class="grid grid-cols-2 overflow-hidden rounded-2xl border border-gray-200 sm:grid-cols-4 dark:border-gray-800">
              <div v-for="m in metaCells" :key="m.label" class="flex flex-col gap-1 border-gray-200 px-4 py-3 dark:border-gray-800 [&:not(:last-child)]:border-r">
                <dt class="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{{ m.label }}</dt>
                <dd class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ m.value }}</dd>
              </div>
            </dl>

            <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-[15px]">
              <template v-if="recipe.protein">
                <dt class="text-gray-500 dark:text-gray-400">Proteína</dt>
                <dd class="text-gray-800 dark:text-white/90">{{ PROTEIN_LABELS[recipe.protein] }}</dd>
              </template>
              <template v-if="recipe.main_ingredients.length">
                <dt class="text-gray-500 dark:text-gray-400">Ingredientes principais</dt>
                <dd class="text-gray-800 dark:text-white/90">{{ recipe.main_ingredients.join(', ') }}</dd>
              </template>
              <template v-if="recipe.cuisine">
                <dt class="text-gray-500 dark:text-gray-400">Culinária</dt>
                <dd class="text-gray-800 dark:text-white/90">{{ recipe.cuisine }}</dd>
              </template>
              <template v-if="recipe.equipment.length">
                <dt class="text-gray-500 dark:text-gray-400">Equipamento</dt>
                <dd class="text-gray-800 dark:text-white/90">{{ recipe.equipment.join(', ') }}</dd>
              </template>
              <dt class="text-gray-500 dark:text-gray-400">Origem</dt>
              <dd class="text-gray-800 dark:text-white/90">
                {{ SOURCE_LABELS[recipe.source] ?? recipe.source }} em {{ fmtDate(recipe.created_at) }}
                <a v-if="recipe.source_url" :href="recipe.source_url" target="_blank" rel="noopener noreferrer" class="ml-1 inline-flex items-center gap-1 text-brand-500 hover:underline">
                  <VIcon name="md-link" class="h-4 w-4" aria-hidden="true" />link
                </a>
              </dd>
            </dl>

            <div class="flex flex-wrap gap-2">
              <Button variant="primary" :on-click="() => (cookedModal = true)">Fiz hoje</Button>
              <Button variant="outline" :disabled="!selectedIds.length" :on-click="openShopping">
                {{ selectedIds.length ? `Mandar ${selectedIds.length} pra Compras` : 'Marque ingredientes pra Compras' }}
              </Button>
            </div>
          </div>
        </div>

        <!-- Ingredientes + preparo -->
        <div class="flex flex-wrap items-start gap-6">
          <PageCard bare class="min-w-0 flex-[1_1_360px]">
            <div class="space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <h2 class="text-xl font-semibold text-gray-800 dark:text-white/90">Ingredientes</h2>
                <div v-if="recipe.servings" class="flex items-center gap-1" role="group" aria-label="Porções">
                  <button type="button" :class="stepperBtn" aria-label="Menos porções" :disabled="servings <= 1" @click="servings--">
                    <VIcon name="md-remove" class="h-5 w-5" aria-hidden="true" />
                  </button>
                  <span class="min-w-[92px] text-center text-sm text-gray-700 dark:text-gray-200" aria-live="polite">{{ servings }} {{ servings === 1 ? 'porção' : 'porções' }}</span>
                  <button type="button" :class="stepperBtn" aria-label="Mais porções" :disabled="servings >= 100" @click="servings++">
                    <VIcon name="md-add" class="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div class="flex items-center justify-between gap-2 text-sm text-gray-500 dark:text-gray-400">
                <span>Marque o que vai pra lista de compras.</span>
                <button v-if="recipe.ingredients.length" type="button" class="h-9 rounded-lg px-2 font-medium text-brand-500 hover:bg-brand-500/10" @click="toggleAll">
                  {{ selectedIds.length === recipe.ingredients.length ? 'Desmarcar todos' : 'Marcar todos' }}
                </button>
              </div>
              <p v-if="!recipe.ingredients.length" class="text-sm text-gray-500 dark:text-gray-400">Sem ingredientes cadastrados.</p>
              <ul class="divide-y divide-gray-100 dark:divide-gray-800">
                <li v-for="i in recipe.ingredients" :key="i.id">
                  <label class="flex min-h-[44px] cursor-pointer items-center gap-3 py-2">
                    <input v-model="selectedIds" type="checkbox" :value="i.id" class="h-5 w-5 shrink-0 rounded border-gray-400 text-brand-500 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-900" />
                    <span class="w-28 shrink-0 text-[15px] font-semibold text-gray-800 dark:text-white/90" :class="{ 'font-normal text-gray-400 dark:text-gray-500': !qtyLabel(i) || i.unit === TO_TASTE_UNIT }">{{ qtyLabel(i) || '—' }}</span>
                    <span class="min-w-0 flex-1 text-[15px] text-gray-800 dark:text-white/90">
                      {{ i.name }}<span v-if="i.note" class="text-gray-500 dark:text-gray-400"> ({{ i.note }})</span>
                    </span>
                  </label>
                </li>
              </ul>
            </div>
          </PageCard>

          <PageCard bare class="min-w-0 flex-[1.4_1_440px]">
            <div class="space-y-4">
              <h2 class="text-xl font-semibold text-gray-800 dark:text-white/90">Modo de preparo</h2>
              <p v-if="!recipe.steps.length" class="text-sm text-gray-500 dark:text-gray-400">Sem passos cadastrados.</p>
              <ol class="space-y-4">
                <li v-for="(s, idx) in recipe.steps" :key="s.id" class="flex gap-3">
                  <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-100 text-sm font-semibold text-brand-600 dark:bg-gray-800 dark:text-brand-400">{{ idx + 1 }}</span>
                  <span class="pt-1 text-[15px] leading-relaxed text-gray-700 dark:text-gray-200">
                    {{ s.instruction }}<span v-if="s.minutes" class="text-gray-500 dark:text-gray-400"> · {{ s.minutes }} min</span>
                  </span>
                </li>
              </ol>
            </div>
          </PageCard>
        </div>

        <!-- Anotações + histórico -->
        <div class="flex flex-wrap items-start gap-6">
          <PageCard bare class="min-w-0 flex-[1.4_1_440px]">
            <div class="space-y-3">
              <label for="recipe-notes" class="block text-lg font-semibold text-gray-800 dark:text-white/90">Minhas anotações</label>
              <textarea
                id="recipe-notes"
                v-model="notes"
                rows="3"
                maxlength="4000"
                placeholder="Ex.: metade do sal, forno mais baixo, dobrar o molho…"
                class="w-full rounded-xl border border-gray-300 bg-transparent px-3 py-2.5 text-[15px] text-gray-800 placeholder:text-gray-400 focus:border-brand-500 focus:ring-0 dark:border-gray-700 dark:text-white/90"
              ></textarea>
              <div v-if="notesDirty" class="flex gap-2">
                <Button size="sm" :disabled="savingNotes" :on-click="saveNotes">{{ savingNotes ? 'Salvando…' : 'Salvar anotações' }}</Button>
                <Button size="sm" variant="outline" :on-click="() => (notes = recipe?.notes ?? '')">Desfazer</Button>
              </div>
            </div>
          </PageCard>
          <PageCard bare class="min-w-0 flex-[1_1_320px]">
            <div class="space-y-3">
              <h2 class="text-lg font-semibold text-gray-800 dark:text-white/90">Histórico</h2>
              <p v-if="!recipe.cook_log.length" class="text-sm text-gray-500 dark:text-gray-400">Ainda não registrada. Use "Fiz hoje" depois de cozinhar.</p>
              <ul class="space-y-2 text-sm">
                <li v-for="(l, idx) in recipe.cook_log" :key="idx" class="flex justify-between gap-3">
                  <span class="text-gray-800 dark:text-white/90">{{ fmtDate(l.cooked_at) }}</span>
                  <span class="text-gray-500 dark:text-gray-400">{{ l.rating ? `nota ${l.rating}` : 'fez' }}</span>
                </li>
              </ul>
            </div>
          </PageCard>
        </div>
      </template>
    </div>

    <!-- Fiz hoje -->
    <BaseModal :show="cookedModal" size="sm" title="Fiz hoje" @close="cookedModal = false">
      <div class="space-y-3">
        <p class="text-sm text-gray-600 dark:text-gray-300">Quer dar (ou trocar) a nota de "{{ recipe?.title }}"? É opcional.</p>
        <StarRating v-model="cookedRating" size="lg" />
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <Button variant="outline" size="sm" :on-click="() => (cookedModal = false)">Cancelar</Button>
          <Button size="sm" :disabled="savingCooked" :on-click="confirmCooked">{{ savingCooked ? 'Registrando…' : 'Registrar' }}</Button>
        </div>
      </template>
    </BaseModal>

    <!-- Ingredientes pra Compras -->
    <BaseModal :show="shoppingModal" size="sm" title="Mandar pra Compras" @close="shoppingModal = false">
      <div class="space-y-3">
        <p class="text-sm text-gray-600 dark:text-gray-300">
          {{ selectedIds.length }} {{ selectedIds.length === 1 ? 'ingrediente' : 'ingredientes' }}{{ servings !== recipe?.servings ? `, pra ${servings} porções` : '' }}. Item igual que já está na lista é somado.
        </p>
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-200" for="recipe-shopping-list">Lista</label>
        <select
          id="recipe-shopping-list"
          v-model="targetList"
          class="h-11 w-full rounded-xl border border-gray-300 bg-transparent px-3 text-[15px] text-gray-800 focus:border-brand-500 focus:ring-0 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        >
          <option v-for="l in lists" :key="l.id" :value="l.id">{{ l.name }}</option>
          <option value="__new__">Nova lista "Compras"</option>
        </select>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <Button variant="outline" size="sm" :on-click="() => (shoppingModal = false)">Cancelar</Button>
          <Button size="sm" :disabled="savingShopping" :on-click="confirmShopping">{{ savingShopping ? 'Mandando…' : 'Mandar' }}</Button>
        </div>
      </template>
    </BaseModal>

    <ConfirmModal
      :show="confirmDelete"
      title="Apagar receita"
      :message="`Apagar &quot;${recipe?.title ?? ''}&quot; com ingredientes, preparo, foto e histórico? Não dá pra desfazer.`"
      :loading="deleting"
      @confirm="doDelete"
      @cancel="confirmDelete = false"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Casa › Cozinha › Receita (docs/14-receitas.md, Fase 5). v1 sem Estoque:
// nada de "tem em casa"; o usuário marca o que vai pra lista.
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageCard from '@/components/ui/PageCard.vue';
import Button from '@/components/ui/Button.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import StarRating from '@/components/kitchen/StarRating.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import {
  addRecipeToShopping, deleteRecipe, getRecipe, logCooked, recipePhotoUrls, removeRecipePhoto, saveRecipe,
  uploadRecipePhoto, validateRecipePhoto, type RecipeDetail, type RecipeIngredientRow,
} from '@/composables/useRecipes';
import { createList, listShoppingLists, type ShoppingListWithCounts } from '@/composables/useShopping';
import { DIFFICULTY_LABELS, formatQuantity, MEAL_TYPE_LABELS, PROTEIN_LABELS, TO_TASTE_UNIT } from '@/utils/recipes';
import { scaleQty } from '@/utils/recipeFilters';

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Escrita na mão', cato: 'Do Cato', mcp: 'De uma IA conectada', paste: 'Texto colado', link: 'De um link',
};

const route = useRoute();
const router = useRouter();
const toast = useToast();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const loading = ref(true);
const recipe = ref<RecipeDetail | null>(null);
const photoUrl = ref<string | null>(null);
const photoBusy = ref(false);
const servings = ref(1);
const selectedIds = ref<string[]>([]);
const notes = ref('');
const savingNotes = ref(false);
const savingRating = ref(false);
const cookedModal = ref(false);
const cookedRating = ref<number | null>(null);
const savingCooked = ref(false);
const shoppingModal = ref(false);
const lists = ref<ShoppingListWithCounts[]>([]);
const targetList = ref<string>('__new__');
const savingShopping = ref(false);
const confirmDelete = ref(false);
const deleting = ref(false);

const stepperBtn = 'flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' });
const fmtMinutes = (m: number | null) => (!m ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);

const qtyLabel = (i: RecipeIngredientRow) => {
  const base = recipe.value?.servings ?? null;
  return formatQuantity({ qty: scaleQty(i.qty, base, servings.value), qty_max: scaleQty(i.qty_max, base, servings.value), unit: i.unit });
};

const metaCells = computed(() => {
  const r = recipe.value;
  if (!r) return [];
  return [
    { label: 'Tempo', value: fmtMinutes(r.total_minutes) },
    { label: 'Porções', value: r.servings ? String(r.servings) : '—' },
    { label: 'Dificuldade', value: r.difficulty ? DIFFICULTY_LABELS[r.difficulty] : '—' },
    { label: 'Feita', value: r.cooked_count ? `${r.cooked_count} ${r.cooked_count === 1 ? 'vez' : 'vezes'}` : 'nunca' },
  ];
});

const notesDirty = computed(() => (notes.value.trim() || '') !== (recipe.value?.notes ?? ''));

const loadPhoto = async () => {
  const path = recipe.value?.photo_path;
  photoUrl.value = path ? (await recipePhotoUrls([path]))[path] ?? null : null;
};

const load = async () => {
  const id = route.params.id as string;
  if (!id || !currentWorkspace.value) return;
  loading.value = true;
  try {
    const r = await getRecipe(id);
    if (r.workspace_id !== currentWorkspace.value.id) throw new Error('Receita de outro espaço.');
    recipe.value = r;
    servings.value = r.servings ?? 1;
    notes.value = r.notes ?? '';
    selectedIds.value = [];
    void loadPhoto();
  } catch (err) {
    recipe.value = null;
    console.error('[receitas] erro ao abrir:', err);
  } finally {
    loading.value = false;
  }
};

const refresh = async () => {
  if (!recipe.value) return;
  const r = await getRecipe(recipe.value.id);
  recipe.value = r;
};

const setRating = async (value: number | null) => {
  const r = recipe.value;
  if (!r || !currentWorkspace.value) return;
  const previous = r.rating;
  r.rating = value;
  savingRating.value = true;
  try {
    await saveRecipe(currentWorkspace.value.id, { id: r.id, rating: value });
  } catch (err) {
    r.rating = previous;
    toast.error(err instanceof Error ? err.message : 'Não foi possível salvar a nota.');
  } finally {
    savingRating.value = false;
  }
};

const saveNotes = async () => {
  const r = recipe.value;
  if (!r || !currentWorkspace.value) return;
  savingNotes.value = true;
  try {
    await saveRecipe(currentWorkspace.value.id, { id: r.id, notes: notes.value.trim() || null });
    r.notes = notes.value.trim() || null;
    notes.value = r.notes ?? '';
    toast.success('Anotações salvas.');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível salvar as anotações.');
  } finally {
    savingNotes.value = false;
  }
};

const onPhoto = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  const r = recipe.value;
  if (!file || !r || !currentWorkspace.value) return;
  const invalid = validateRecipePhoto(file);
  if (invalid) return toast.error(invalid);
  photoBusy.value = true;
  try {
    r.photo_path = await uploadRecipePhoto(currentWorkspace.value.id, r.id, file, r.photo_path);
    await loadPhoto();
    toast.success('Foto salva.');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível enviar a foto.');
  } finally {
    photoBusy.value = false;
  }
};

const removePhoto = async () => {
  const r = recipe.value;
  if (!r?.photo_path || !currentWorkspace.value) return;
  photoBusy.value = true;
  try {
    await removeRecipePhoto(currentWorkspace.value.id, r.id, r.photo_path);
    r.photo_path = null;
    photoUrl.value = null;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível tirar a foto.');
  } finally {
    photoBusy.value = false;
  }
};

watch(cookedModal, (open) => { if (open) cookedRating.value = recipe.value?.rating ?? null; });

const confirmCooked = async () => {
  const r = recipe.value;
  if (!r) return;
  savingCooked.value = true;
  try {
    // Nota igual à atual não precisa ir de novo; null mantém a nota.
    const rating = cookedRating.value !== r.rating ? cookedRating.value : null;
    const res = await logCooked(r.id, rating);
    cookedModal.value = false;
    toast.success(`Anotado: feita ${res.cooked_count}x.`);
    await refresh();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível registrar.');
  } finally {
    savingCooked.value = false;
  }
};

const toggleAll = () => {
  const all = recipe.value?.ingredients.map((i) => i.id) ?? [];
  selectedIds.value = selectedIds.value.length === all.length ? [] : all;
};

const openShopping = async () => {
  if (!currentWorkspace.value) return;
  try {
    lists.value = await listShoppingLists(currentWorkspace.value.id, 'active');
  } catch {
    lists.value = [];
  }
  targetList.value = lists.value[0]?.id ?? '__new__';
  shoppingModal.value = true;
};

const confirmShopping = async () => {
  const r = recipe.value;
  const ws = currentWorkspace.value?.id;
  if (!r || !ws || !selectedIds.value.length) return;
  savingShopping.value = true;
  try {
    const listId = targetList.value === '__new__' ? await createList({ workspaceId: ws, name: 'Compras' }) : targetList.value;
    const scaled = r.servings && servings.value !== r.servings ? servings.value : null;
    const res = await addRecipeToShopping(r.id, listId, selectedIds.value, scaled);
    shoppingModal.value = false;
    selectedIds.value = [];
    toast.success(`${res.count} ${res.count === 1 ? 'ingrediente foi' : 'ingredientes foram'} pra lista.`);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível mandar pra lista.');
  } finally {
    savingShopping.value = false;
  }
};

const doDelete = async () => {
  const r = recipe.value;
  if (!r || !currentWorkspace.value) return;
  deleting.value = true;
  try {
    await deleteRecipe(currentWorkspace.value.id, r.id, r.photo_path);
    toast.success('Receita apagada.');
    void router.replace('/kitchen/recipes');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Não foi possível apagar.');
  } finally {
    deleting.value = false;
    confirmDelete.value = false;
  }
};

watch([() => route.params.id, () => currentWorkspace.value?.id], load, { immediate: true });
</script>
