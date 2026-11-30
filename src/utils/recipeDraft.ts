// Formulário de receita (Casa › Cozinha › Nova/Editar) ↔ receita. Ingredientes
// e passos ficam em texto, um por linha ("600 g de peito de frango (em
// cubos)"), e a leitura volta por normalizeRecipeInput — mesma regra do
// Cato/MCP. Puro — testado em tests/unit/recipeDraft.test.ts.
import { formatIngredient, type RecipeInput } from './recipes.ts';

export interface RecipeDraft {
  title: string;
  description: string;
  servings: string;
  total_minutes: string;
  difficulty: string;
  protein: string;
  meal_type: string;
  cuisine: string;
  main_ingredients: string;
  tags: string;
  equipment: string;
  rating: number | null;
  notes: string;
  source_url: string;
  ingredientsText: string;
  stepsText: string;
}

export const emptyDraft = (): RecipeDraft => ({
  title: '', description: '', servings: '', total_minutes: '', difficulty: '', protein: '', meal_type: '', cuisine: '',
  main_ingredients: '', tags: '', equipment: '', rating: null, notes: '', source_url: '', ingredientsText: '', stepsText: '',
});

interface IngredientLike { qty?: number | null; qty_max?: number | null; unit?: string | null; name: string; note?: string | null }
interface StepLike { instruction?: string; text?: string }

type RecipeLike = Partial<Omit<RecipeInput, 'ingredients' | 'steps'>> & {
  ingredients?: (IngredientLike | string)[];
  steps?: (StepLike | string)[];
};

const ingredientLine = (i: IngredientLike | string) =>
  typeof i === 'string' ? i : `${formatIngredient({ qty: i.qty ?? null, qty_max: i.qty_max ?? null, unit: i.unit ?? null, name: i.name })}${i.note ? ` (${i.note})` : ''}`;

const stepLine = (s: StepLike | string) => (typeof s === 'string' ? s : s.instruction ?? s.text ?? '');

export function draftFromRecipe(r: RecipeLike): RecipeDraft {
  return {
    title: r.title ?? '',
    description: r.description ?? '',
    servings: r.servings ? String(r.servings) : '',
    total_minutes: r.total_minutes ? String(r.total_minutes) : '',
    difficulty: r.difficulty ?? '',
    protein: r.protein ?? '',
    meal_type: r.meal_type ?? '',
    cuisine: r.cuisine ?? '',
    main_ingredients: (r.main_ingredients ?? []).join(', '),
    tags: (r.tags ?? []).join(', '),
    equipment: (r.equipment ?? []).join(', '),
    rating: r.rating ?? null,
    notes: r.notes ?? '',
    source_url: r.source_url ?? '',
    ingredientsText: (r.ingredients ?? []).map(ingredientLine).filter(Boolean).join('\n'),
    stepsText: (r.steps ?? []).map(stepLine).filter(Boolean).join('\n'),
  };
}

const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);
const commaList = (text: string) => text.split(',').map((s) => s.trim()).filter(Boolean);
const orNull = (s: string) => (s.trim() ? s.trim() : null);

// Entrada pro normalizeRecipeInput.
export function draftToRaw(d: RecipeDraft): Record<string, unknown> {
  return {
    title: d.title,
    description: orNull(d.description),
    servings: orNull(d.servings),
    total_minutes: orNull(d.total_minutes),
    difficulty: orNull(d.difficulty),
    protein: orNull(d.protein),
    meal_type: orNull(d.meal_type),
    cuisine: orNull(d.cuisine),
    main_ingredients: commaList(d.main_ingredients),
    tags: commaList(d.tags),
    equipment: commaList(d.equipment),
    rating: d.rating,
    notes: orNull(d.notes),
    source_url: orNull(d.source_url),
    ingredients: lines(d.ingredientsText),
    steps: lines(d.stepsText),
  };
}

// Catalogação da IA só entra no que está vazio no formulário.
export function mergeCatalog(d: RecipeDraft, r: Pick<RecipeInput, 'protein' | 'meal_type' | 'difficulty' | 'cuisine' | 'main_ingredients' | 'tags'>): RecipeDraft {
  return {
    ...d,
    protein: d.protein || r.protein || '',
    meal_type: d.meal_type || r.meal_type || '',
    difficulty: d.difficulty || r.difficulty || '',
    cuisine: d.cuisine || r.cuisine || '',
    main_ingredients: d.main_ingredients.trim() ? d.main_ingredients : r.main_ingredients.join(', '),
    tags: d.tags.trim() ? d.tags : r.tags.join(', '),
  };
}

export const countLines = (text: string) => lines(text).length;
