-- Gastos fixos: classificação confirmada pelo usuário, relatório mensal e
-- detecção de candidatos.
--
-- - fixed_expense_items: o que o usuário (ou a IA, via MCP) confirmou ou
--   descartou. Uma linha por (fonte, referência); itens manuais usam
--   source = 'manual' e uma referência gerada.
-- - fixed_expense_reports: um relatório por mês. O cron grava com
--   generated_by = 'cron'; um relatório gravado pelo MCP (IA externa) tem
--   prioridade e não é sobrescrito pelo cron.
-- - get_fixed_expense_candidates: junta assinaturas, recorrências fixas,
--   parcelas, A pagar e lojas que se repetem, com o estado de cada um.
-- - Cron mensal (dia 2, 07:00 de Brasília) chama a edge function
--   fixed-expenses-report pelo mesmo segredo do telegram-digest.

-- ─── Tabelas ────────────────────────────────────────────────────────────────

create table public.fixed_expense_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source text not null,
  source_ref text not null,
  label text not null,
  kind text not null,
  category_id uuid references public.categories(id) on delete set null,
  expected_amount numeric(12,2),
  ends_on date,
  status text not null,
  decided_by text not null default 'user',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fixed_expense_items_source_check check (source in ('subscription', 'recurrence', 'installment', 'payable', 'merchant', 'manual')),
  constraint fixed_expense_items_kind_check check (kind in ('fixed', 'term')),
  constraint fixed_expense_items_status_check check (status in ('confirmed', 'dismissed')),
  constraint fixed_expense_items_decided_by_check check (decided_by in ('user', 'ai', 'mcp')),
  constraint fixed_expense_items_amount_check check (expected_amount is null or expected_amount >= 0),
  constraint fixed_expense_items_label_check check (btrim(label) <> ''),
  constraint fixed_expense_items_unique unique (workspace_id, source, source_ref)
);
create index idx_fixed_expense_items_workspace on public.fixed_expense_items (workspace_id, status);

create table public.fixed_expense_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  month date not null,
  generated_by text not null,
  model text,
  items jsonb not null default '[]'::jsonb,
  to_confirm jsonb not null default '[]'::jsonb,
  totals jsonb not null default '{}'::jsonb,
  timeline jsonb not null default '[]'::jsonb,
  changes jsonb,
  summary_md text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fixed_expense_reports_month_check check (extract(day from month) = 1),
  constraint fixed_expense_reports_generated_by_check check (generated_by in ('cron', 'user', 'mcp')),
  constraint fixed_expense_reports_unique unique (workspace_id, month)
);

alter table public.fixed_expense_items enable row level security;
alter table public.fixed_expense_reports enable row level security;

create policy fixed_expense_items_member_read on public.fixed_expense_items for select using (public.is_workspace_member(workspace_id));
create policy fixed_expense_items_finance_insert on public.fixed_expense_items for insert with check (public.can_write_finance(workspace_id));
create policy fixed_expense_items_finance_update on public.fixed_expense_items for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy fixed_expense_items_finance_delete on public.fixed_expense_items for delete using (public.can_write_finance(workspace_id));

-- Relatório: membros leem; gravação só pela edge function / MCP (service role).
create policy fixed_expense_reports_member_read on public.fixed_expense_reports for select using (public.is_workspace_member(workspace_id));

-- ─── Candidatos ─────────────────────────────────────────────────────────────
-- Janela: os 6 meses fechados antes do mês de p_ref_date. Valores mensais.
--   subscription  assinatura ativa (anual/semanal convertidas para mês)
--   recurrence    recorrência fixa ativa de despesa
--   installment   parcelamento com parcela no mês de referência ou depois
--   payable       A pagar aberto com item vencendo no mês de referência ou depois
--   merchant      loja + categoria em >= 3 dos 6 meses e >= 2 dos últimos 3,
--                 até 2 lançamentos por mês, média >= R$ 20, fora de
--                 lançamentos já ligados a assinatura/recorrência/parcela e de
--                 lojas com o nome de uma assinatura ativa
-- Cada linha traz o estado salvo em fixed_expense_items (confirmed,
-- dismissed ou null = a confirmar) e os ajustes do usuário.
-- security invoker: no browser vale o RLS; nas edge functions, o service role.
create or replace function public.get_fixed_expense_candidates(
  p_workspace_id uuid,
  p_ref_date date default (now() at time zone 'America/Sao_Paulo')::date
)
returns table (
  source text,
  source_ref text,
  label text,
  kind text,
  category_id uuid,
  category_name text,
  current_amount numeric,
  avg_amount numeric,
  months_seen integer,
  ends_on date,
  account_id uuid,
  credit_card_id uuid,
  series jsonb,
  item_id uuid,
  status text,
  expected_amount numeric,
  item_label text,
  item_kind text,
  item_ends_on date,
  decided_by text,
  notes text
)
language sql
stable
security invoker
set search_path to 'public'
as $$
  with p as (
    select date_trunc('month', p_ref_date)::date as m0
  ),
  win as (
    select (p.m0 - interval '6 months')::date as w_start, (p.m0 - interval '3 months')::date as w_last3, p.m0 from p
  ),
  -- Lançamentos de despesa da janela, em data de Brasília.
  tx as (
    select t.amount,
           date_trunc('month', t.date at time zone 'America/Sao_Paulo')::date as m,
           public.normalize_merchant_key(t.merchant_name) as mk,
           t.merchant_name, t.category_id, t.account_id, t.credit_card_id,
           t.subscription_id, t.recurrence_id, t.installment_group_id,
           t.date
    from public.transactions t
    cross join win
    left join public.categories c on c.id = t.category_id
    where t.workspace_id = p_workspace_id
      and t.type = 'expense'
      and coalesce(c.system_key, '') not in ('card_payment', 'credit_card_out', 'transfer_out', 'balance_adjust_out')
      and (t.date at time zone 'America/Sao_Paulo')::date >= win.w_start
      and (t.date at time zone 'America/Sao_Paulo')::date < win.m0
  ),
  -- Média mensal dos lançamentos ligados a assinatura/recorrência.
  linked as (
    select coalesce(subscription_id::text, recurrence_id::text) as ref,
           round(sum(amount) / count(distinct m), 2) as avg_amount,
           count(distinct m)::int as months_seen
    from tx
    where installment_group_id is null and (subscription_id is not null or recurrence_id is not null)
    group by 1
  ),
  subs as (
    select 'subscription'::text as source, s.id::text as source_ref, s.name as label, 'fixed'::text as kind,
           s.category_id,
           round(case s.frequency when 'yearly' then s.amount / 12 when 'weekly' then s.amount * 52 / 12 else s.amount end, 2) as current_amount,
           s.account_id, s.credit_card_id, null::date as ends_on, null::jsonb as series
    from public.subscriptions s
    where s.workspace_id = p_workspace_id and s.active
  ),
  recs as (
    select 'recurrence'::text as source, r.id::text as source_ref,
           coalesce(nullif(btrim(r.merchant_name), ''), 'Despesa recorrente') as label, 'fixed'::text as kind,
           r.category_id,
           round(case r.period when 'yearly' then r.amount / 12 when 'semiannual' then r.amount / 6
                               when 'quarterly' then r.amount / 3 when 'weekly' then r.amount * 52 / 12
                               when 'biweekly' then r.amount * 26 / 12 else r.amount end, 2) as current_amount,
           r.account_id, r.credit_card_id, null::date as ends_on, null::jsonb as series
    from public.recurrences r
    where r.workspace_id = p_workspace_id and r.kind = 'fixed' and r.active and r.type = 'expense'
  ),
  -- Parcelamentos com parcela a partir do mês de referência (todas as datas,
  -- não só a janela): fim = mês da última parcela.
  inst as (
    select 'installment'::text, t.installment_group_id::text,
           max(t.merchant_name) || ' (' || max(t.installment_total) || 'x)', 'term'::text,
           (array_agg(t.category_id order by t.installment_number desc))[1],
           (array_agg(t.amount order by t.installment_number desc))[1],
           (array_agg(t.account_id order by t.installment_number desc))[1],
           (array_agg(t.credit_card_id order by t.installment_number desc))[1],
           date_trunc('month', max(t.date at time zone 'America/Sao_Paulo'))::date,
           null::jsonb
    from public.transactions t
    cross join win
    where t.workspace_id = p_workspace_id
      and t.type = 'expense'
      and t.installment_group_id is not null
      and coalesce(t.installment_total, 1) > 1
    group by t.installment_group_id, win.m0
    having max((t.date at time zone 'America/Sao_Paulo')::date) >= win.m0
  ),
  -- A pagar aberto: valor = próximo item a partir do mês de referência.
  pays as (
    select 'payable'::text, pb.id::text,
           pb.creditor || coalesce(' · ' || nullif(btrim(pb.description), ''), ''), 'term'::text,
           pb.category_id,
           (array_agg(i.amount order by i.due_date) filter (where i.due_date >= win.m0))[1],
           pb.payment_account_id, null::uuid,
           date_trunc('month', max(i.due_date))::date,
           null::jsonb
    from public.payables pb
    cross join win
    join public.payable_items i on i.payable_id = pb.id
    where pb.workspace_id = p_workspace_id and pb.closed_at is null and i.due_date is not null
    group by pb.id, win.m0
    having max(i.due_date) >= win.m0
  ),
  -- Lojas que se repetem (lançamentos soltos).
  bym as (
    select mk, category_id, m, sum(amount) as total, count(*) as n,
           (array_agg(merchant_name order by date desc))[1] as last_name,
           (array_agg(account_id order by date desc))[1] as last_account,
           (array_agg(credit_card_id order by date desc))[1] as last_card
    from tx
    where mk <> '' and installment_group_id is null and subscription_id is null and recurrence_id is null
    group by mk, category_id, m
  ),
  merch_agg as (
    select b.mk, b.category_id,
           count(*)::int as months6,
           count(*) filter (where b.m >= win.w_last3)::int as months3,
           sum(b.n)::numeric / count(*) as per_month,
           round(avg(b.total), 2) as avg_amount,
           (array_agg(b.total order by b.m desc))[1] as current_amount,
           (array_agg(b.last_name order by b.m desc))[1] as label,
           (array_agg(b.last_account order by b.m desc))[1] as account_id,
           (array_agg(b.last_card order by b.m desc))[1] as credit_card_id,
           jsonb_object_agg(to_char(b.m, 'YYYY-MM'), round(b.total, 2)) as series
    from bym b
    cross join win
    group by b.mk, b.category_id, win.w_last3
  ),
  merch as (
    select 'merchant'::text, x.mk || '|' || coalesce(x.category_id::text, '-'), x.label, 'fixed'::text,
           x.category_id, x.current_amount, x.account_id, x.credit_card_id, null::date, x.series,
           x.avg_amount, x.months6
    from merch_agg x
    where x.months6 >= 3 and x.months3 >= 2 and x.per_month <= 2 and x.avg_amount >= 20
      and not exists (
        select 1 from public.subscriptions s
        where s.workspace_id = p_workspace_id and s.active and public.normalize_merchant_key(s.name) = x.mk
      )
  ),
  detected as (
    select s.*, l.avg_amount, l.months_seen from subs s left join linked l on l.ref = s.source_ref
    union all
    select r.*, l.avg_amount, l.months_seen from recs r left join linked l on l.ref = r.source_ref
    union all
    select i.*, null::numeric, null::int from inst i
    union all
    select pa.*, null::numeric, null::int from pays pa
    union all
    select * from merch
  ),
  -- Itens manuais confirmados entram mesmo sem fonte detectada.
  manual as (
    select f.source, f.source_ref, f.label, f.kind, f.category_id, f.expected_amount as current_amount,
           null::uuid as account_id, null::uuid as credit_card_id, f.ends_on, null::jsonb as series,
           null::numeric as avg_amount, null::int as months_seen
    from public.fixed_expense_items f
    where f.workspace_id = p_workspace_id and f.source = 'manual'
  )
  select d.source, d.source_ref, d.label, d.kind, d.category_id, c.name,
         d.current_amount, coalesce(d.avg_amount, d.current_amount), d.months_seen, d.ends_on,
         d.account_id, d.credit_card_id, d.series,
         f.id, f.status, f.expected_amount, f.label, f.kind, f.ends_on, f.decided_by, f.notes
  from (select * from detected union all select * from manual) d
  left join public.fixed_expense_items f
    on f.workspace_id = p_workspace_id and f.source = d.source and f.source_ref = d.source_ref
  left join public.categories c on c.id = coalesce(f.category_id, d.category_id)
  order by coalesce(f.expected_amount, d.current_amount) desc nulls last;
$$;
revoke execute on function public.get_fixed_expense_candidates(uuid, date) from public, anon;
grant execute on function public.get_fixed_expense_candidates(uuid, date) to authenticated, service_role;

-- ─── Notificação ────────────────────────────────────────────────────────────

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'invoice_closing', 'invoice_due', 'invoice_paid', 'subscription_upcoming', 'subscription_alert',
  'budget_warning', 'card_limit_warning', 'account_low_balance', 'transaction_pending_stale',
  'transaction_anomaly', 'goal_achieved', 'goal_deadline', 'estoque_expiring', 'estoque_low_stock',
  'event_reminder', 'agenda_daily', 'cashflow_negative', 'calendar_sync_error', 'receivable_overdue',
  'payable_due', 'fixed_expenses_report'
]::text[]));

-- ─── Cron mensal ────────────────────────────────────────────────────────────
-- Mesmo endereço e segredo do telegram-digest (Vault), trocando o nome da
-- function. Sem os segredos (ambiente local), não faz nada.
create or replace function public.trigger_fixed_expenses_report() returns void
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_secret text;
  v_notify_url text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'telegram_notify_webhook_secret';
  select decrypted_secret into v_notify_url from vault.decrypted_secrets where name = 'telegram_notify_url';

  if v_secret is null or v_notify_url is null then
    return;
  end if;
  if position('telegram-notify' in v_notify_url) = 0 then
    raise warning 'telegram_notify_url não termina em telegram-notify; relatório de gastos fixos não gerado';
    return;
  end if;

  perform net.http_post(
    url := replace(v_notify_url, 'telegram-notify', 'fixed-expenses-report'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Content-Type', 'application/json'
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 150000
  );
end;
$$;
revoke execute on function public.trigger_fixed_expenses_report() from public, anon, authenticated;

-- Dia 2, 10:00 UTC = 07:00 de Brasília: o mês anterior já fechou e as faturas
-- que fecham no dia 1 já estão no banco.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'fixed-expenses-report') then
    perform cron.unschedule('fixed-expenses-report');
  end if;
  perform cron.schedule('fixed-expenses-report', '0 10 2 * *', 'select public.trigger_fixed_expenses_report()');
end;
$$;
