// Rota do app para onde o toque numa notificação deve levar. Espelha
// `notificationLink` de src/composables/useUserNotifications.ts (a edge function
// só empacota supabase/functions, então a regra é duplicada de propósito; o teste
// notification-link.test.ts mantém os dois iguais). Sem rota própria: /notifications.

export interface LinkableNotification {
  type: string
  related_entity_id?: string | null
  metadata?: Record<string, unknown> | null
}

export const FALLBACK_LINK = '/notifications'

export const notificationLink = (n: LinkableNotification): string | null => {
  const meta = (n.metadata || {}) as Record<string, any>
  const id = n.related_entity_id
  switch (n.type) {
    case 'invoice_closing':
    case 'invoice_due':
    case 'invoice_paid':
      return meta.credit_card_id ? `/credit-cards/${meta.credit_card_id}/statement?invoice=${id}` : null
    case 'card_limit_warning':
      return `/credit-cards/${id}/statement`
    case 'subscription_upcoming':
    case 'subscription_alert':
      return `/subscriptions/${id}`
    case 'budget_warning':
      return `/budgets/${id}`
    case 'account_low_balance':
      return `/accounts/${id}/view`
    case 'transaction_pending_stale':
    case 'transaction_anomaly':
      if (meta.credit_card_id) return `/credit-cards/${meta.credit_card_id}/statement/${id}`
      if (meta.type) return `/transactions/${meta.type}/${id}`
      return null
    case 'goal_achieved':
    case 'goal_deadline':
      return `/goals/${id}`
    case 'estoque_expiring':
      return meta.item_id ? `/inventory/items/${meta.item_id}/edit` : null
    case 'estoque_low_stock':
      return `/inventory/items/${id}/edit`
    case 'event_reminder':
    case 'agenda_daily':
    case 'calendar_sync_error':
      return '/calendar'
    case 'cashflow_negative':
      return '/dashboard'
    case 'receivable_overdue':
      return '/transactions/receivables'
    case 'payable_due':
      return '/transactions/payables'
    case 'fixed_expenses_report':
      return '/planning/fixed-expenses'
    default:
      return null
  }
}

/** Link do toque: rota do item ou /notifications. Id ausente (vira "undefined"/"null" na URL) também cai no fallback. */
export const pushLink = (n: LinkableNotification): string => {
  const link = notificationLink(n)
  return link && !/\/(undefined|null)(\/|\?|$)|=(undefined|null)(&|$)/.test(link) ? link : FALLBACK_LINK
}
