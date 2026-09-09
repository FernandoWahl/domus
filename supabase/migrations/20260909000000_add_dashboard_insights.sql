-- Insights do Dashboard: nada de cron/calendário fixo. Um insight só existe
-- quando o dado justifica (desvio de gasto por categoria, transação fora do
-- padrão) — a tabela funciona como "já mostrei isso" (fingerprint único por
-- workspace) pra nunca repetir o mesmo fato. Frequência é 100% orgânica:
-- pode gerar vários numa semana movimentada ou nenhum em duas semanas paradas.

create table "public"."insights" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "fingerprint" text not null,
    "kind" text not null,
    "text" text not null,
    "metrics" jsonb,
    "created_at" timestamptz default now() not null,
    "dismissed_at" timestamptz,
    primary key ("id"),
    unique ("workspace_id", "fingerprint")
);

alter table "public"."insights" add constraint "insights_workspace_id_fkey"
  foreign key ("workspace_id") references "public"."workspaces"("id") on delete cascade;

create index "idx_insights_workspace_id" on "public"."insights" using btree ("workspace_id");

alter table "public"."insights" enable row level security;

-- Só leitura e dismiss pro usuário comum — inserir é papel da edge function
-- (service role), que já filtra fingerprint duplicado antes de gravar.
create policy "Users view insights of their workspace" on "public"."insights" for select using (
  exists (
    select 1 from public.workspace_members
    where workspace_members.workspace_id = insights.workspace_id and workspace_members.user_id = (select auth.uid())
  )
);

create policy "Users dismiss insights of their workspace" on "public"."insights" for update using (
  exists (
    select 1 from public.workspace_members
    where workspace_members.workspace_id = insights.workspace_id and workspace_members.user_id = (select auth.uid())
  )
);

-- Detecta fatos novos (ainda sem fingerprint gravado) a partir de regras
-- puramente SQL — a IA (chamada depois, na edge function) só reescreve
-- "insight_text_hint" num tom mais natural, nunca calcula número nenhum.
create or replace function "public"."detect_dashboard_insight_candidates"("p_workspace_id" uuid)
returns table("fingerprint" text, "kind" text, "insight_text_hint" text, "metrics" jsonb)
language sql
stable
set search_path to 'public'
as $$
  with recent as (
    select t.category_id, sum(t.amount) as total
    from public.transactions t
    where t.workspace_id = p_workspace_id
      and t.type = 'expense'
      and t.category_id is not null
      -- exclui a categoria mecânica de pagamento de fatura (ver comentário
      -- em large_tx_baseline mais abaixo) — sempre "desvia", não é sinal útil.
      and t.category_id not in (select id from public.categories where name = 'Pagamento Cartão')
      and t.date >= now() - interval '7 days'
    group by t.category_id
  ),
  baseline as (
    select w.category_id, avg(w.weekly_total) as avg_total
    from (
      select t.category_id, date_trunc('week', t.date) as wk, sum(t.amount) as weekly_total
      from public.transactions t
      where t.workspace_id = p_workspace_id
        and t.type = 'expense'
        and t.category_id is not null
        and t.date >= now() - interval '35 days'
        and t.date < now() - interval '7 days'
      group by t.category_id, date_trunc('week', t.date)
    ) w
    group by w.category_id
  ),
  category_deviation as (
    select
      'cat:' || r.category_id || ':' || to_char(now(), 'IYYY-IW') as fingerprint,
      'category_deviation' as kind,
      c.name as category_name,
      r.total as current_total,
      b.avg_total as average_total,
      case when r.total > b.avg_total then 'up' else 'down' end as direction,
      round(((r.total - b.avg_total) / b.avg_total * 100)::numeric, 0) as pct_change
    from recent r
    join baseline b on b.category_id = r.category_id
    join public.categories c on c.id = r.category_id
    -- baseline mínimo de R$50/semana e desvio de pelo menos 30% — evita
    -- ruído em categoria de gasto pequeno/irregular.
    where b.avg_total >= 50
      and abs(r.total - b.avg_total) / b.avg_total >= 0.3
  ),
  large_tx_baseline as (
    select category_id, avg(amount) as avg_amount
    from public.transactions
    where workspace_id = p_workspace_id and type = 'expense' and category_id is not null
      and date >= now() - interval '90 days'
      -- exclui a categoria mecânica de pagamento de fatura (perna expense do
      -- lançamento de two-leg invoice payment) — não é gasto discricionário
      -- do usuário, é lavagem contábil entre conta e cartão.
      and category_id not in (select id from public.categories where name = 'Pagamento Cartão')
    group by category_id
    having count(*) >= 3
  ),
  large_transaction as (
    select
      'tx:' || t.id as fingerprint,
      'large_transaction' as kind,
      t.merchant_name,
      c.name as category_name,
      t.amount,
      b.avg_amount,
      t.date
    from public.transactions t
    join large_tx_baseline b on b.category_id = t.category_id
    left join public.categories c on c.id = t.category_id
    where t.workspace_id = p_workspace_id
      and t.type = 'expense'
      and t.date >= now() - interval '7 days'
      and t.amount >= b.avg_amount * 2.5
  )
  select
    cd.fingerprint, cd.kind,
    format(
      'Categoria %s: gasto de R$ %s nos últimos 7 dias, %s%% %s média semanal (R$ %s).',
      cd.category_name, to_char(cd.current_total, 'FM999999990.00'), abs(cd.pct_change),
      case when cd.direction = 'up' then 'acima da' else 'abaixo da' end, to_char(cd.average_total, 'FM999999990.00')
    ) as insight_text_hint,
    jsonb_build_object(
      'category_name', cd.category_name, 'current', cd.current_total,
      'average', cd.average_total, 'direction', cd.direction, 'pct_change', cd.pct_change
    ) as metrics
  from category_deviation cd
  where not exists (select 1 from public.insights i where i.workspace_id = p_workspace_id and i.fingerprint = cd.fingerprint)

  union all

  select
    lt.fingerprint, lt.kind,
    format(
      'Gasto de R$ %s em %s (%s) nos últimos 7 dias, bem acima da média de R$ %s por compra nessa categoria.',
      to_char(lt.amount, 'FM999999990.00'), coalesce(lt.merchant_name, 'uma transação'),
      coalesce(lt.category_name, 'sem categoria'), to_char(lt.avg_amount, 'FM999999990.00')
    ) as insight_text_hint,
    jsonb_build_object(
      'merchant_name', lt.merchant_name, 'category_name', lt.category_name,
      'amount', lt.amount, 'avg_amount', lt.avg_amount, 'date', lt.date
    ) as metrics
  from large_transaction lt
  where not exists (select 1 from public.insights i where i.workspace_id = p_workspace_id and i.fingerprint = lt.fingerprint)

  limit 5;
$$;
