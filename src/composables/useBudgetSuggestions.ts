import { supabase } from '@/lib/supabase';

// Sugestão de orçamento (edge function suggest-budgets → RPC suggest_budgets).
export interface BudgetSuggestion {
  category_id: string;
  category_name: string;
  icon_slug: string | null;
  color: string | null;
  months_with_spend: number;
  median_amount: number;
  last_month_amount: number;
  trend: 'up' | 'down' | 'flat';
  suggested_limit: number;
  existing_budget_id: string | null;
  existing_limit: number | null;
  credit_card_ids: string[];
  reason: string;
}

export interface BudgetSuggestionsResult {
  months: number;
  aiConfigured: boolean;
  suggestions: BudgetSuggestion[];
}

export async function fetchBudgetSuggestions(workspaceId: string): Promise<BudgetSuggestionsResult> {
  const { data, error } = await supabase.functions.invoke('suggest-budgets', { body: { workspaceId } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return {
    months: Number(data?.months) || 6,
    aiConfigured: !!data?.aiConfigured,
    suggestions: (data?.suggestions ?? []).map((s: BudgetSuggestion) => ({
      ...s,
      median_amount: Number(s.median_amount) || 0,
      last_month_amount: Number(s.last_month_amount) || 0,
      suggested_limit: Number(s.suggested_limit) || 0,
      existing_limit: s.existing_limit == null ? null : Number(s.existing_limit),
      credit_card_ids: s.credit_card_ids ?? [],
    })),
  };
}

// Cria o orçamento mensal (ou atualiza o limite do que já existe). Cartões
// usados na categoria entram em budget_credit_cards — sem isso o gasto no
// cartão não conta no orçamento (budget_current_spent). No update os vínculos
// de cartão existentes ficam como o usuário deixou.
export async function saveBudgetSuggestion(workspaceId: string, s: BudgetSuggestion, amount: number): Promise<void> {
  if (!(amount > 0)) throw new Error(`Valor inválido para ${s.category_name}.`);

  if (s.existing_budget_id) {
    const { error } = await supabase.from('budgets').update({ amount_limit: amount }).eq('id', s.existing_budget_id);
    if (error) throw error;
    return;
  }

  const { data: inserted, error } = await supabase
    .from('budgets')
    .insert({ workspace_id: workspaceId, category_id: s.category_id, period: 'monthly', amount_limit: amount })
    .select('id')
    .single();
  if (error) throw error;

  if (s.credit_card_ids.length > 0) {
    const rows = s.credit_card_ids.map((ccId) => ({ budget_id: inserted.id, credit_card_id: ccId }));
    const { error: ccErr } = await supabase.from('budget_credit_cards').insert(rows);
    if (ccErr) throw ccErr;
  }
}
