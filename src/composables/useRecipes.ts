import { supabase } from '@/lib/supabase';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { resizeImage } from '@/utils/imageResize';
import { filtersToRpc, type RecipeFilters } from '@/utils/recipeFilters';
import type { NormalizeResult, RecipeInput } from '@/utils/recipes';

// Receitas (Casa › Cozinha) — tabelas recipes/recipe_* e RPCs da migration
// 20261108224456_recipes; IA pela function recipe-ai. v1 sem Estoque.
// Plano: docs/14-receitas.md (Fase 5).

export const RECIPE_PHOTO_BUCKET = 'recipe-photos';
export const RECIPE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
export const RECIPE_PHOTO_MAX_BYTES = 15 * 1024 * 1024;

export interface RecipeSummary {
  id: string;
  title: string;
  protein: string | null;
  meal_type: string | null;
  cuisine: string | null;
  difficulty: string | null;
  total_minutes: number | null;
  servings: number | null;
  rating: number | null;
  cooked_count: number;
  last_cooked_at: string | null;
  tags: string[];
  main_ingredients: string[];
  photo_path: string | null;
  source: string;
  created_at: string;
}

export interface RecipeIngredientRow {
  id: string;
  position: number;
  qty: number | null;
  unit: string | null;
  name: string;
  note: string | null;
}

export interface RecipeStepRow {
  id: string;
  position: number;
  instruction: string;
  minutes: number | null;
}

export interface RecipeDetail extends RecipeSummary {
  workspace_id: string;
  description: string | null;
  base_servings: number | null;
  scaled: boolean;
  equipment: string[];
  notes: string | null;
  source_url: string | null;
  updated_at: string;
  ingredients: RecipeIngredientRow[];
  steps: RecipeStepRow[];
  cook_log: { cooked_at: string; rating: number | null; user_id: string | null }[];
}

export interface SearchResult {
  total: number;
  items: RecipeSummary[];
}

const fail = (error: { message: string } | null, fallback: string) => {
  if (error) throw new Error(error.message || fallback);
};

export async function searchRecipes(workspaceId: string, filters: RecipeFilters, limit = 48, offset = 0): Promise<SearchResult> {
  const { data, error } = await supabase.rpc('search_recipes', filtersToRpc(workspaceId, filters, limit, offset));
  fail(error, 'Não foi possível buscar as receitas.');
  return { total: data?.total ?? 0, items: (data?.items ?? []) as RecipeSummary[] };
}

export async function getRecipe(id: string, servings: number | null = null): Promise<RecipeDetail> {
  const { data, error } = await supabase.rpc('get_recipe', { p_recipe_id: id, p_servings: servings });
  fail(error, 'Receita não encontrada.');
  return data as RecipeDetail;
}

// Cria (sem id) ou edita (com id; só as chaves enviadas mudam).
export async function saveRecipe(
  workspaceId: string,
  recipe: Partial<RecipeInput> & { id?: string; source?: string; photo_path?: string | null },
): Promise<{ id: string; created: boolean; recipe: RecipeDetail }> {
  const { data, error } = await supabase.rpc('upsert_recipe_complete', { p_workspace_id: workspaceId, p_recipe: recipe });
  fail(error, 'Não foi possível salvar a receita.');
  return data;
}

export async function deleteRecipe(workspaceId: string, id: string, photoPath: string | null): Promise<void> {
  const { error } = await supabase.from('recipes').delete().eq('id', id).eq('workspace_id', workspaceId);
  fail(error, 'Não foi possível apagar a receita.');
  if (photoPath) {
    const { error: rmError } = await supabase.storage.from(RECIPE_PHOTO_BUCKET).remove([photoPath]);
    if (rmError) console.error('[receitas] foto não removida:', rmError.message);
  }
}

export async function logCooked(id: string, rating: number | null): Promise<{ cooked_count: number; rating: number | null; last_cooked_at: string }> {
  const { data, error } = await supabase.rpc('log_recipe_cooked', { p_recipe_id: id, p_rating: rating });
  fail(error, 'Não foi possível registrar.');
  return data;
}

export async function addRecipeToShopping(
  recipeId: string,
  listId: string,
  ingredientIds: string[] | null,
  servings: number | null,
): Promise<{ count: number }> {
  const { data, error } = await supabase.rpc('add_recipe_to_shopping', {
    p_recipe_id: recipeId,
    p_list_id: listId,
    p_ingredient_ids: ingredientIds,
    p_servings: servings,
    p_source: 'manual',
  });
  fail(error, 'Não foi possível mandar pra lista.');
  return data;
}

// ---------------------------------------------------------------------------
// Foto
// ---------------------------------------------------------------------------
export function validateRecipePhoto(file: File): string | null {
  if (file.type && !RECIPE_PHOTO_TYPES.includes(file.type)) return 'Formato inválido — use JPG, PNG, WEBP ou HEIC.';
  if (file.size > RECIPE_PHOTO_MAX_BYTES) return 'Imagem muito grande — máximo 15 MB.';
  return null;
}

// Sobe a foto nova, grava photo_path e só então apaga a antiga.
export async function uploadRecipePhoto(workspaceId: string, recipeId: string, file: File, previousPath: string | null): Promise<string> {
  const processed = await resizeImage(file).catch(() => file);
  const path = `${workspaceId}/${recipeId}/${Date.now()}.jpg`;
  const { error: upError } = await supabase.storage.from(RECIPE_PHOTO_BUCKET).upload(path, processed, { upsert: true, contentType: 'image/jpeg' });
  fail(upError, 'Não foi possível enviar a foto.');
  try {
    await saveRecipe(workspaceId, { id: recipeId, photo_path: path });
  } catch (err) {
    await supabase.storage.from(RECIPE_PHOTO_BUCKET).remove([path]);
    throw err;
  }
  if (previousPath && previousPath !== path) {
    const { error: rmError } = await supabase.storage.from(RECIPE_PHOTO_BUCKET).remove([previousPath]);
    if (rmError) console.error('[receitas] foto antiga não removida:', rmError.message);
  }
  return path;
}

export async function removeRecipePhoto(workspaceId: string, recipeId: string, path: string): Promise<void> {
  await saveRecipe(workspaceId, { id: recipeId, photo_path: null });
  const { error } = await supabase.storage.from(RECIPE_PHOTO_BUCKET).remove([path]);
  if (error) console.error('[receitas] foto não removida:', error.message);
}

// URLs assinadas (bucket privado), com cache por caminho durante a sessão.
const urlCache = new Map<string, { url: string; expires: number }>();
const URL_TTL_SECONDS = 3600;

export async function recipePhotoUrls(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const now = Date.now();
  const wanted = [...new Set(paths.filter((p): p is string => !!p))];
  const missing = wanted.filter((p) => (urlCache.get(p)?.expires ?? 0) < now + 60_000);
  if (missing.length) {
    const { data, error } = await supabase.storage.from(RECIPE_PHOTO_BUCKET).createSignedUrls(missing, URL_TTL_SECONDS);
    if (error) console.error('[receitas] URLs das fotos:', error.message);
    for (const row of data ?? []) {
      if (row.path && row.signedUrl) urlCache.set(row.path, { url: row.signedUrl, expires: now + URL_TTL_SECONDS * 1000 });
    }
  }
  return Object.fromEntries(wanted.flatMap((p) => (urlCache.has(p) ? [[p, urlCache.get(p)!.url]] : [])));
}

// ---------------------------------------------------------------------------
// IA (function recipe-ai) — só rascunho, nunca grava
// ---------------------------------------------------------------------------
export interface ParseTextResult extends NormalizeResult {
  aiConfigured: boolean;
  aiUsed: boolean;
  /** Texto veio no modelo do Domus (lido sem IA). */
  template?: boolean;
}

export const parseRecipeTextAi = (workspaceId: string, text: string) =>
  callEdgeFunction<ParseTextResult>('recipe-ai', { workspaceId, action: 'parse_text', text });

export const catalogRecipeAi = (workspaceId: string, recipe: RecipeInput) =>
  callEdgeFunction<{ aiConfigured: boolean; recipe: RecipeInput }>('recipe-ai', { workspaceId, action: 'catalog', recipe });

export interface IdeaConstraints {
  max_minutes?: number | null;
  servings?: number | null;
  equipment?: string[];
  diet?: string[];
}

export const generateRecipeIdeasAi = (workspaceId: string, request: string, constraints: IdeaConstraints) =>
  callEdgeFunction<{ aiConfigured: boolean; ideas: RecipeInput[] }>('recipe-ai', { workspaceId, action: 'generate', request, constraints });
