-- Detecção automática de assinaturas a partir de cobranças que se repetem.
--
-- Candidata = mesmo estabelecimento (normalize_merchant_key, migration
-- 20260927030000) na mesma conta/cartão, cobrado em intervalo regular
-- (mensal, semanal ou anual) com valor estável e ainda ativo. Transações que
-- já são de assinatura, recorrência ou parcelamento ficam de fora.
--
-- Aceitar (accept_subscription_candidate) cria uma assinatura comum: o cron
-- process_subscriptions lança as próximas a partir de next_due_date, que por
-- isso é sempre a PRÓXIMA cobrança (>= hoje), nunca uma passada. As
-- transações antigas só ganham subscription_id (o trigger de origem age só no
-- INSERT, então source/category_source não mudam).

create table public.subscription_candidate_dismissals (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  merchant_key text not null,
  dismissed_by uuid default auth.uid(),
  dismissed_at timestamptz not null default now(),
  primary key (workspace_id, merchant_key)
);

alter table public.subscription_candidate_dismissals enable row level security;
create policy "subscription_candidate_dismissals_workspace_access" on public.subscription_candidate_dismissals for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

create or replace function public.detect_subscription_candidates(p_workspace_id uuid, p_today date default current_date)
returns table (
  merchant_key text,
  sample_name text,
  amount numeric,
  frequency text,
  day_of_month int,
  next_due_date date,
  account_id uuid,
  credit_card_id uuid,
  category_id uuid,
  occurrences int,
  first_date date,
  last_date date,
  transaction_ids uuid[],
  confidence text
)
language sql
stable
security invoker
set search_path to 'public'
as $$
  with base as (
    select
      t.id,
      public.normalize_merchant_key(t.merchant_name) as merchant_key,
      t.merchant_name,
      t.amount,
      t.date::date as day,
      t.date,
      t.account_id,
      t.credit_card_id,
      t.category_id
    from public.transactions t
    left join public.categories_resolved c on c.id = t.category_id and c.workspace_id = t.workspace_id
    where t.workspace_id = p_workspace_id
      and t.type = 'expense'
      and t.subscription_id is null
      and t.recurrence_id is null
      and coalesce(t.installment_total, 1) <= 1
      and c.system_key is null
      and t.date >= p_today - interval '13 months'
      and t.date < p_today + 1
  ),
  keyed as (
    select * from base where merchant_key <> ''
  ),
  -- Uma ocorrência por dia (duas linhas no mesmo dia = duplicata/estorno,
  -- não encurta o intervalo).
  daily as (
    select distinct on (k.merchant_key, k.account_id, k.credit_card_id, k.day)
      k.merchant_key, k.account_id, k.credit_card_id, k.day, k.amount, k.merchant_name
    from keyed k
    order by k.merchant_key, k.account_id, k.credit_card_id, k.day, k.amount desc
  ),
  gaps as (
    select
      d.*,
      d.day - lag(d.day) over w as gap,
      row_number() over (partition by d.merchant_key, d.account_id, d.credit_card_id order by d.day desc) as recency
    from daily d
    window w as (partition by d.merchant_key, d.account_id, d.credit_card_id order by d.day)
  ),
  stats as (
    select
      g.merchant_key, g.account_id, g.credit_card_id,
      count(*)::int as occurrences,
      min(g.day) as first_date,
      max(g.day) as last_date,
      percentile_cont(0.5) within group (order by g.gap) filter (where g.gap is not null) as median_gap,
      (array_agg(g.amount order by g.day desc))[1] as last_amount,
      (array_agg(g.merchant_name order by g.day desc))[1] as sample_name,
      percentile_cont(0.5) within group (order by g.amount) filter (where g.recency <= 3) as recent_median_amount,
      max(g.amount) filter (where g.recency <= 3) as recent_max,
      min(g.amount) filter (where g.recency <= 3) as recent_min,
      array_agg(g.gap) filter (where g.gap is not null) as gap_list
    from gaps g
    group by g.merchant_key, g.account_id, g.credit_card_id
  ),
  classified as (
    select
      s.*,
      case
        when s.median_gap between 26 and 35 and s.occurrences >= 3 then 'monthly'
        when s.median_gap between 6 and 8 and s.occurrences >= 4 then 'weekly'
        when s.median_gap between 350 and 380 and s.occurrences >= 2 then 'yearly'
      end as frequency
    from stats s
  ),
  scored as (
    select
      c.*,
      case c.frequency when 'monthly' then interval '1 month' when 'weekly' then interval '1 week' else interval '1 year' end as step,
      case c.frequency when 'monthly' then 30 when 'weekly' then 7 else 365 end as step_days,
      case c.frequency when 'monthly' then 5 when 'weekly' then 1 else 15 end as tolerance,
      (select count(*) from unnest(c.gap_list) gp
        where abs(gp - c.median_gap) <= case c.frequency when 'monthly' then 5 when 'weekly' then 1 else 15 end
      )::numeric / greatest(cardinality(c.gap_list), 1) as regular_share
    from classified c
    where c.frequency is not null
  ),
  candidates as (
    select sc.*
    from scored sc
    where sc.regular_share >= 0.7
      -- valor estável nas últimas 3 cobranças (reajuste antigo não atrapalha)
      and sc.recent_max - sc.recent_min <= greatest(sc.recent_median_amount * 0.10, 0.01)
      -- ainda cobrando: última há no máximo 1,5 período
      and p_today - sc.last_date <= ceil(sc.step_days * 1.5)
      and not exists (
        select 1 from public.subscription_candidate_dismissals dm
        where dm.workspace_id = p_workspace_id and dm.merchant_key = sc.merchant_key
      )
      and not exists (
        select 1 from public.subscriptions su
        where su.workspace_id = p_workspace_id
          and public.normalize_merchant_key(su.name) = sc.merchant_key
      )
  )
  select
    ca.merchant_key,
    ca.sample_name,
    ca.last_amount,
    ca.frequency,
    case when ca.frequency = 'monthly' then extract(day from ca.last_date)::int end,
    (select min(d)::date
       from generate_series(ca.last_date + ca.step, ca.last_date + ca.step * 60, ca.step) d
      where d >= p_today),
    ca.account_id,
    ca.credit_card_id,
    (select k.category_id from keyed k
      where k.merchant_key = ca.merchant_key
        and k.account_id is not distinct from ca.account_id
        and k.credit_card_id is not distinct from ca.credit_card_id
        and k.category_id is not null
      group by k.category_id order by count(*) desc, max(k.date) desc limit 1),
    ca.occurrences,
    ca.first_date,
    ca.last_date,
    (select array_agg(k.id order by k.date) from keyed k
      where k.merchant_key = ca.merchant_key
        and k.account_id is not distinct from ca.account_id
        and k.credit_card_id is not distinct from ca.credit_card_id),
    case when ca.occurrences >= 6 and ca.regular_share >= 0.9 then 'high' else 'medium' end
  from candidates ca
  order by ca.last_amount desc, ca.merchant_key
$$;

create or replace function public.accept_subscription_candidate(
  p_workspace_id uuid,
  p_name text,
  p_amount numeric,
  p_frequency text,
  p_next_due_date date,
  p_category_id uuid,
  p_account_id uuid,
  p_credit_card_id uuid,
  p_transaction_ids uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_id uuid;
  v_start date;
begin
  if coalesce(btrim(p_name), '') = '' then
    raise exception 'Nome da assinatura é obrigatório';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Valor da assinatura deve ser maior que zero';
  end if;
  if p_next_due_date is null or p_next_due_date < current_date then
    raise exception 'Próxima cobrança precisa ser hoje ou depois — senão o lançamento automático repete cobranças passadas';
  end if;

  select min(t.date)::date into v_start
  from public.transactions t
  where t.workspace_id = p_workspace_id and t.id = any(coalesce(p_transaction_ids, '{}'));

  insert into public.subscriptions (
    workspace_id, name, amount, account_id, credit_card_id, category_id,
    frequency, day_of_month, start_date, next_due_date, active
  ) values (
    p_workspace_id, btrim(p_name), p_amount, p_account_id, p_credit_card_id, p_category_id,
    p_frequency,
    case when p_frequency = 'monthly' then extract(day from p_next_due_date)::int end,
    coalesce(v_start, current_date), p_next_due_date, true
  )
  returning id into v_id;

  update public.transactions t
     set subscription_id = v_id
   where t.workspace_id = p_workspace_id
     and t.id = any(coalesce(p_transaction_ids, '{}'))
     and t.subscription_id is null;

  -- Chave sai da detecção mesmo se o usuário renomear a assinatura.
  insert into public.subscription_candidate_dismissals (workspace_id, merchant_key)
  select p_workspace_id, public.normalize_merchant_key(t.merchant_name)
    from public.transactions t
   where t.subscription_id = v_id
     and public.normalize_merchant_key(t.merchant_name) <> ''
  on conflict do nothing;

  return v_id;
end;
$$;

grant select, insert, delete on public.subscription_candidate_dismissals to authenticated;
grant all on public.subscription_candidate_dismissals to service_role;
grant execute on function public.detect_subscription_candidates(uuid, date) to authenticated, service_role;
grant execute on function public.accept_subscription_candidate(uuid, text, numeric, text, date, uuid, uuid, uuid, uuid[]) to authenticated, service_role;
