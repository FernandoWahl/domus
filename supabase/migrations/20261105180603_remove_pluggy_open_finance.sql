-- Remove a integração Open Finance (Pluggy) por completo.
--
-- A integração não é mais usada: nenhum cartão, conta ou lançamento está
-- vinculado a ela (colunas pluggy_* todas nulas) e o feed do banco
-- (bank_feed_entries) não tem nada pendente nem vinculado a lançamento.
-- "A conferir" passa a ser só as notificações do celular (bank_notifications),
-- que não dependem de nada daqui.
--
-- Sai:
--   * tabelas pluggy_items, pluggy_accounts, pluggy_credentials,
--     pluggy_webhook_events, bank_feed_entries e app_feature_flags (criada só
--     pra flag 'pluggy');
--   * colunas pluggy_* em accounts, credit_cards, invoices e transactions;
--   * RPCs bank_feed_*, get_bank_feed_counts, refresh_bank_feed_suggestions,
--     get_pluggy_webhook_status, can_write_pluggy, pluggy_enabled,
--     validate_pluggy_account_link;
--   * tipo de notificação 'bank_feed_review' (bloco no generate_review_alerts
--     e valor no check de notifications.type);
--   * origem 'open_finance' no check de transactions.source.

-- 1. Arredondamento de dinheiro listava colunas pluggy_* como argumento.
drop trigger if exists trg_round_money on public.accounts;
create trigger trg_round_money before insert or update on public.accounts
  for each row execute function public.round_money_columns('balance', 'overdraft_limit');

drop trigger if exists trg_round_money on public.credit_cards;
create trigger trg_round_money before insert or update on public.credit_cards
  for each row execute function public.round_money_columns('limit_amount');

-- 2. Tabelas (policies, triggers e FKs delas saem junto).
drop table if exists public.bank_feed_entries;
drop table if exists public.pluggy_webhook_events;
drop table if exists public.pluggy_accounts;
drop table if exists public.pluggy_credentials;

alter table public.accounts
  drop column if exists pluggy_item_id,
  drop column if exists pluggy_account_id,
  drop column if exists pluggy_synced_balance,
  drop column if exists pluggy_last_synced_at;

alter table public.credit_cards
  drop column if exists pluggy_item_id,
  drop column if exists pluggy_account_id,
  drop column if exists pluggy_synced_balance,
  drop column if exists pluggy_available_credit_limit,
  drop column if exists pluggy_balance_close_date,
  drop column if exists pluggy_balance_due_date,
  drop column if exists pluggy_last_synced_at;

alter table public.invoices drop column if exists pluggy_bill_id;
alter table public.transactions drop column if exists pluggy_transaction_id;

drop table if exists public.pluggy_items;
drop table if exists public.app_feature_flags;

-- 3. Funções (todas as assinaturas de cada nome).
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'bank_feed_bulk', 'bank_feed_import', 'bank_feed_link', 'bank_feed_set_status',
        'get_bank_feed_counts', 'refresh_bank_feed_suggestions', 'get_pluggy_webhook_status',
        'can_write_pluggy', 'pluggy_enabled', 'validate_pluggy_account_link'
      )
  loop
    execute format('drop function if exists %s', r.sig);
  end loop;
end $$;

-- 4. Origem 'open_finance' de lançamento (nenhum lançamento usa).
alter table public.transactions drop constraint if exists transactions_source_check;
alter table public.transactions add constraint transactions_source_check check (source = any (array[
  'manual', 'import', 'cato', 'subscription', 'system', 'mcp'
]::text[]));

-- 5. Notificação 'bank_feed_review' (resumo diário do feed do banco).
delete from public.notifications where type = 'bank_feed_review';
delete from public.notification_settings where type = 'bank_feed_review';

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'invoice_closing', 'invoice_due', 'invoice_paid', 'subscription_upcoming', 'subscription_alert',
  'budget_warning', 'card_limit_warning', 'account_low_balance', 'transaction_pending_stale',
  'transaction_anomaly', 'goal_achieved', 'goal_deadline', 'estoque_expiring', 'estoque_low_stock',
  'event_reminder', 'agenda_daily', 'cashflow_negative', 'calendar_sync_error', 'receivable_overdue',
  'payable_due'
]::text[]));

create or replace function public.generate_review_alerts()
returns integer
language plpgsql
set search_path to 'public'
as $function$
declare
  ws record;
  rv record;
  v_today date := public.local_today();
  v_received numeric;
  v_last record;
  v_overdue_count integer;
  v_lead integer[];
  pi record;
  v_days integer;
  v_open numeric;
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

    if public.notification_type_enabled(ws.id, 'payable_due') then
      select coalesce(array_agg(distinct d) filter (where enabled), array[3, 1]) into v_lead
        from public.notification_settings, unnest(
          case when (config -> 'lead_days') is not null
               then array(select jsonb_array_elements_text(config -> 'lead_days')::int)
               else array[3, 1] end
        ) d
        where workspace_id = ws.id and type = 'payable_due';

      for pi in select i.id, i.payable_id, i.description, i.amount, i.due_date, p.creditor,
                       coalesce((select sum(pp.amount) from public.payable_payments pp where pp.payable_item_id = i.id), 0) as paid
                from public.payable_items i
                join public.payables p on p.id = i.payable_id
                where i.workspace_id = ws.id and p.closed_at is null
      loop
        v_open := pi.amount - pi.paid;
        continue when v_open <= 0.005;
        v_days := pi.due_date - v_today;

        if v_days >= 0 and v_days = any(v_lead) then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (
            ws.id, 'payable_due', 'payable_item', pi.id, 'due_minus_' || v_days,
            pi.creditor || coalesce(' · ' || nullif(btrim(pi.description), ''), '')
              || case when v_days = 0 then ' vence hoje' else ' vence em ' || v_days || ' dia(s)' end,
            public.format_brl(v_open) || ' · vencimento ' || to_char(pi.due_date, 'DD/MM/YYYY'),
            case when v_days <= 1 then 'warning' else 'info' end,
            jsonb_build_object('payable_id', pi.payable_id, 'amount', v_open, 'due_date', pi.due_date, 'creditor', pi.creditor)
          )
          on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
        elsif v_days < 0 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (
            ws.id, 'payable_due', 'payable_item', pi.id, 'overdue',
            pi.creditor || coalesce(' · ' || nullif(btrim(pi.description), ''), '') || ' — venceu',
            public.format_brl(v_open) || ' em aberto · venceu em ' || to_char(pi.due_date, 'DD/MM/YYYY'),
            'critical',
            jsonb_build_object('payable_id', pi.payable_id, 'amount', v_open, 'due_date', pi.due_date, 'creditor', pi.creditor)
          )
          on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
        else
          continue;
        end if;
        get diagnostics v_rows = row_count;
        v_count := v_count + v_rows;
      end loop;
    end if;

  end loop;
  return v_count;
end;
$function$;
