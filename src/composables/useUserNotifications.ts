// Notificações persistentes (fatura, assinatura, orçamento, etc) — NÃO
// confundir com useNotification.ts, que é o sistema de toast (feedback
// efêmero de ação, tipo "salvo com sucesso"). Nome e tipo diferentes de
// propósito, aqui é estado real gravado no banco (tabela `notifications`),
// leitura/exclusão por usuário via `notification_reads`.
import { ref, computed } from 'vue';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/composables/useAuth';

export type NotificationType =
  | 'invoice_closing' | 'invoice_due' | 'invoice_paid'
  | 'subscription_upcoming' | 'subscription_alert'
  | 'budget_warning' | 'card_limit_warning'
  | 'account_low_balance' | 'transaction_pending_stale' | 'transaction_anomaly'
  | 'goal_achieved' | 'goal_deadline'
  | 'estoque_expiring' | 'estoque_low_stock'
  | 'event_reminder' | 'agenda_daily'
  | 'cashflow_negative'
  | 'calendar_sync_error' | 'receivable_overdue'
  | 'payable_due' | 'fixed_expenses_report';

export interface AppNotification {
  id: string;
  workspace_id: string;
  type: NotificationType;
  related_entity_type: string;
  related_entity_id: string;
  milestone_key: string;
  title: string;
  body: string | null;
  severity: 'info' | 'warning' | 'critical' | 'success';
  metadata: Record<string, any>;
  created_at: string;
  read_at: string | null;
}

export const NOTIFICATION_TYPES: { value: NotificationType; label: string; description: string; hasLeadDays?: boolean; hasThresholdPct?: boolean; hasThresholdAmount?: boolean; hasStaleDays?: boolean; hasAnomalyConfig?: boolean }[] = [
  { value: 'invoice_closing', label: 'Fatura fechando', description: 'Avisa quando a fatura do cartão está perto de fechar.', hasLeadDays: true },
  { value: 'invoice_due', label: 'Fatura vencendo', description: 'Avisa quando a fatura está perto do vencimento, ou já venceu.', hasLeadDays: true },
  { value: 'invoice_paid', label: 'Fatura paga', description: 'Confirma quando uma fatura é paga.' },
  { value: 'subscription_upcoming', label: 'Assinatura cobrando em breve', description: 'Avisa antes da próxima cobrança de uma assinatura ativa.', hasLeadDays: true },
  { value: 'subscription_alert', label: 'Alertas de assinatura', description: 'Assinatura sem categoria, ou com valor diferente da última cobrança.' },
  { value: 'budget_warning', label: 'Orçamento se aproximando', description: 'Avisa quando o gasto se aproxima ou estoura o limite do orçamento.', hasThresholdPct: true },
  { value: 'card_limit_warning', label: 'Limite do cartão', description: 'Avisa quando a fatura aberta usa muito do limite do cartão.', hasThresholdPct: true },
  { value: 'account_low_balance', label: 'Saldo baixo', description: 'Avisa quando o saldo de uma conta fica abaixo do valor definido. Só funciona com um valor acima de zero — conta negativa no geral já é coberta por "Saldo das contas no vermelho".', hasThresholdAmount: true },
  { value: 'cashflow_negative', label: 'Saldo das contas no vermelho', description: 'Avisa antes do dia em que o saldo somado de todas as contas fica negativo (contas pendentes, faturas e recorrências).', hasLeadDays: true },
  { value: 'transaction_pending_stale', label: 'Transação pendente há muito tempo', description: 'Lembra de confirmar lançamentos pendentes antigos.', hasStaleDays: true },
  { value: 'transaction_anomaly', label: 'Gasto atípico', description: 'Avisa quando uma despesa foge muito da média da categoria.', hasAnomalyConfig: true },
  { value: 'goal_achieved', label: 'Objetivo atingido', description: 'Comemora quando um objetivo bate o valor alvo.' },
  { value: 'goal_deadline', label: 'Objetivo perto do prazo', description: 'Avisa quando o prazo de um objetivo se aproxima sem bater o valor. Desativado por padrão.' },
  { value: 'estoque_expiring', label: 'Item de estoque vencendo', description: 'Avisa quando um lote está perto de vencer, ou já venceu.', hasLeadDays: true },
  { value: 'estoque_low_stock', label: 'Estoque baixo', description: 'Avisa quando um item fica abaixo da quantidade mínima configurada nele.' },
  { value: 'event_reminder', label: 'Lembrete de evento', description: 'Avisa antes de um compromisso da agenda, conforme o lembrete escolhido no evento.' },
  { value: 'agenda_daily', label: 'Resumo do dia', description: 'Às 7h: compromissos do dia e o que vence hoje.' },
  { value: 'calendar_sync_error', label: 'Google Agenda desconectada', description: 'Avisa quando uma conta do Google Agenda para de sincronizar e precisa ser conectada de novo.' },
  { value: 'receivable_overdue', label: 'A receber vencido', description: 'Avisa quando uma parcela que alguém te deve vence sem ter sido recebida.' },
  { value: 'payable_due', label: 'A pagar vencendo', description: 'Avisa antes do vencimento de um item a pagar, e quando ele vence sem pagamento.', hasLeadDays: true },
  { value: 'fixed_expenses_report', label: 'Relatório de gastos fixos', description: 'Todo dia 15, o resumo dos gastos fixos do mês: total comprometido, o que mudou e quando o total cai.' },
];

const notifications = ref<AppNotification[]>([]);
const loading = ref(false);
const loaded = ref(false);
const enabledTypes = ref<Set<NotificationType>>(new Set(NOTIFICATION_TYPES.filter(t => t.value !== 'goal_deadline').map(t => t.value)));

const unreadCount = computed(() => notifications.value.filter(n => !n.read_at).length);

const fetchSettings = async (workspaceId: string) => {
  const { user } = useAuth();
  if (!user.value) return;
  const { data } = await supabase
    .from('notification_settings')
    .select('type, enabled')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.value.id);
  const set = new Set(NOTIFICATION_TYPES.filter(t => t.value !== 'goal_deadline').map(t => t.value));
  (data || []).forEach((row: any) => {
    if (row.enabled) set.add(row.type);
    else set.delete(row.type);
  });
  enabledTypes.value = set;
};

const fetchNotifications = async (workspaceId: string) => {
  const { user } = useAuth();
  if (!user.value) return;
  loading.value = true;
  try {
    await fetchSettings(workspaceId);
    const { data, error } = await supabase
      .from('notifications')
      .select('*, notification_reads(read_at, dismissed_at, user_id)')
      .eq('workspace_id', workspaceId)
      .eq('notification_reads.user_id', user.value.id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    notifications.value = (data || [])
      .map((row: any) => {
        const readRow = (row.notification_reads || [])[0];
        return { ...row, read_at: readRow?.read_at ?? null, __dismissed: !!readRow?.dismissed_at };
      })
      .filter((row: any) => !row.__dismissed && enabledTypes.value.has(row.type));
    loaded.value = true;
  } catch (err) {
    console.error('Erro ao carregar notificações:', err);
  } finally {
    loading.value = false;
  }
};

const markAsRead = async (id: string) => {
  const { user } = useAuth();
  if (!user.value) return;
  const n = notifications.value.find(x => x.id === id);
  if (!n || n.read_at) return;
  n.read_at = new Date().toISOString();
  await supabase.from('notification_reads').upsert(
    { notification_id: id, user_id: user.value.id, read_at: n.read_at },
    { onConflict: 'notification_id,user_id' }
  );
};

const dismiss = async (id: string) => {
  const { user } = useAuth();
  if (!user.value) return;
  notifications.value = notifications.value.filter(x => x.id !== id);
  await supabase.from('notification_reads').upsert(
    { notification_id: id, user_id: user.value.id, dismissed_at: new Date().toISOString() },
    { onConflict: 'notification_id,user_id' }
  );
};

const dismissAll = async () => {
  const { user } = useAuth();
  if (!user.value || notifications.value.length === 0) return;
  const ids = notifications.value.map(n => n.id);
  const now = new Date().toISOString();
  notifications.value = [];
  await supabase.from('notification_reads').upsert(
    ids.map(id => ({ notification_id: id, user_id: user.value!.id, dismissed_at: now })),
    { onConflict: 'notification_id,user_id' }
  );
};

let pollTimer: ReturnType<typeof setInterval> | null = null;
const startPolling = (workspaceId: string, intervalMs = 180000) => {
  stopPolling();
  pollTimer = setInterval(() => fetchNotifications(workspaceId), intervalMs);
};
const stopPolling = () => {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
};

// "5 min atrás" / "Hoje" / "Ontem" / data curta — mesmo espírito do
// formatDateHeader hand-rolled de Statement.vue, sem dependência nova.
const formatRelativeTime = (dateStr: string) => {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Agora';
  if (diffMin < 60) return `${diffMin} min atrás`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24 && date.toDateString() === now.toDateString()) return `${diffH}h atrás`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  if (date.toDateString() === now.toDateString()) return 'Hoje';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const NOTIFICATION_ICONS: Record<NotificationType, string> = {
  invoice_closing: 'fa-credit-card',
  invoice_due: 'fa-credit-card',
  invoice_paid: 'fa-credit-card',
  subscription_upcoming: 'fa-sync-alt',
  subscription_alert: 'fa-sync-alt',
  budget_warning: 'fa-chart-pie',
  card_limit_warning: 'fa-credit-card',
  account_low_balance: 'fa-university',
  transaction_pending_stale: 'fa-receipt',
  transaction_anomaly: 'fa-receipt',
  goal_achieved: 'fa-flag',
  goal_deadline: 'fa-flag',
  estoque_expiring: 'fa-box',
  estoque_low_stock: 'fa-box',
  event_reminder: 'fa-calendar-check',
  agenda_daily: 'fa-calendar-day',
  cashflow_negative: 'fa-university',
  calendar_sync_error: 'fa-calendar-day',
  receivable_overdue: 'fa-hand-holding-usd',
  payable_due: 'fa-receipt',
  fixed_expenses_report: 'fa-file-invoice-dollar',
};

const SEVERITY_COLOR: Record<AppNotification['severity'], string> = {
  info: 'text-blue-500',
  warning: 'text-amber-500',
  critical: 'text-red-500',
  success: 'text-emerald-500',
};

// Rota do que causou a notificação — pra onde o clique deve levar, além de
// marcar como lida. Usa related_entity_id (já é o id certo pra cada rota) e
// os campos extras que a geração grava no metadata (credit_card_id/type)
// só pra desambiguar lançamento de cartão vs conta.
const notificationLink = (n: AppNotification): string | null => {
  const meta = n.metadata || {};
  switch (n.type) {
    case 'invoice_closing':
    case 'invoice_due':
    case 'invoice_paid':
      return meta.credit_card_id ? `/credit-cards/${meta.credit_card_id}/statement?invoice=${n.related_entity_id}` : null;
    case 'card_limit_warning':
      return `/credit-cards/${n.related_entity_id}/statement`;
    case 'subscription_upcoming':
    case 'subscription_alert':
      return `/subscriptions/${n.related_entity_id}`;
    case 'budget_warning':
      return `/budgets/${n.related_entity_id}`;
    case 'account_low_balance':
      return `/accounts/${n.related_entity_id}/view`;
    case 'transaction_pending_stale':
    case 'transaction_anomaly':
      if (meta.credit_card_id) return `/credit-cards/${meta.credit_card_id}/statement/${n.related_entity_id}`;
      if (meta.type) return `/transactions/${meta.type}/${n.related_entity_id}`;
      return null;
    case 'goal_achieved':
    case 'goal_deadline':
      return `/goals/${n.related_entity_id}`;
    case 'estoque_expiring':
      // related_entity_id é o LOTE, não o item (lotes do mesmo item podem
      // vencer em datas diferentes) — o item_id pra navegação vem do metadata.
      return meta.item_id ? `/inventory/items/${meta.item_id}/edit` : null;
    case 'estoque_low_stock':
      return `/inventory/items/${n.related_entity_id}/edit`;
    case 'event_reminder':
    case 'agenda_daily':
      return '/calendar';
    case 'cashflow_negative':
      return '/dashboard';
    case 'calendar_sync_error':
      return '/calendar';
    case 'receivable_overdue':
      return '/transactions/receivables';
    case 'payable_due':
      return '/transactions/payables';
    case 'fixed_expenses_report':
      return '/planning/fixed-expenses';
    default:
      return null;
  }
};

export const useUserNotifications = () => {
  return {
    notifications,
    loading,
    loaded,
    unreadCount,
    fetchNotifications,
    markAsRead,
    dismiss,
    dismissAll,
    startPolling,
    stopPolling,
    formatRelativeTime,
    notificationIcon: (type: NotificationType) => NOTIFICATION_ICONS[type] || 'fa-bell',
    severityColor: (severity: AppNotification['severity']) => SEVERITY_COLOR[severity] || 'text-gray-400',
    notificationLink,
  };
};
