import { ref } from 'vue';
import { supabase } from '@/lib/supabase';
import type { BankNotification, BankNotificationStatus } from '@/lib/bankNotifications';

// Notificações do celular (Android) viram pendências em Lançamentos › A conferir.
// A edge function bank-notification-intake grava; aqui a pessoa lê e decide.
// Ver migration 20261004120000_bank_notifications.

const SELECT = `
  id, workspace_id, package_name, app_label, raw_title, raw_text, amount, direction, kind, merchant,
  card_last4, posted_at, status, transaction_id, suggested_account_id, suggested_credit_card_id, decided_at
`;

export async function fetchBankNotifications(workspaceId: string, status: BankNotificationStatus): Promise<BankNotification[]> {
  const { data, error } = await supabase
    .from('bank_notifications')
    .select(SELECT)
    .eq('workspace_id', workspaceId)
    .eq('status', status)
    .order('posted_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as BankNotification[];
}

export async function countPendingBankNotifications(workspaceId: string): Promise<number> {
  const { count, error } = await supabase
    .from('bank_notifications')
    .select('id', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId)
    .eq('status', 'pending');
  if (error) throw error;
  return count ?? 0;
}

/** Lançamento criado a partir da notificação. */
export async function markBankNotificationImported(id: string, transactionId: string | null): Promise<void> {
  const { error } = await supabase
    .from('bank_notifications')
    .update({ status: 'imported', transaction_id: transactionId, decided_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'pending');
  if (error) throw error;
}

export async function ignoreBankNotification(id: string): Promise<void> {
  const { error } = await supabase
    .from('bank_notifications')
    .update({ status: 'ignored', decided_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'pending');
  if (error) throw error;
}

export async function ignoreAllBankNotifications(workspaceId: string): Promise<void> {
  const { error } = await supabase
    .from('bank_notifications')
    .update({ status: 'ignored', decided_at: new Date().toISOString() })
    .eq('workspace_id', workspaceId)
    .eq('status', 'pending');
  if (error) throw error;
}

/** Volta uma ignorada para pendente. */
export async function restoreBankNotification(id: string): Promise<void> {
  const { error } = await supabase
    .from('bank_notifications')
    .update({ status: 'pending', decided_at: null })
    .eq('id', id)
    .eq('status', 'ignored');
  if (error) throw error;
}

/**
 * "Ignorar este app": o servidor passa a descartar o que vem dele (e o app
 * Android atualiza a lista na próxima abertura) e o que já estava pendente dele sai da fila.
 */
export async function blockNotificationApp(userId: string, packageName: string, appLabel: string | null, workspaceId: string): Promise<void> {
  // ignoreDuplicates → ON CONFLICT DO NOTHING: a tabela só concede select/insert/delete
  // ao authenticated, e um upsert com DO UPDATE exigiria o privilégio de UPDATE.
  const { error } = await supabase
    .from('blocked_notification_apps')
    .upsert(
      { user_id: userId, package_name: packageName, app_label: appLabel },
      { onConflict: 'user_id,package_name', ignoreDuplicates: true },
    );
  if (error) throw error;
  const { error: updateError } = await supabase
    .from('bank_notifications')
    .update({ status: 'ignored', decided_at: new Date().toISOString() })
    .eq('workspace_id', workspaceId)
    .eq('package_name', packageName)
    .eq('status', 'pending');
  if (updateError) throw updateError;
}

// Contagem compartilhada de "A conferir" (menu lateral, barra do celular,
// menu de seção e a própria tela): um ref só pro app inteiro.
const pendingReview = ref(0);
let lastWorkspace: string | null = null;
let lastFetch = 0;

export function usePendingReviewCount() {
  const refresh = async (workspaceId: string | null | undefined, force = false) => {
    if (!workspaceId) return;
    // Sidebar remonta a cada navegação: evita uma consulta por clique.
    if (!force && workspaceId === lastWorkspace && Date.now() - lastFetch < 30_000) return;
    lastWorkspace = workspaceId;
    lastFetch = Date.now();
    try {
      pendingReview.value = await countPendingBankNotifications(workspaceId);
    } catch (err) {
      console.warn('Contagem de A conferir indisponível:', err);
    }
  };
  return { pending: pendingReview, refresh };
}
