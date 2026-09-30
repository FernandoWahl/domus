-- Alerta de mês no vermelho: projeção dia a dia do SALDO SOMADO de todas as
-- contas (fora as "fora dos totais"). Uma conta isolada negativa não é
-- alerta — vira só aviso "entre contas" (account_warnings).
--
-- Saldo de hoje (efetivados) + pendentes das contas pela data de vencimento
-- + faturas não pagas pelo vencimento. Pendente vencido e fatura atrasada
-- entram hoje. Pendente em "Pagamento Cartão" fica de fora (a fatura já
-- conta). Aviso: notificação cashflow_negative quando o primeiro dia
-- negativo está a até N dias (lead_days, padrão 3) — sino, Telegram e push.

create or replace function "public"."_cashflow_projection"(p_workspace_id uuid, p_days integer default 45)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  with params as (
    select public.local_today() as today, public.local_today() + greatest(p_days, 1) as last_day
  ),
  acc as (
    select a.id, a.name
    from public.accounts a
    where a.workspace_id = p_workspace_id and not coalesce(a.exclude_from_totals, false)
  ),
  start_bal as (
    select a.id,
           coalesce(sum(public.transaction_balance_effect(t.type, t.amount, t.fees)) filter (where t.done), 0) as bal
    from acc a left join public.transactions t on t.account_id = a.id
    group by a.id
  ),
  events as (
    select greatest(coalesce(t.due_date, (t.date at time zone 'UTC')::date), p.today) as d,
           t.account_id,
           coalesce(nullif(btrim(t.merchant_name), ''), 'Lançamento') as name,
           public.transaction_balance_effect(t.type, t.amount, t.fees) as eff,
           case when t.type = 'transfer' then 'transfer' else 'transaction' end as kind,
           t.id as ref_id
    from public.transactions t
    join acc a on a.id = t.account_id
    cross join params p
    left join public.categories c on c.id = t.category_id
    where not t.done
      and coalesce(t.due_date, (t.date at time zone 'UTC')::date) <= p.last_day
      and coalesce(c.name, '') <> 'Pagamento Cartão'
    union all
    select greatest(i.due_date, p.today),
           cc.default_payment_account_id,
           'Fatura ' || cc.name,
           -i.total_amount,
           'invoice',
           i.id
    from public.invoices i
    join public.credit_cards cc on cc.id = i.credit_card_id
    cross join params p
    where cc.workspace_id = p_workspace_id
      and not coalesce(cc.archived, false)
      and coalesce(cc.card_type, 'standard') <> 'benefit'
      and i.status <> 'paid'
      and i.total_amount > 0.005
      and i.due_date <= p.last_day
  ),
  days as (
    select gs::date as d from params p, generate_series(p.today, p.last_day, interval '1 day') gs
  ),
  total as (
    select dd.d,
           round((select coalesce(sum(bal), 0) from start_bal)
                 + coalesce((select sum(e.eff) from events e where e.d <= dd.d), 0), 2) as bal
    from days dd
  ),
  neg as (
    select min(d) as first_neg from total where bal < -0.005
  ),
  neg_end as (
    select (select min(t.d) from total t, neg n where n.first_neg is not null and t.d > n.first_neg and t.bal >= -0.005) - 1 as last_neg
  ),
  lowest as (
    select d, bal from total order by bal asc, d asc limit 1
  ),
  per_account as (
    select a.id, a.name, dd.d,
           round(sb.bal + coalesce((select sum(e.eff) from events e where e.account_id = a.id and e.d <= dd.d), 0), 2) as bal
    from acc a join start_bal sb on sb.id = a.id cross join days dd
  ),
  account_warn as (
    select distinct on (id) id, name, d, bal
    from per_account
    where bal < -0.005
    order by id, bal asc, d asc
  )
  select jsonb_build_object(
    'today', (select today from params),
    'last_day', (select last_day from params),
    'start_balance', (select round(coalesce(sum(bal), 0), 2) from start_bal),
    'final_balance', (select bal from total order by d desc limit 1),
    'min', (select jsonb_build_object('date', d, 'balance', bal) from lowest),
    'negative_from', (select first_neg from neg),
    'negative_to', (select case when n.first_neg is null then null else coalesce(ne.last_neg, (select last_day from params)) end from neg n, neg_end ne),
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', d, 'balance', bal) order by d) from total), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('date', e.d, 'name', e.name, 'amount', round(e.eff, 2), 'kind', e.kind, 'account', a.name, 'ref_id', e.ref_id) order by e.d, e.eff)
                        from events e left join acc a on a.id = e.account_id), '[]'::jsonb),
    'account_warnings', coalesce((select jsonb_agg(jsonb_build_object('account_id', id, 'account', name, 'date', d, 'balance', bal) order by d) from account_warn), '[]'::jsonb)
  )
$$;

revoke all on function public._cashflow_projection(uuid, integer) from public, anon, authenticated;

create or replace function "public"."get_cashflow_projection"(p_workspace_id uuid, p_days integer default 45)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  return public._cashflow_projection(p_workspace_id, p_days);
end;
$$;

grant execute on function public.get_cashflow_projection(uuid, integer) to authenticated;

-- Tipo novo de notificação.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'invoice_closing', 'invoice_due', 'invoice_paid', 'subscription_upcoming', 'subscription_alert',
  'budget_warning', 'card_limit_warning', 'account_low_balance', 'transaction_pending_stale',
  'transaction_anomaly', 'goal_achieved', 'goal_deadline', 'estoque_expiring', 'estoque_low_stock',
  'event_reminder', 'agenda_daily', 'cashflow_negative'
]));

create or replace function "public"."format_brl"(p_value numeric)
returns text
language sql
immutable
as $$
  select case when p_value < 0 then '−' else '' end || 'R$ ' ||
         replace(replace(replace(to_char(abs(round(p_value, 2)), 'FM999,999,999,990.00'), ',', '#'), '.', ','), '#', '.')
$$;

-- Uma notificação por período negativo (milestone = primeiro dia negativo).
create or replace function "public"."generate_cashflow_alerts"()
returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  ws record;
  v_enabled boolean;
  v_lead integer;
  v_proj jsonb;
  v_from date;
  v_to date;
  v_min_date date;
  v_min numeric;
  v_count integer := 0;
  v_rows integer;
begin
  for ws in select id from public.workspaces loop
    select coalesce(bool_or(enabled), true),
           coalesce(max((select max(x::int) from jsonb_array_elements_text(config -> 'lead_days') x)), 3)
      into v_enabled, v_lead
    from public.notification_settings
    where workspace_id = ws.id and type = 'cashflow_negative';
    if not v_enabled then continue; end if;

    begin
      v_proj := public._cashflow_projection(ws.id, 45);
    exception when others then
      raise warning 'Projeção de %: %', ws.id, sqlerrm;
      continue;
    end;

    v_from := (v_proj ->> 'negative_from')::date;
    if v_from is null or v_from - public.local_today() > v_lead then continue; end if;
    v_to := (v_proj ->> 'negative_to')::date;
    v_min_date := (v_proj -> 'min' ->> 'date')::date;
    v_min := (v_proj -> 'min' ->> 'balance')::numeric;

    insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
    values (
      ws.id, 'cashflow_negative', 'workspace', ws.id, 'neg:' || v_from,
      'Saldo das contas fica negativo em ' || to_char(v_from, 'DD/MM'),
      'Somando todas as contas, chega a ' || public.format_brl(v_min) || ' em ' || to_char(v_min_date, 'DD/MM')
        || case when v_to is not null and v_to > v_from then ' e fica negativo até ' || to_char(v_to, 'DD/MM') else '' end
        || '. Veja o Início para o que causa e como evitar.',
      'warning',
      jsonb_build_object('negative_from', v_from, 'negative_to', v_to, 'min_date', v_min_date, 'min_balance', v_min)
    )
    on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$$;

-- 06:20 UTC = 03:20 de Brasília (depois do effectuate-due-transactions e das recorrências).
select cron.schedule('generate-cashflow-alerts', '20 6 * * *', 'select public.generate_cashflow_alerts();');
