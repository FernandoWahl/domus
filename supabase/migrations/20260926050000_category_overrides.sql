-- Categorias padrão (globais, workspace_id null) personalizáveis por workspace.
--
-- Até aqui a RLS só deixava editar/excluir categoria do próprio workspace: a
-- global não podia ser renomeada, recolorida, receber instrução de IA nem ser
-- escondida. Em vez de copiar a global pra um id novo (e remapear transações,
-- orçamentos, assinaturas, recorrências, objetivos e itens), a personalização
-- fica POR CIMA: category_overrides guarda só o que o workspace mudou, e o id
-- continua o da global — histórico, relatórios e FKs não mudam. Restaurar o
-- padrão = apagar o override; "excluir" uma global = hidden_at (só some
-- daquele workspace).
--
-- Leitura: view categories_resolved (uma linha por workspace × categoria
-- visível, com o override aplicado) e relacionamento computado
-- category_resolved(<tabela>) pros embeds do PostgREST.

-- ---------------------------------------------------------------------------
-- 1. Categorias de sistema: reconhecidas pelo NOME no código (web, SQL,
--    functions) — nome travado e não podem ser ocultadas. system_key dá um
--    identificador estável pra quem quiser parar de depender do nome.
-- ---------------------------------------------------------------------------
alter table "public"."categories" add column "system_key" text;
create unique index "categories_system_key_key" on "public"."categories" ("system_key") where "system_key" is not null;

update public.categories c set system_key = k.system_key
from (values
  ('expense', null::text, 'Transferência', 'transfer_out'),
  ('income', null, 'Transferência', 'transfer_in'),
  ('expense', null, 'Ajuste de Saldo', 'balance_adjust_out'),
  ('income', null, 'Ajuste de Saldo', 'balance_adjust_in'),
  ('expense', null, 'Cartão de Crédito', 'credit_card_out'),
  ('income', null, 'Cartão de Crédito', 'credit_card_in'),
  ('expense', 'Cartão de Crédito', 'Pagamento Cartão', 'card_payment'),
  ('income', 'Cartão de Crédito', 'Pagamento Antecipado', 'card_prepayment'),
  ('income', 'Cartão de Crédito', 'Estorno', 'card_refund'),
  ('income', 'Cartão de Crédito', 'Crédito de Benefício', 'benefit_credit')
) as k(type, parent_name, name, system_key)
where c.workspace_id is null
  and c.type = k.type
  and c.name = k.name
  and (
    (k.parent_name is null and c.parent_id is null)
    or c.parent_id = (select p.id from public.categories p where p.workspace_id is null and p.parent_id is null and p.type = k.type and p.name = k.parent_name)
  );

-- ---------------------------------------------------------------------------
-- 2. Personalização por workspace
-- ---------------------------------------------------------------------------
create table "public"."category_overrides" (
  "id" uuid default gen_random_uuid() not null,
  "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
  "category_id" uuid not null references "public"."categories"("id") on delete cascade,
  -- null = usa o valor da categoria padrão
  "name" text,
  "color" text,
  "icon_slug" text,
  "is_essential" boolean,
  "ai_instructions" text,
  -- preenchido = categoria oculta neste workspace ("excluída")
  "hidden_at" timestamptz,
  "created_at" timestamptz not null default now(),
  "updated_at" timestamptz not null default now(),
  primary key ("id"),
  constraint "category_overrides_workspace_category_key" unique ("workspace_id", "category_id")
);
create index "idx_category_overrides_category_id" on "public"."category_overrides" using btree ("category_id");

alter table "public"."category_overrides" enable row level security;
create policy "category_overrides_workspace_access" on "public"."category_overrides" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

-- Só categoria padrão tem override (a própria do workspace se edita direto);
-- categoria de sistema não pode ser renomeada nem ocultada. Texto vazio vira
-- null (= volta a usar o padrão daquele campo).
create or replace function "public"."validate_category_override"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_category record;
begin
  select workspace_id, system_key into v_category from public.categories where id = NEW.category_id;
  if not found then
    raise exception 'Categoria não encontrada';
  end if;
  if v_category.workspace_id is not null then
    raise exception 'Só categorias padrão podem ser personalizadas — edite a categoria diretamente';
  end if;

  NEW.name := nullif(trim(NEW.name), '');
  NEW.ai_instructions := nullif(trim(NEW.ai_instructions), '');
  NEW.color := nullif(trim(NEW.color), '');
  NEW.icon_slug := nullif(trim(NEW.icon_slug), '');

  if v_category.system_key is not null and NEW.name is not null then
    raise exception 'Categoria de sistema não pode ser renomeada';
  end if;
  if v_category.system_key is not null and NEW.hidden_at is not null then
    raise exception 'Categoria de sistema não pode ser ocultada';
  end if;

  NEW.updated_at := now();
  return NEW;
end;
$$;

create trigger "trg_validate_category_override"
  before insert or update on "public"."category_overrides"
  for each row execute function "public"."validate_category_override"();

-- ---------------------------------------------------------------------------
-- 3. Leitura resolvida
-- ---------------------------------------------------------------------------
-- Base: categoria própria ou global × workspace visível, override aplicado.
-- security_invoker: RLS de categories/workspaces/category_overrides vale pra
-- quem consulta (usuário só vê os workspaces dele); service_role vê tudo e
-- sempre filtra por workspace_id.
create view "public"."categories_resolved_base" with (security_invoker = true) as
select
  c.id,
  w.id as workspace_id,
  c.workspace_id as owner_workspace_id,
  (c.workspace_id is null) as is_global,
  c.parent_id,
  c.type,
  c.system_key,
  c.description,
  coalesce(o.name, c.name) as name,
  coalesce(o.color, c.color) as own_color,
  coalesce(o.icon_slug, c.icon_slug) as icon_slug,
  coalesce(o.is_essential, c.is_essential) as is_essential,
  coalesce(o.ai_instructions, c.ai_instructions) as ai_instructions,
  (o.id is not null and (o.name is not null or o.color is not null or o.icon_slug is not null
    or o.is_essential is not null or o.ai_instructions is not null)) as is_customized,
  o.hidden_at
from public.categories c
join public.workspaces w on w.id = c.workspace_id or c.workspace_id is null
left join public.category_overrides o on o.category_id = c.id and o.workspace_id = w.id;

-- Final: subcategoria herda a cor (resolvida) do pai e fica oculta se o pai
-- estiver oculto. Hierarquia tem no máximo 2 níveis.
create view "public"."categories_resolved" with (security_invoker = true) as
select
  b.id,
  b.workspace_id,
  b.owner_workspace_id,
  b.is_global,
  b.parent_id,
  b.type,
  b.system_key,
  b.description,
  b.name,
  case when b.parent_id is null then b.own_color else coalesce(p.own_color, b.own_color) end as color,
  (b.parent_id is not null) as inherits_color,
  b.icon_slug,
  b.is_essential,
  b.ai_instructions,
  b.is_customized,
  (b.hidden_at is not null or p.hidden_at is not null) as is_hidden,
  coalesce(b.hidden_at, p.hidden_at) as hidden_at
from public.categories_resolved_base b
left join public.categories_resolved_base p on p.id = b.parent_id and p.workspace_id = b.workspace_id;

-- Relacionamento computado (PostgREST) pra embed — mesmo formato de antes:
--   select=*,categories:category_resolved(name,color)
-- Toda tabela com category_id tem workspace_id: a categoria vem resolvida
-- pro workspace da própria linha.
create or replace function "public"."category_resolved"(public.transactions) returns setof public.categories_resolved
  language sql stable rows 1 set search_path to 'public'
  as $$ select * from public.categories_resolved where id = $1.category_id and workspace_id = $1.workspace_id $$;
create or replace function "public"."category_resolved"(public.budgets) returns setof public.categories_resolved
  language sql stable rows 1 set search_path to 'public'
  as $$ select * from public.categories_resolved where id = $1.category_id and workspace_id = $1.workspace_id $$;
create or replace function "public"."category_resolved"(public.subscriptions) returns setof public.categories_resolved
  language sql stable rows 1 set search_path to 'public'
  as $$ select * from public.categories_resolved where id = $1.category_id and workspace_id = $1.workspace_id $$;
create or replace function "public"."category_resolved"(public.recurrences) returns setof public.categories_resolved
  language sql stable rows 1 set search_path to 'public'
  as $$ select * from public.categories_resolved where id = $1.category_id and workspace_id = $1.workspace_id $$;
create or replace function "public"."category_resolved"(public.goals) returns setof public.categories_resolved
  language sql stable rows 1 set search_path to 'public'
  as $$ select * from public.categories_resolved where id = $1.category_id and workspace_id = $1.workspace_id $$;
create or replace function "public"."category_resolved"(public.estoque_items) returns setof public.categories_resolved
  language sql stable rows 1 set search_path to 'public'
  as $$ select * from public.categories_resolved where id = $1.category_id and workspace_id = $1.workspace_id $$;

-- ---------------------------------------------------------------------------
-- 4. SQL que expõe nome/cor de categoria passa a usar a versão resolvida.
--    Filtros por nome de sistema ('Pagamento Cartão'...) continuam na tabela
--    base — nome de sistema é travado.
-- ---------------------------------------------------------------------------
create or replace view "public"."budget_status" with (security_invoker = true) as
 SELECT b.id AS budget_id,
    b.workspace_id,
    COALESCE(c.name, tg.name) AS name,
    COALESCE(b.icon_slug, c.icon_slug, tg.name) AS icon,
    COALESCE(b.color, c.color, tg.color) AS color,
        CASE
            WHEN (b.category_id IS NOT NULL) THEN 'category'::text
            ELSE 'tag'::text
        END AS type,
    budget_effective_limit(b.id) AS amount_limit,
    b.percentage_of_income,
    b.income_budget_id,
    budget_current_spent(b.id) AS current_spent
   FROM ((budgets b
     LEFT JOIN categories_resolved c ON ((b.category_id = c.id AND c.workspace_id = b.workspace_id)))
     LEFT JOIN tags tg ON ((b.tag_id = tg.id)));

CREATE OR REPLACE FUNCTION public.get_budget_status_for_date(filter_workspace_id uuid, p_ref timestamp with time zone DEFAULT now())
 RETURNS TABLE(budget_id uuid, workspace_id uuid, name text, icon text, color text, type text, category_type text, amount_limit numeric, percentage_of_income numeric, income_budget_id uuid, current_spent numeric, period text, period_start timestamp with time zone, period_end timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(filter_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  select
    b.id, b.workspace_id,
    coalesce(c.name, tg.name),
    coalesce(b.icon_slug, c.icon_slug, tg.name),
    coalesce(b.color, c.color, tg.color),
    case when b.category_id is not null then 'category' else 'tag' end,
    coalesce(c.type, 'expense'),
    public.budget_effective_limit(b.id, p_ref),
    b.percentage_of_income,
    b.income_budget_id,
    public.budget_current_spent(b.id, p_ref),
    b.period,
    public.budget_period_start(b.period, p_ref),
    public.budget_period_end(b.period, p_ref)
  from public.budgets b
    left join public.categories_resolved c on b.category_id = c.id and c.workspace_id = b.workspace_id
    left join public.tags tg on b.tag_id = tg.id
  where b.workspace_id = filter_workspace_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.detect_dashboard_insight_candidates(p_workspace_id uuid)
 RETURNS TABLE(fingerprint text, kind text, insight_text_hint text, metrics jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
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
    join public.categories_resolved c on c.id = r.category_id and c.workspace_id = p_workspace_id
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
    left join public.categories_resolved c on c.id = t.category_id and c.workspace_id = p_workspace_id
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
$function$;

CREATE OR REPLACE FUNCTION public.get_transaction_insight_context(p_transaction_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t record;
  v_category_name text;
  v_avg numeric;
  v_count int;
  v_diff_pct numeric;
  v_merchant_count int;
  v_month_total numeric;
  v_budget numeric;
  v_amount numeric;
  v_hint text;
begin
  select * into t from public.transactions where id = p_transaction_id;
  if t.id is null then
    raise exception 'Transação não encontrada';
  end if;
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(t.workspace_id) then
    raise exception 'Access denied';
  end if;

  v_amount := abs(t.amount) + abs(coalesce(t.fees, 0));
  select name into v_category_name from public.categories_resolved where id = t.category_id and workspace_id = t.workspace_id;

  if t.category_id is not null then
    select avg(abs(x.amount) + abs(coalesce(x.fees, 0))), count(*)
      into v_avg, v_count
    from public.transactions x
    where x.workspace_id = t.workspace_id and x.category_id = t.category_id
      and x.type = t.type and x.id <> t.id
      and x.date >= t.date - interval '90 days' and x.date <= t.date;

    select coalesce(sum(abs(x.amount) + abs(coalesce(x.fees, 0))), 0) into v_month_total
    from public.transactions x
    where x.workspace_id = t.workspace_id and x.category_id = t.category_id and x.type = t.type
      and date_trunc('month', x.date) = date_trunc('month', t.date);

    select amount_limit into v_budget
    from public.budgets b
    where b.workspace_id = t.workspace_id and b.category_id = t.category_id
    limit 1;
  end if;

  if t.merchant_name is not null then
    select count(*) into v_merchant_count
    from public.transactions x
    where x.workspace_id = t.workspace_id and x.id <> t.id
      and lower(x.merchant_name) = lower(t.merchant_name)
      and x.date >= t.date - interval '365 days';
  end if;

  if v_avg is not null and v_avg > 0 and v_count >= 2 then
    v_diff_pct := round((v_amount - v_avg) / v_avg * 100);
  end if;

  -- Texto de fallback (e base para a IA), já com os números certos.
  if t.type = 'transfer' then
    v_hint := 'Transferência entre contas — não entra nos gastos por categoria.';
  elsif t.category_id is null then
    v_hint := 'Sem categoria: categorize para comparar com seu histórico.';
  elsif v_diff_pct is not null then
    v_hint := format('%s em %s: %s%% %s da sua média de %s nos últimos 90 dias (%s lançamentos).',
      public.format_brl(v_amount), v_category_name, abs(v_diff_pct),
      case when v_diff_pct >= 0 then 'acima' else 'abaixo' end,
      public.format_brl(v_avg), v_count);
  else
    v_hint := format('Poucos lançamentos em %s nos últimos 90 dias para comparar.', v_category_name);
  end if;

  if v_merchant_count = 0 and t.type <> 'transfer' then
    v_hint := v_hint || format(' Primeira compra em "%s" no último ano.', t.merchant_name);
  end if;

  if v_budget is not null and v_budget > 0 then
    v_hint := v_hint || format(' No mês, %s soma %s (%s%% do orçamento de %s).',
      v_category_name, public.format_brl(v_month_total), round(v_month_total / v_budget * 100), public.format_brl(v_budget));
  end if;

  return jsonb_build_object(
    'workspace_id', t.workspace_id,
    'type', t.type,
    'merchant_name', t.merchant_name,
    'amount', v_amount,
    'category_name', v_category_name,
    'category_avg_90d', round(v_avg, 2),
    'category_count_90d', coalesce(v_count, 0),
    'diff_pct', v_diff_pct,
    'merchant_count_12m', v_merchant_count,
    'month_category_total', v_month_total,
    'budget_limit', v_budget,
    'hint', v_hint
  );
end;
$function$;
