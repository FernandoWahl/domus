import { supabase } from '@/lib/supabase';

// Detecção de assinaturas (edge function detect-subscriptions → RPC
// detect_subscription_candidates). Aceitar e ignorar vão direto ao banco
// (RPC accept_subscription_candidate e subscription_candidate_dismissals).
export type SubscriptionFrequency = 'monthly' | 'weekly' | 'yearly';

export interface SubscriptionCandidate {
  merchant_key: string;
  sample_name: string;
  suggested_name: string;
  amount: number;
  frequency: SubscriptionFrequency;
  next_due_date: string;
  account_id: string | null;
  credit_card_id: string | null;
  suggested_category_id: string | null;
  occurrences: number;
  first_date: string;
  last_date: string;
  transaction_ids: string[];
  confidence: 'high' | 'medium';
}

export interface CandidateDraft {
  name: string;
  amount: number;
  frequency: SubscriptionFrequency;
  next_due_date: string;
  category_id: string | null;
}

export async function fetchSubscriptionCandidates(workspaceId: string): Promise<SubscriptionCandidate[]> {
  const { data, error } = await supabase.functions.invoke('detect-subscriptions', { body: { workspaceId } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return (data?.candidates ?? []).map((c: SubscriptionCandidate) => ({
    ...c,
    amount: Number(c.amount) || 0,
    transaction_ids: c.transaction_ids ?? [],
  }));
}

export async function acceptSubscriptionCandidate(workspaceId: string, c: SubscriptionCandidate, draft: CandidateDraft): Promise<string> {
  const { data, error } = await supabase.rpc('accept_subscription_candidate', {
    p_workspace_id: workspaceId,
    p_name: draft.name,
    p_amount: draft.amount,
    p_frequency: draft.frequency,
    p_next_due_date: draft.next_due_date,
    p_category_id: draft.category_id,
    p_account_id: c.account_id,
    p_credit_card_id: c.credit_card_id,
    p_transaction_ids: c.transaction_ids,
  });
  if (error) throw error;
  return data as string;
}

export async function dismissSubscriptionCandidate(workspaceId: string, merchantKey: string): Promise<void> {
  const { error } = await supabase
    .from('subscription_candidate_dismissals')
    .upsert({ workspace_id: workspaceId, merchant_key: merchantKey }, { onConflict: 'workspace_id,merchant_key', ignoreDuplicates: true });
  if (error) throw error;
}
