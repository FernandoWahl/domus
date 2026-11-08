// Filtros da biblioteca de receitas (Casa › Cozinha) ↔ query string da URL,
// pra filtro sobreviver a recarregar/compartilhar link. Puro — testado em
// tests/unit/recipeFilters.test.ts.

export type RecipeSort = 'rating' | 'recent' | 'most_cooked' | 'quickest' | 'relevance';

export interface RecipeFilters {
  q: string;
  protein: string | null;
  mealType: string | null;
  maxMinutes: number | null;
  minRating: number | null;
  neverCooked: boolean;
  ingredients: string[];
  tags: string[];
  sort: RecipeSort | null;
}

export const EMPTY_FILTERS: RecipeFilters = {
  q: '', protein: null, mealType: null, maxMinutes: null, minRating: null, neverCooked: false, ingredients: [], tags: [], sort: null,
};

const SORTS: RecipeSort[] = ['rating', 'recent', 'most_cooked', 'quickest', 'relevance'];

type QueryValue = string | null | (string | null)[] | undefined;

const first = (v: QueryValue): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? '')).toString();
const list = (v: QueryValue): string[] =>
  first(v).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10);
const posInt = (v: QueryValue, max: number): number | null => {
  const n = Number(first(v));
  return Number.isInteger(n) && n > 0 && n <= max ? n : null;
};

export function filtersFromQuery(query: Record<string, QueryValue>): RecipeFilters {
  const sort = first(query.sort) as RecipeSort;
  return {
    q: first(query.q).slice(0, 100),
    protein: first(query.proteina) || null,
    mealType: first(query.tipo) || null,
    maxMinutes: posInt(query.ate, 2880),
    minRating: posInt(query.nota, 5),
    neverCooked: first(query.nunca) === '1',
    ingredients: list(query.ing),
    tags: list(query.tags),
    sort: SORTS.includes(sort) ? sort : null,
  };
}

export function filtersToQuery(f: RecipeFilters): Record<string, string> {
  const q: Record<string, string> = {};
  if (f.q.trim()) q.q = f.q.trim();
  if (f.protein) q.proteina = f.protein;
  if (f.mealType) q.tipo = f.mealType;
  if (f.maxMinutes) q.ate = String(f.maxMinutes);
  if (f.minRating) q.nota = String(f.minRating);
  if (f.neverCooked) q.nunca = '1';
  if (f.ingredients.length) q.ing = f.ingredients.join(',');
  if (f.tags.length) q.tags = f.tags.join(',');
  if (f.sort) q.sort = f.sort;
  return q;
}

export const activeFilterCount = (f: RecipeFilters): number =>
  [f.protein, f.mealType, f.maxMinutes, f.minRating, f.neverCooked || null].filter(Boolean).length + f.ingredients.length + f.tags.length;

// Args do RPC search_recipes.
export function filtersToRpc(workspaceId: string, f: RecipeFilters, limit = 48, offset = 0) {
  return {
    p_workspace_id: workspaceId,
    p_query: f.q.trim() || null,
    p_protein: f.protein,
    p_main_ingredients: f.ingredients.length ? f.ingredients : null,
    p_meal_type: f.mealType,
    p_max_minutes: f.maxMinutes,
    p_min_rating: f.minRating,
    p_tags: f.tags.length ? f.tags : null,
    p_never_cooked: f.neverCooked ? true : null,
    p_sort: f.sort,
    p_limit: limit,
    p_offset: offset,
  };
}

// Escala a quantidade pras porções escolhidas na tela (mesma conta do RPC
// get_recipe), arredondando em 2 casas.
export function scaleQty(qty: number | null, baseServings: number | null, servings: number | null): number | null {
  if (qty == null) return null;
  if (!baseServings || !servings || baseServings === servings) return qty;
  return Math.round(((qty * servings) / baseServings) * 100) / 100;
}
