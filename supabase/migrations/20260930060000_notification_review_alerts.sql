-- Notificações novas + ajuste do saldo baixo:
--
--   calendar_sync_error — conta do Google Agenda caiu em status 'error'
--     (acesso revogado/expirado, ReconnectError na edge function). Trigger na
--     transição pra 'error': avisa 1x por episódio, não a cada sync de 15 min.
--   receivable_overdue — a-receber ligado a uma compra parcelada com parcela
--     vencida e não coberta pelos recebimentos (mesma regra da tela A receber:
--     parcela coberta = recebido acumulado ≥ soma das parcelas até ela). Uma
--     notificação por parcela que vence; a-receber sem série não tem
--     vencimento, fica de fora.
--   bank_feed_review — extrato do banco com lançamento novo pendente de
--     revisão (ou alterado/apagado pelo banco) nas últimas 24h. No máximo 1
--     por dia por espaço.
--
--   account_low_balance — passa a só avisar quando o usuário define um valor
--     mínimo maior que zero. Com o padrão (0) ele repetia, conta por conta, o
--     que cashflow_negative já cobre pelo saldo somado (conta isolada negativa
--     não é alerta, é só aviso "entre contas" no Início).
--
-- Ligado/desligado segue a regra de sempre: bool_or(enabled) dos membros,
-- sem linha = ligado. O filtro por pessoa acontece na entrega (sino,
-- web-push-notify, telegram-notify).

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'invoice_closing', 'invoice_due', 'invoice_paid', 'subscription_upcoming', 'subscription_alert',
  'budget_warning', 'card_limit_warning', 'account_low_balance', 'transaction_pending_stale',
  'transaction_anomaly', 'goal_achieved', 'goal_deadline', 'estoque_expiring', 'estoque_low_stock',
  'event_reminder', 'agenda_daily', 'cashflow_negative',
  'calendar_sync_error', 'receivable_overdue', 'bank_feed_review'
]));

-- Tipo ligado pro espaço (pelo menos 1 membro com enabled, ou ninguém configurou).
create or replace function public.notification_type_enabled(p_workspace_id uuid, p_type text, p_default boolean default true)
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select coalesce(bool_or(enabled), p_default)
  from public.notification_settings
  where workspace_id = p_workspace_id and type = p_type
$$;
revoke execute on function public.notification_type_enabled(uuid, text, boolean) from public, anon, authenticated;

-- ─── calendar_sync_error ────────────────────────────────────────────────────
create or replace function public.trigger_notify_calendar_sync_error()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.status = 'error' and old.status is distinct from 'error'
     and public.notification_type_enabled(new.workspace_id, 'calendar_sync_error') then
    insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
    values (
      new.workspace_id, 'calendar_sync_error', 'google_calendar_account', new.id,
      'error:' || to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
      'Google Agenda parou de sincronizar',
      new.google_email || ' — conecte a conta de novo na Agenda para voltar a sincronizar.',
      'critical',
      jsonb_build_object('google_email', new.google_email, 'last_error', new.last_error)
    )
    on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function public.trigger_notify_calendar_sync_error() from public, anon, authenticated;

drop trigger if exists notify_calendar_sync_error on public.google_calendar_accounts;
create trigger notify_calendar_sync_error
  after update of status on public.google_calendar_accounts
  for each row execute function public.trigger_notify_calendar_sync_error();

-- ─── receivable_overdue + bank_feed_review ──────────────────────────────────
create or replace function public.generate_review_alerts()
returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  ws record;
  rv record;
  v_today date := public.local_today();
  v_received numeric;
  v_last record;
  v_overdue_count integer;
  v_new_pending integer;
  v_total_pending integer;
  v_changed integer;
  v_count integer := 0;
  v_rows integer;
begin
  for ws in select id from public.workspaces loop

    if public.notification_type_enabled(ws.id, 'receivable_overdue') then
      for rv in select r.id, r.person, r.description, r.recurrence_id
                from public.receivables r
                where r.workspace_id = ws.id and r.closed_at is null and r.recurrence_id is not null
      loop
        select coalesce(sum(amount), 0) into v_received
          from public.receivable_payments where receivable_id = rv.id;

        -- Parcelas da série com o acumulado (mesmo vencimento da tela: fatura
        -- > due_date > data do lançamento).
        with schedule as (
          select t.installment_number, t.installment_total,
                 coalesce(i.due_date, t.due_date, (t.date at time zone 'UTC')::date) as due,
                 sum(t.amount) over (order by t.installment_number, t.id) as cumulative
          from public.transactions t
          left join public.invoices i on i.id = t.invoice_id
          where t.recurrence_id = rv.recurrence_id
        ), overdue as (
          select * from schedule where cumulative > v_received + 0.005 and due < v_today
        )
        select o.installment_number, o.installment_total, o.due, o.cumulative,
               (select count(*) from overdue) as n
          into v_last
          from overdue o
          order by o.installment_number desc
          limit 1;

        if v_last.installment_number is not null then
          v_overdue_count := v_last.n;
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (
            ws.id, 'receivable_overdue', 'receivable', rv.id, 'overdue_inst_' || v_last.installment_number,
            rv.person || ' — ' || case when v_overdue_count = 1 then '1 parcela vencida' else v_overdue_count || ' parcelas vencidas' end,
            public.format_brl(greatest(0, v_last.cumulative - v_received)) || ' em aberto'
              || coalesce(' · ' || nullif(btrim(rv.description), ''), '')
              || ' · parcela ' || v_last.installment_number || coalesce('/' || v_last.installment_total, '')
              || ' venceu em ' || to_char(v_last.due, 'DD/MM'),
            'warning',
            jsonb_build_object('person', rv.person, 'overdue_amount', greatest(0, v_last.cumulative - v_received),
                               'overdue_count', v_overdue_count, 'installment_number', v_last.installment_number,
                               'due', v_last.due, 'recurrence_id', rv.recurrence_id)
          )
          on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
          get diagnostics v_rows = row_count;
          v_count := v_count + v_rows;
        end if;
      end loop;
    end if;

    if public.notification_type_enabled(ws.id, 'bank_feed_review') then
      select count(*) filter (where status = 'pending' and received_at >= now() - interval '1 day'),
             count(*) filter (where status = 'pending'),
             count(*) filter (where bank_change is not null and bank_change_at >= now() - interval '1 day')
        into v_new_pending, v_total_pending, v_changed
        from public.bank_feed_entries
        where workspace_id = ws.id;

      if v_new_pending > 0 or v_changed > 0 then
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (
          ws.id, 'bank_feed_review', 'workspace', ws.id, 'day:' || v_today,
          case when v_total_pending = 1 then '1 lançamento do banco para revisar'
               else v_total_pending || ' lançamentos do banco para revisar' end,
          concat_ws(' · ',
            case when v_new_pending > 0 then v_new_pending || case when v_new_pending = 1 then ' novo' else ' novos' end || ' desde ontem' end,
            case when v_changed > 0 then v_changed || case when v_changed = 1 then ' alterado' else ' alterados' end || ' pelo banco' end),
          'info',
          jsonb_build_object('new_pending', v_new_pending, 'total_pending', v_total_pending, 'changed', v_changed)
        )
        on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
        get diagnostics v_rows = row_count;
        v_count := v_count + v_rows;
      end if;
    end if;

  end loop;
  return v_count;
end;
$$;
revoke execute on function public.generate_review_alerts() from public, anon, authenticated;

-- 11:00 UTC = 08:00 de Brasília.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'generate-review-alerts') then
    perform cron.unschedule('generate-review-alerts');
  end if;
  perform cron.schedule('generate-review-alerts', '0 11 * * *', 'select public.generate_review_alerts()');
end;
$$;

-- ─── account_low_balance só com valor mínimo definido ───────────────────────
-- Mesma função da 20260926010000_benefit_credit_cards; muda só o bloco h).

CREATE OR REPLACE FUNCTION public.generate_notifications()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  ws record;
  enabled_invoice_due boolean;
  enabled_invoice_closing boolean;
  enabled_invoice_paid boolean;
  enabled_subscription_upcoming boolean;
  enabled_subscription_alert boolean;
  enabled_budget_warning boolean;
  enabled_card_limit_warning boolean;
  enabled_account_low_balance boolean;
  enabled_transaction_pending_stale boolean;
  enabled_transaction_anomaly boolean;
  enabled_goal_achieved boolean;
  enabled_goal_deadline boolean;
  enabled_estoque_expiring boolean;
  enabled_estoque_low_stock boolean;
  lead_days_invoice_due int[];
  lead_days_invoice_closing int[];
  lead_days_subscription int[];
  lead_days_goal int[];
  lead_days_estoque int[];
  threshold_budget int;
  threshold_card int;
  threshold_account numeric;
  stale_days int;
  anomaly_multiplier numeric;
  anomaly_min_samples int;
  inv record;
  card record;
  sub record;
  budget_row record;
  goal_row record;
  tx record;
  acc_balance record;
  lote_row record;
  low_stock_row record;
  v_days_until int;
  v_closing_date date;
  v_pct numeric;
  v_current numeric;
  v_avg numeric;
  v_sample_count int;
  v_last_tx_amount numeric;
  v_last_tx_id uuid;
begin
  for ws in select * from public.workspaces loop

    select coalesce(bool_or(enabled), true) into enabled_invoice_due from public.notification_settings where workspace_id = ws.id and type = 'invoice_due';
    select coalesce(bool_or(enabled), true) into enabled_invoice_closing from public.notification_settings where workspace_id = ws.id and type = 'invoice_closing';
    select coalesce(bool_or(enabled), true) into enabled_invoice_paid from public.notification_settings where workspace_id = ws.id and type = 'invoice_paid';
    select coalesce(bool_or(enabled), true) into enabled_subscription_upcoming from public.notification_settings where workspace_id = ws.id and type = 'subscription_upcoming';
    select coalesce(bool_or(enabled), true) into enabled_subscription_alert from public.notification_settings where workspace_id = ws.id and type = 'subscription_alert';
    select coalesce(bool_or(enabled), true) into enabled_budget_warning from public.notification_settings where workspace_id = ws.id and type = 'budget_warning';
    select coalesce(bool_or(enabled), true) into enabled_card_limit_warning from public.notification_settings where workspace_id = ws.id and type = 'card_limit_warning';
    select coalesce(bool_or(enabled), true) into enabled_account_low_balance from public.notification_settings where workspace_id = ws.id and type = 'account_low_balance';
    select coalesce(bool_or(enabled), true) into enabled_transaction_pending_stale from public.notification_settings where workspace_id = ws.id and type = 'transaction_pending_stale';
    select coalesce(bool_or(enabled), true) into enabled_transaction_anomaly from public.notification_settings where workspace_id = ws.id and type = 'transaction_anomaly';
    select coalesce(bool_or(enabled), true) into enabled_goal_achieved from public.notification_settings where workspace_id = ws.id and type = 'goal_achieved';
    select coalesce(bool_or(enabled), false) into enabled_goal_deadline from public.notification_settings where workspace_id = ws.id and type = 'goal_deadline';
    select coalesce(bool_or(enabled), true) into enabled_estoque_expiring from public.notification_settings where workspace_id = ws.id and type = 'estoque_expiring';
    select coalesce(bool_or(enabled), true) into enabled_estoque_low_stock from public.notification_settings where workspace_id = ws.id and type = 'estoque_low_stock';

    select coalesce(array_agg(distinct d) filter (where enabled), array[7,3,1]) into lead_days_invoice_due
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[7,3,1] end
      ) d
      where workspace_id = ws.id and type = 'invoice_due';

    select coalesce(array_agg(distinct d) filter (where enabled), array[3,1]) into lead_days_invoice_closing
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[3,1] end
      ) d
      where workspace_id = ws.id and type = 'invoice_closing';

    select coalesce(array_agg(distinct d) filter (where enabled), array[3]) into lead_days_subscription
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[3] end
      ) d
      where workspace_id = ws.id and type = 'subscription_upcoming';

    select coalesce(array_agg(distinct d) filter (where enabled), array[7,1]) into lead_days_goal
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[7,1] end
      ) d
      where workspace_id = ws.id and type = 'goal_deadline';

    select coalesce(array_agg(distinct d) filter (where enabled), array[7,3,1]) into lead_days_estoque
      from public.notification_settings, unnest(
        case when (config->'lead_days') is not null then array(select jsonb_array_elements_text(config->'lead_days')::int) else array[7,3,1] end
      ) d
      where workspace_id = ws.id and type = 'estoque_expiring';

    select coalesce(min((config->>'threshold_pct')::int) filter (where enabled), 80) into threshold_budget
      from public.notification_settings where workspace_id = ws.id and type = 'budget_warning';

    select coalesce(min((config->>'threshold_pct')::int) filter (where enabled), 80) into threshold_card
      from public.notification_settings where workspace_id = ws.id and type = 'card_limit_warning';

    select coalesce(max((config->>'threshold_amount')::numeric) filter (where enabled), 0) into threshold_account
      from public.notification_settings where workspace_id = ws.id and type = 'account_low_balance';

    select coalesce(min((config->>'stale_days')::int) filter (where enabled), 5) into stale_days
      from public.notification_settings where workspace_id = ws.id and type = 'transaction_pending_stale';

    select coalesce(min((config->>'multiplier')::numeric) filter (where enabled), 3) into anomaly_multiplier
      from public.notification_settings where workspace_id = ws.id and type = 'transaction_anomaly';
    select coalesce(min((config->>'min_samples')::int) filter (where enabled), 5) into anomaly_min_samples
      from public.notification_settings where workspace_id = ws.id and type = 'transaction_anomaly';

    -- a) invoice_due — vencendo em breve / vencida
    if enabled_invoice_due then
      for inv in select i.*, c.name as card_name from public.invoices i
                 join public.credit_cards c on c.id = i.credit_card_id and c.card_type <> 'benefit'
                 where i.workspace_id = ws.id and i.due_date is not null and i.status <> 'paid'
      loop
        v_days_until := inv.due_date - current_date;
        if v_days_until >= 0 and v_days_until = any(lead_days_invoice_due) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'invoice_due', 'invoice', inv.id, 'due_minus_' || v_days_until,
                  inv.card_name || ' vence em ' || v_days_until || ' dia(s)',
                  'R$ ' || replace(to_char(inv.total_amount, 'FM999999990.00'), '.', ',') || ' · vencimento ' || to_char(inv.due_date, 'DD/MM/YYYY'),
                  case when v_days_until <= 1 then 'warning' else 'info' end,
                  jsonb_build_object('amount', inv.total_amount, 'due_date', inv.due_date, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
          on conflict do nothing;
        elsif v_days_until < 0 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'invoice_due', 'invoice', inv.id, 'overdue',
                  inv.card_name || ' — fatura vencida',
                  'R$ ' || replace(to_char(inv.total_amount, 'FM999999990.00'), '.', ',') || ' · venceu em ' || to_char(inv.due_date, 'DD/MM/YYYY'),
                  'critical',
                  jsonb_build_object('amount', inv.total_amount, 'due_date', inv.due_date, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- b) invoice_paid — confirmação (única vez, status paid é terminal)
    if enabled_invoice_paid then
      for inv in select i.*, c.name as card_name from public.invoices i
                 join public.credit_cards c on c.id = i.credit_card_id and c.card_type <> 'benefit'
                 where i.workspace_id = ws.id and i.status = 'paid'
      loop
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (ws.id, 'invoice_paid', 'invoice', inv.id, 'paid',
                'Fatura paga', inv.card_name, 'success',
                jsonb_build_object('amount', inv.total_amount, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
        on conflict do nothing;
      end loop;
    end if;

    -- c) invoice_closing — fatura aberta fechando em breve
    if enabled_invoice_closing then
      for inv in select i.*, c.name as card_name, c.is_closing_date_dynamic, c.closing_days_buffer, c.closing_day
                 from public.invoices i join public.credit_cards c on c.id = i.credit_card_id and c.card_type <> 'benefit'
                 where i.workspace_id = ws.id and i.status = 'open' and not c.archived
      loop
        if inv.is_closing_date_dynamic then
          v_closing_date := inv.due_date - (coalesce(inv.closing_days_buffer, 10) || ' days')::interval;
        else
          begin
            v_closing_date := make_date(inv.year, inv.month, inv.closing_day);
          exception when others then
            v_closing_date := (date_trunc('month', make_date(inv.year, inv.month, 1)) + interval '1 month' - interval '1 day')::date;
          end;
        end if;
        v_days_until := v_closing_date - current_date;
        if v_days_until >= 0 and v_days_until = any(lead_days_invoice_closing) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'invoice_closing', 'invoice', inv.id, 'closing_minus_' || v_days_until,
                  inv.card_name || ' fecha em ' || v_days_until || ' dia(s)',
                  'Fechamento em ' || to_char(v_closing_date, 'DD/MM/YYYY'), 'info',
                  jsonb_build_object('closing_date', v_closing_date, 'card_name', inv.card_name, 'invoice_id', inv.id, 'credit_card_id', inv.credit_card_id))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- d) subscription_upcoming — assinatura ativa cobrando em breve
    if enabled_subscription_upcoming then
      for sub in select * from public.subscriptions where workspace_id = ws.id and active = true loop
        v_days_until := sub.next_due_date - current_date;
        if v_days_until >= 0 and v_days_until = any(lead_days_subscription) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'subscription_upcoming', 'subscription', sub.id, 'upcoming_minus_' || v_days_until,
                  sub.name || ' cobra em ' || v_days_until || ' dia(s)', 'Valor: ' || sub.amount, 'info',
                  jsonb_build_object('amount', sub.amount, 'next_due_date', sub.next_due_date, 'name', sub.name))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- e) subscription_alert — sem categoria, ou preço mudou desde a última cobrança
    if enabled_subscription_alert then
      for sub in select * from public.subscriptions where workspace_id = ws.id and active = true loop
        if sub.category_id is null then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'subscription_alert', 'subscription', sub.id, 'uncategorized',
                  sub.name || ' sem categoria', 'Categorize pra aparecer certo nos relatórios', 'warning',
                  jsonb_build_object('name', sub.name))
          on conflict do nothing;
        end if;

        select amount, id into v_last_tx_amount, v_last_tx_id
          from public.transactions where subscription_id = sub.id order by date desc limit 1;
        if v_last_tx_id is not null and v_last_tx_amount is distinct from sub.amount then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'subscription_alert', 'subscription', sub.id, 'price_changed_' || v_last_tx_id,
                  sub.name || ' mudou de valor', 'Última cobrança: ' || v_last_tx_amount || ', valor atual: ' || sub.amount, 'warning',
                  jsonb_build_object('name', sub.name, 'old_amount', v_last_tx_amount, 'new_amount', sub.amount))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- f) budget_warning
    if enabled_budget_warning then
      for budget_row in select * from public.get_budget_status_for_date(ws.id, now())
                        where type = 'category' and amount_limit > 0
      loop
        v_pct := (budget_row.current_spent / budget_row.amount_limit) * 100;
        if v_pct >= threshold_budget then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'budget_warning', 'budget', budget_row.budget_id, 'threshold_' || budget_row.period_start::date,
                  budget_row.name || ' passou de ' || threshold_budget || '%', round(v_pct) || '% usado', 'warning',
                  jsonb_build_object('pct', round(v_pct), 'name', budget_row.name))
          on conflict do nothing;
        end if;
        if v_pct >= 100 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'budget_warning', 'budget', budget_row.budget_id, 'exceeded_' || budget_row.period_start::date,
                  budget_row.name || ' estourou o orçamento', round(v_pct) || '% usado', 'critical',
                  jsonb_build_object('pct', round(v_pct), 'name', budget_row.name))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- g) card_limit_warning
    if enabled_card_limit_warning then
      for card in select c.*, i.id as invoice_id, i.total_amount, i.month as inv_month, i.year as inv_year
                  from public.credit_cards c join public.invoices i on i.credit_card_id = c.id and i.status = 'open'
                  where c.workspace_id = ws.id and not c.archived and c.limit_amount > 0
      loop
        v_pct := (card.total_amount / card.limit_amount) * 100;
        if v_pct >= threshold_card then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'card_limit_warning', 'credit_card', card.id, 'threshold_' || card.inv_year || '_' || card.inv_month,
                  card.name || ' passou de ' || threshold_card || '% do limite', round(v_pct) || '% usado', 'warning',
                  jsonb_build_object('pct', round(v_pct), 'card_name', card.name))
          on conflict do nothing;
        end if;
        if v_pct >= 100 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'card_limit_warning', 'credit_card', card.id, 'exceeded_' || card.inv_year || '_' || card.inv_month,
                  card.name || ' estourou o limite', round(v_pct) || '% usado', 'critical',
                  jsonb_build_object('pct', round(v_pct), 'card_name', card.name))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- h) account_low_balance
    -- Só com valor mínimo definido (> 0): o padrão 0 duplicava cashflow_negative.
    if enabled_account_low_balance and threshold_account > 0 then
      for acc_balance in select * from public.get_balances_for_month(now(), ws.id) loop
        if acc_balance.saldo_atual < threshold_account then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'account_low_balance', 'account', acc_balance.account_id, 'below_' || to_char(current_date, 'IYYY-IW'),
                  'Saldo baixo', 'Saldo atual: ' || acc_balance.saldo_atual, 'critical',
                  jsonb_build_object('balance', acc_balance.saldo_atual))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- i) transaction_pending_stale
    if enabled_transaction_pending_stale then
      for tx in select * from public.transactions
                where workspace_id = ws.id and done = false and date < (current_date - stale_days)
      loop
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (ws.id, 'transaction_pending_stale', 'transaction', tx.id, 'stale',
                coalesce(tx.merchant_name, 'Sem descrição') || ' — pendente há mais de ' || stale_days || ' dias',
                'R$ ' || replace(to_char(tx.amount, 'FM999999990.00'), '.', ',') || ' · ' || to_char(tx.date, 'DD/MM/YYYY'),
                'info',
                jsonb_build_object('amount', tx.amount, 'merchant_name', tx.merchant_name, 'date', tx.date, 'type', tx.type, 'credit_card_id', tx.credit_card_id))
        on conflict do nothing;
      end loop;
    end if;

    -- j) transaction_anomaly
    if enabled_transaction_anomaly then
      for tx in select * from public.transactions
                where workspace_id = ws.id and type = 'expense' and category_id is not null
                  and created_at >= now() - interval '1 day'
      loop
        select avg(amount), count(*) into v_avg, v_sample_count
          from public.transactions
          where category_id = tx.category_id and workspace_id = ws.id and type = 'expense' and id <> tx.id;
        if v_sample_count >= anomaly_min_samples and v_avg > 0 and tx.amount > v_avg * anomaly_multiplier then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'transaction_anomaly', 'transaction', tx.id, 'anomaly',
                  'Gasto acima do normal', coalesce(tx.merchant_name, 'Sem descrição') || ' — ' || tx.amount || ' (média: ' || round(v_avg, 2) || ')', 'warning',
                  jsonb_build_object('amount', tx.amount, 'average', round(v_avg, 2), 'merchant_name', tx.merchant_name, 'type', tx.type, 'credit_card_id', tx.credit_card_id))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- k) goal_achieved
    if enabled_goal_achieved then
      for goal_row in select * from public.goals where workspace_id = ws.id loop
        if goal_row.mode = 'account' and goal_row.account_id is not null then
          select saldo_atual into v_current from public.get_balances_for_month(now(), ws.id)
            where account_id = goal_row.account_id;
          v_current := coalesce(v_current, 0);
        else
          select coalesce(goal_row.initial_balance, 0) + coalesce(sum(case when is_withdrawal then -amount else amount end), 0)
            into v_current from public.goal_deposits where goal_id = goal_row.id;
        end if;
        if goal_row.target_amount > 0 and v_current >= goal_row.target_amount then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'goal_achieved', 'goal', goal_row.id, 'achieved',
                  goal_row.name || ' foi atingido!', 'Valor alvo alcançado', 'success',
                  jsonb_build_object('name', goal_row.name, 'target_amount', goal_row.target_amount))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- l) goal_deadline
    if enabled_goal_deadline then
      for goal_row in select * from public.goals where workspace_id = ws.id and target_date is not null loop
        v_days_until := goal_row.target_date - current_date;
        if v_days_until >= 0 and v_days_until = any(lead_days_goal) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'goal_deadline', 'goal', goal_row.id, 'deadline_minus_' || v_days_until,
                  goal_row.name || ' — prazo em ' || v_days_until || ' dia(s)', 'Confira se está no caminho certo', 'warning',
                  jsonb_build_object('name', goal_row.name, 'target_date', goal_row.target_date))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- m) estoque_expiring — lote vencendo em breve ou já vencido. Relacionado
    -- ao LOTE (não ao item — 2 lotes do mesmo item podem vencer em datas
    -- diferentes), item_id vai no metadata pra montar o link de navegação.
    -- Reusa get_expiring_items (mesma RPC da tela Avisos) em vez de duplicar
    -- a query, mesmo motivo de budget_warning reusar get_budget_status_for_date.
    if enabled_estoque_expiring then
      for lote_row in select * from public.get_expiring_items(ws.id, 30) loop
        v_days_until := lote_row.days_until;
        if v_days_until >= 0 and v_days_until = any(lead_days_estoque) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'estoque_expiring', 'estoque_lote', lote_row.lote_id, 'expiring_minus_' || v_days_until,
                  lote_row.item_name || ' vence em ' || v_days_until || ' dia(s)',
                  lote_row.quantity || ' un · vencimento ' || to_char(lote_row.expiration_date, 'DD/MM/YYYY'),
                  case when v_days_until <= 1 then 'warning' else 'info' end,
                  jsonb_build_object('item_id', lote_row.item_id, 'item_name', lote_row.item_name, 'brand', lote_row.brand, 'expiration_date', lote_row.expiration_date))
          on conflict do nothing;
        elsif v_days_until < 0 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'estoque_expiring', 'estoque_lote', lote_row.lote_id, 'expired',
                  lote_row.item_name || ' — lote vencido',
                  lote_row.quantity || ' un · venceu em ' || to_char(lote_row.expiration_date, 'DD/MM/YYYY'),
                  'critical',
                  jsonb_build_object('item_id', lote_row.item_id, 'item_name', lote_row.item_name, 'brand', lote_row.brand, 'expiration_date', lote_row.expiration_date))
          on conflict do nothing;
        end if;
      end loop;
    end if;

    -- n) estoque_low_stock — soma de lotes abaixo do min_quantity do item.
    -- Reavisa 1x/semana enquanto persistir, mesmo padrão de account_low_balance.
    if enabled_estoque_low_stock then
      for low_stock_row in select * from public.get_low_stock_items(ws.id) loop
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (ws.id, 'estoque_low_stock', 'estoque_item', low_stock_row.item_id, 'low_' || to_char(current_date, 'IYYY-IW'),
                low_stock_row.item_name || ' com estoque baixo',
                low_stock_row.current_quantity || ' de ' || low_stock_row.min_quantity || ' mínimo', 'warning',
                jsonb_build_object('item_name', low_stock_row.item_name, 'brand', low_stock_row.brand, 'current_quantity', low_stock_row.current_quantity, 'min_quantity', low_stock_row.min_quantity))
        on conflict do nothing;
      end loop;
    end if;

  end loop;
end;
$function$
;
