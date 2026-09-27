-- Sugestão de orçamento por categoria a partir do histórico.
--
-- Janela: os p_months meses COMPLETOS antes do mês de p_ref (mês corrente
-- fica de fora — ainda está pela metade). Mês sem gasto conta como 0.
-- Mesma regra do orçamento (budget_current_spent): só category_id exato, sem
-- somar subcategorias no pai, só despesas. Aqui entram conta E cartão — o
-- histórico real da família; ao criar o orçamento, o front vincula os cartões
-- usados (credit_card_ids) em budget_credit_cards, senão o gasto no cartão
-- não contaria.
--
-- Valor sugerido: mediana mensal (p75 se o gasto está subindo), arredondado
-- pra cima em múltiplos de 10 (múltiplos de 50 a partir de R$ 100).
-- Só categorias com gasto em pelo menos 3 dos meses e mediana >= R$ 30 —
-- abaixo disso orçamento vira ruído. reason_hint é o motivo em texto fixo;
-- a edge function suggest-budgets pode reescrevê-lo com IA (sem mudar número).
create or replace function public.suggest_budgets(
  p_workspace_id uuid,
  p_months int default 6,
  p_ref timestamptz default now()
)
returns table (
  category_id uuid,
  category_name text,
  icon_slug text,
  color text,
  months_with_spend int,
  avg_amount numeric,
  median_amount numeric,
  p75_amount numeric,
  last_month_amount numeric,
  trend text,
  suggested_limit numeric,
  existing_budget_id uuid,
  existing_limit numeric,
  credit_card_ids uuid[],
  reason_hint text
)
language sql
stable
security invoker
set search_path to 'public'
as $$
  with params as (
    select
      greatest(least(coalesce(p_months, 6), 24), 3) as n_months,
      date_trunc('month', p_ref) as current_month
  ),
  months as (
    select generate_series(
      (select current_month - make_interval(months => n_months) from params),
      (select current_month - interval '1 month' from params),
      interval '1 month'
    ) as month
  ),
  cats as (
    select c.id, c.name, c.icon_slug, c.color
    from public.categories_resolved c
    where c.workspace_id = p_workspace_id
      and c.type in ('expense', 'both')
      and c.system_key is null
      and not c.is_hidden
      and c.name <> 'Pagamento Cartão'
  ),
  tx as (
    select t.category_id, date_trunc('month', t.date) as month, t.amount, t.credit_card_id
    from public.transactions t
    join cats on cats.id = t.category_id
    where t.workspace_id = p_workspace_id
      and t.type = 'expense'
      and t.date >= (select min(month) from months)
      and t.date < (select current_month from params)
  ),
  monthly as (
    select cats.id as category_id, m.month, coalesce(sum(tx.amount), 0) as total
    from cats
    cross join months m
    left join tx on tx.category_id = cats.id and tx.month = m.month
    group by cats.id, m.month
  ),
  stats as (
    select
      mo.category_id,
      count(*) filter (where mo.total > 0)::int as months_with_spend,
      round(avg(mo.total), 2) as avg_amount,
      round((percentile_cont(0.5) within group (order by mo.total))::numeric, 2) as median_amount,
      round((percentile_cont(0.75) within group (order by mo.total))::numeric, 2) as p75_amount,
      round(coalesce(sum(mo.total) filter (where mo.month = (select current_month - interval '1 month' from params)), 0), 2) as last_month_amount,
      avg(mo.total) filter (where mo.month >= (select current_month - interval '3 months' from params)) as recent_avg,
      avg(mo.total) filter (where mo.month < (select current_month - interval '3 months' from params)
                              and mo.month >= (select current_month - interval '6 months' from params)) as previous_avg
    from monthly mo
    group by mo.category_id
  ),
  shaped as (
    select
      s.*,
      case
        when coalesce(s.previous_avg, 0) = 0 then 'flat'
        when s.recent_avg >= s.previous_avg * 1.15 then 'up'
        when s.recent_avg <= s.previous_avg * 0.85 then 'down'
        else 'flat'
      end as trend
    from stats s
    where s.months_with_spend >= 3
      and s.median_amount >= 30
  ),
  suggested as (
    select
      sh.*,
      case
        when base >= 100 then ceil(base / 50) * 50
        else ceil(base / 10) * 10
      end as suggested_limit
    from (
      select sh0.*, case when sh0.trend = 'up' then sh0.p75_amount else sh0.median_amount end as base
      from shaped sh0
    ) sh
  )
  select
    su.category_id,
    cats.name,
    cats.icon_slug,
    cats.color,
    su.months_with_spend,
    su.avg_amount,
    su.median_amount,
    su.p75_amount,
    su.last_month_amount,
    su.trend,
    su.suggested_limit,
    b.id,
    b.amount_limit,
    coalesce((select array_agg(distinct tx.credit_card_id) from tx where tx.category_id = su.category_id and tx.credit_card_id is not null), '{}'),
    format(
      'Mediana de R$ %s por mês nos últimos %s meses (gasto em %s deles)%s.',
      translate(to_char(su.median_amount, 'FM999,999,990.00'), ',.', '.,'),
      (select n_months from params),
      su.months_with_spend,
      case su.trend
        when 'up' then ', subindo nos últimos 3 meses — sugestão usa o valor mais alto (p75)'
        when 'down' then ', caindo nos últimos 3 meses'
        else ', gasto estável'
      end
    )
  from suggested su
  join cats on cats.id = su.category_id
  left join public.budgets b
    on b.workspace_id = p_workspace_id and b.category_id = su.category_id and b.period = 'monthly'
  order by su.suggested_limit desc, cats.name
$$;

grant execute on function public.suggest_budgets(uuid, int, timestamptz) to authenticated, service_role;
