import { supabase } from '@/lib/supabase';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import type { RuleCoverage, RuleHealth, RuleMatchType, RuleTxType } from '@/utils/categorizationRules';

// Acesso a dados das Regras de categorização (tabela categorization_rules +
// funções da migration 20260927010000) e à IA da tela
// (edge function categorization-rules-ai). Lança o erro — a tela decide
// como mostrar.

export interface CategorizationRule {
  id: string;
  workspace_id: string;
  position: number;
  is_active: boolean;
  match_type: RuleMatchType;
  terms: string[];
  tx_type: RuleTxType | null;
  min_amount: number | null;
  max_amount: number | null;
  account_id: string | null;
  credit_card_id: string | null;
  category_id: string | null;
  tag_ids: string[];
  only_if_empty: boolean;
  origin: string;
  hits: number;
  last_applied_at: string | null;
}

// Campos editáveis (o que a tela e a IA produzem).
export interface RuleInput {
  match_type: RuleMatchType;
  terms: string[];
  tx_type: RuleTxType | null;
  min_amount: number | null;
  max_amount: number | null;
  account_id: string | null;
  credit_card_id: string | null;
  category_id: string | null;
  tag_ids: string[];
  only_if_empty: boolean;
}

// Rascunho da IA (categorization-rules-ai): RuleInput + contexto.
export interface RuleDraft extends Omit<RuleInput, 'only_if_empty'> {
  origin: 'suggested' | 'ai' | 'correction';
  reason?: string;
  samples?: string[];
  count?: number;
}

export interface RulePreview {
  total: number;
  uncategorized: number;
  same_category: number;
  conflicts: { category_id: string; name: string; color: string | null; count: number; samples: string[] }[];
  shadowed_by: { rule_id: string; terms: string[]; match_type: RuleMatchType; position: number; count: number }[];
  samples: { id: string; merchant_name: string | null; amount: number; type: string; date: string; category_id: string | null; conflict: boolean }[];
}

export interface RuleCandidate {
  key: string;
  type: RuleTxType;
  count: number;
  uncategorized: number;
  category_id: string | null;
  consistency: number | null;
  samples: string[];
}

export interface RuleMatch {
  rule_id: string;
  category_id: string | null;
  tag_ids: string[];
}

export const emptyRuleInput = (): RuleInput => ({
  match_type: 'contains',
  terms: [],
  tx_type: 'expense',
  min_amount: null,
  max_amount: null,
  account_id: null,
  credit_card_id: null,
  category_id: null,
  tag_ids: [],
  only_if_empty: true,
});

const COLUMNS = 'id, workspace_id, position, is_active, match_type, terms, tx_type, min_amount, max_amount, account_id, credit_card_id, category_id, tag_ids, only_if_empty, origin, hits, last_applied_at';

export async function listRules(workspaceId: string): Promise<CategorizationRule[]> {
  const { data, error } = await supabase
    .from('categorization_rules')
    .select(COLUMNS)
    .eq('workspace_id', workspaceId)
    .order('position')
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as CategorizationRule[];
}

export async function saveRule(workspaceId: string, input: RuleInput, ruleId?: string | null, origin = 'manual'): Promise<string> {
  const row = { ...input, workspace_id: workspaceId };
  if (ruleId) {
    const { error } = await supabase.from('categorization_rules').update(row).eq('id', ruleId).eq('workspace_id', workspaceId);
    if (error) throw error;
    return ruleId;
  }
  const { data, error } = await supabase.from('categorization_rules').insert({ ...row, origin }).select('id').single();
  if (error) throw error;
  return data.id as string;
}

export async function setRuleActive(workspaceId: string, ruleId: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('categorization_rules').update({ is_active: isActive }).eq('id', ruleId).eq('workspace_id', workspaceId);
  if (error) throw error;
}

export async function deleteRule(workspaceId: string, ruleId: string): Promise<void> {
  const { error } = await supabase.from('categorization_rules').delete().eq('id', ruleId).eq('workspace_id', workspaceId);
  if (error) throw error;
}

export async function reorderRules(workspaceId: string, ruleIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('reorder_categorization_rules', { p_workspace_id: workspaceId, p_rule_ids: ruleIds });
  if (error) throw error;
}

// Coloca a regra logo acima de outra (refino: "UBER EATS" acima de "UBER").
export async function placeRuleAbove(workspaceId: string, ruleId: string, aboveRuleId: string): Promise<void> {
  const ordered = (await listRules(workspaceId)).map((r) => r.id).filter((id) => id !== ruleId);
  const at = ordered.indexOf(aboveRuleId);
  ordered.splice(at < 0 ? ordered.length : at, 0, ruleId);
  await reorderRules(workspaceId, ordered);
}

// Aplica nos lançamentos existentes. Sem ruleId: todas as regras, na ordem.
export async function applyRules(workspaceId: string, ruleId?: string | null): Promise<number> {
  const { data, error } = await supabase.rpc('apply_categorization_rules', { p_workspace_id: workspaceId, p_rule_id: ruleId ?? null });
  if (error) throw error;
  return Number(data) || 0;
}

// Lançamentos que batem com a regra mas estão em outra categoria (selo
// "Conflito"), pra escolher quais trocar (migration 20260927060000).
export interface RuleConflict {
  transaction_id: string;
  date: string;
  merchant_name: string | null;
  amount: number;
  type: 'income' | 'expense';
  account_id: string | null;
  credit_card_id: string | null;
  category_id: string;
  category_name: string | null;
  category_color: string | null;
  category_source: 'manual' | 'ai' | 'import' | 'cato' | 'rule' | 'mcp' | null;
  // Primeira regra ativa que pega o lançamento; != da regra aberta = outra
  // regra acima já decide esse lançamento.
  effective_rule_id: string | null;
}

export async function getRuleConflicts(workspaceId: string, ruleId: string): Promise<RuleConflict[]> {
  const { data, error } = await supabase.rpc('get_categorization_rule_conflicts', { p_workspace_id: workspaceId, p_rule_id: ruleId });
  if (error) throw error;
  return ((data ?? []) as RuleConflict[]).map((c) => ({ ...c, amount: Number(c.amount) || 0 }));
}

// Troca pra categoria da regra só os lançamentos escolhidos. Retorna quantos mudaram.
export async function forceApplyRule(workspaceId: string, ruleId: string, transactionIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('force_apply_categorization_rule', {
    p_workspace_id: workspaceId,
    p_rule_id: ruleId,
    p_transaction_ids: transactionIds,
  });
  if (error) throw error;
  return Number(data) || 0;
}

export async function previewRule(workspaceId: string, input: RuleInput, ruleId?: string | null): Promise<RulePreview> {
  const { data, error } = await supabase.rpc('preview_categorization_rule', {
    p_workspace_id: workspaceId,
    p_match_type: input.match_type,
    p_terms: input.terms,
    p_tx_type: input.tx_type,
    p_min_amount: input.min_amount,
    p_max_amount: input.max_amount,
    p_account_id: input.account_id,
    p_credit_card_id: input.credit_card_id,
    p_category_id: input.category_id,
    p_rule_id: ruleId ?? null,
  });
  if (error) throw error;
  return data as RulePreview;
}

export async function getRulesHealth(workspaceId: string): Promise<RuleHealth[]> {
  const { data, error } = await supabase.rpc('get_categorization_rules_health', { p_workspace_id: workspaceId });
  if (error) throw error;
  return (data ?? []) as RuleHealth[];
}

export async function getRulesCoverage(workspaceId: string): Promise<RuleCoverage> {
  const { data, error } = await supabase.rpc('get_categorization_rules_coverage', { p_workspace_id: workspaceId, p_days: 90 });
  if (error) throw error;
  return data as RuleCoverage;
}

export async function getRuleCandidates(workspaceId: string): Promise<RuleCandidate[]> {
  const { data, error } = await supabase.rpc('get_categorization_rule_candidates', { p_workspace_id: workspaceId, p_min_count: 3 });
  if (error) throw error;
  return (data ?? []) as RuleCandidate[];
}

// Regra que bate com um lançamento sendo digitado (modal de transação).
export async function matchRule(
  workspaceId: string,
  tx: { description: string; amount: number; type: RuleTxType; account_id?: string | null; credit_card_id?: string | null },
): Promise<RuleMatch | null> {
  const { data, error } = await supabase.rpc('match_categorization_rule', {
    p_workspace_id: workspaceId,
    p_description: tx.description,
    p_amount: tx.amount,
    p_type: tx.type,
    p_account_id: tx.account_id ?? null,
    p_credit_card_id: tx.credit_card_id ?? null,
  });
  if (error) throw error;
  const row = (data ?? [])[0];
  return row ? { rule_id: row.rule_id, category_id: row.category_id, tag_ids: row.tag_ids ?? [] } : null;
}

// ---- IA (categorization-rules-ai) ----

export async function aiSuggestRules(workspaceId: string): Promise<RuleDraft[]> {
  const r = await callEdgeFunction<{ drafts: RuleDraft[] }>('categorization-rules-ai', { workspaceId, mode: 'suggest' });
  return r.drafts ?? [];
}

export async function aiRefineRule(workspaceId: string, ruleId: string): Promise<{ drafts: RuleDraft[]; placeAboveRuleId: string }> {
  return callEdgeFunction<{ drafts: RuleDraft[]; placeAboveRuleId: string }>('categorization-rules-ai', { workspaceId, mode: 'refine', ruleId });
}

export async function aiRuleFromExamples(workspaceId: string, transactionIds: string[]): Promise<RuleDraft> {
  const r = await callEdgeFunction<{ draft: RuleDraft }>('categorization-rules-ai', { workspaceId, mode: 'from_examples', transactionIds });
  return r.draft;
}

export async function aiRuleFromText(workspaceId: string, text: string): Promise<RuleDraft> {
  const r = await callEdgeFunction<{ draft: RuleDraft }>('categorization-rules-ai', { workspaceId, mode: 'from_text', text });
  return r.draft;
}

// Sem chave de IA: sugestões só das candidatas já consistentes no histórico
// (termo = chave do grupo, categoria = a do histórico).
export function draftsFromCandidates(candidates: RuleCandidate[]): RuleDraft[] {
  return candidates
    .filter((c) => c.category_id)
    .map((c) => ({
      match_type: 'contains' as const,
      terms: [c.key.toUpperCase()],
      tx_type: c.type,
      min_amount: null,
      max_amount: null,
      account_id: null,
      credit_card_id: null,
      category_id: c.category_id,
      tag_ids: [],
      origin: 'suggested' as const,
      reason: `Categorizado igual em ${Math.round((c.consistency ?? 1) * 100)}% das ${c.count} vezes`,
      samples: c.samples.slice(0, 3),
      count: c.count,
    }));
}

export function draftToInput(draft: RuleDraft): RuleInput {
  return {
    match_type: draft.match_type,
    terms: [...draft.terms],
    tx_type: draft.tx_type,
    min_amount: draft.min_amount,
    max_amount: draft.max_amount,
    account_id: draft.account_id,
    credit_card_id: draft.credit_card_id,
    category_id: draft.category_id,
    tag_ids: [...(draft.tag_ids ?? [])],
    only_if_empty: true,
  };
}
