-- Pré-requisito da tela de Orçamentos: precisa calcular status de um orçamento
-- pra uma data de referência arbitrária (seletor de mês) e listar as
-- transações que compõem a soma (botão "ver lançamentos"). Hoje
-- budget_current_spent/budget_effective_limit só existem pra "agora"
-- (budget_period_start/end já aceitam p_ref, essas duas não).

drop view if exists "public"."budget_status";

drop function if exists "public"."budget_current_spent"(uuid);
create or replace function "public"."budget_current_spent"("p_budget_id" uuid, "p_ref" timestamptz default now()) returns numeric
    language plpgsql stable
    set search_path to 'public'
    as $$
declare
  b record;
  v_cat_type text;
  v_tx_type text;
  v_sum numeric;
begin
  select * into b from public.budgets where id = p_budget_id;
  if not found then
    return 0;
  end if;

  if b.category_id is not null then
    select type into v_cat_type from public.categories where id = b.category_id;
    v_tx_type := case when v_cat_type = 'income' then 'income' else 'expense' end;

    with recursive category_tree as (
      select id from public.categories where id = b.category_id
      union all
      select c.id from public.categories c join category_tree ct on c.parent_id = ct.id
    )
    select coalesce(sum(t.amount), 0) into v_sum
    from public.transactions t
    where t.workspace_id = b.workspace_id
      and t.category_id in (select id from category_tree)
      and t.type = v_tx_type
      and (
        t.account_id is not null
        or t.credit_card_id in (select bcc.credit_card_id from public.budget_credit_cards bcc where bcc.budget_id = b.id)
      )
      and t.date >= public.budget_period_start(b.period, p_ref)
      and t.date < public.budget_period_end(b.period, p_ref);

    return coalesce(v_sum, 0);
  elsif b.tag_id is not null then
    select coalesce(sum(t.amount), 0) into v_sum
    from public.transactions t
    join public.transaction_tags tt on tt.transaction_id = t.id
    where tt.tag_id = b.tag_id
      and t.workspace_id = b.workspace_id
      and t.type = 'expense'
      and (
        t.account_id is not null
        or t.credit_card_id in (select bcc.credit_card_id from public.budget_credit_cards bcc where bcc.budget_id = b.id)
      )
      and t.date >= public.budget_period_start(b.period, p_ref)
      and t.date < public.budget_period_end(b.period, p_ref);

    return coalesce(v_sum, 0);
  end if;

  return 0;
end;
$$;

drop function if exists "public"."budget_effective_limit"(uuid);
create or replace function "public"."budget_effective_limit"("p_budget_id" uuid, "p_ref" timestamptz default now()) returns numeric
    language plpgsql stable
    set search_path to 'public'
    as $$
declare
  b record;
begin
  select * into b from public.budgets where id = p_budget_id;
  if not found then
    return 0;
  end if;

  if b.income_budget_id is not null and b.percentage_of_income is not null then
    return public.budget_current_spent(b.income_budget_id, p_ref) * (b.percentage_of_income / 100.0);
  end if;

  return coalesce(b.amount_limit, 0);
end;
$$;

-- Recria a view (dropada acima) chamando as functions com 1 argumento — resolve
-- pro overload de 2 argumentos usando o default p_ref := now(). Mesmas colunas.
create view "public"."budget_status" with (security_invoker = true) as
 select b.id as budget_id,
    b.workspace_id,
    coalesce(c.name, tg.name) as name,
    coalesce(b.icon_slug, c.icon_slug, tg.name) as icon,
    coalesce(b.color, c.color, tg.color) as color,
        case
            when b.category_id is not null then 'category'
            else 'tag'
        end as type,
    public.budget_effective_limit(b.id) as amount_limit,
    b.percentage_of_income,
    b.income_budget_id,
    public.budget_current_spent(b.id) as current_spent
   from ((public.budgets b
     left join public.categories c on b.category_id = c.id)
     left join public.tags tg on b.tag_id = tg.id);

-- RPC parametrizada por data — usada pelo seletor de mês da tela de orçamentos.
-- Inclui category_type (pra saber se é receita/despesa mesmo quando tag-based
-- não tem type) e period_start/period_end (evita call por card só pra "início").
create or replace function "public"."get_budget_status_for_date"("filter_workspace_id" uuid, "p_ref" timestamptz default now()) returns table(
    "budget_id" uuid, "workspace_id" uuid, "name" text, "icon" text, "color" text,
    "type" text, "category_type" text, "amount_limit" numeric, "percentage_of_income" numeric,
    "income_budget_id" uuid, "current_spent" numeric, "period" text,
    "period_start" timestamptz, "period_end" timestamptz
)
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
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
    left join public.categories c on b.category_id = c.id
    left join public.tags tg on b.tag_id = tg.id
  where b.workspace_id = filter_workspace_id;
end;
$$;

-- Lista as transações que compõem a soma de um orçamento no período de
-- referência — mesmo filtro de budget_current_spent, mas devolve as linhas
-- em vez do total. Alimenta o botão "Ver lançamentos".
create or replace function "public"."get_budget_transactions"("p_budget_id" uuid, "p_ref" timestamptz default now()) returns table(
    "id" uuid, "date" timestamptz, "merchant_name" text, "amount" numeric, "type" text,
    "account_id" uuid, "credit_card_id" uuid, "category_id" uuid
)
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
declare
  b record;
  v_cat_type text;
  v_tx_type text;
begin
  select * into b from public.budgets bud where bud.id = p_budget_id;
  if not found then
    raise exception 'Orçamento não encontrado';
  end if;

  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(b.workspace_id) then
    raise exception 'Access denied';
  end if;

  if b.category_id is not null then
    select cc0.type into v_cat_type from public.categories cc0 where cc0.id = b.category_id;
    v_tx_type := case when v_cat_type = 'income' then 'income' else 'expense' end;

    return query
    with recursive category_tree as (
      select cc.id as cat_id from public.categories cc where cc.id = b.category_id
      union all
      select c2.id as cat_id from public.categories c2 join category_tree ct on c2.parent_id = ct.cat_id
    )
    select t.id, t.date, t.merchant_name, t.amount, t.type, t.account_id, t.credit_card_id, t.category_id
    from public.transactions t
    where t.workspace_id = b.workspace_id
      and t.category_id in (select cat_id from category_tree)
      and t.type = v_tx_type
      and (
        t.account_id is not null
        or t.credit_card_id in (select bcc.credit_card_id from public.budget_credit_cards bcc where bcc.budget_id = b.id)
      )
      and t.date >= public.budget_period_start(b.period, p_ref)
      and t.date < public.budget_period_end(b.period, p_ref)
    order by t.date desc;
  elsif b.tag_id is not null then
    return query
    select t.id, t.date, t.merchant_name, t.amount, t.type, t.account_id, t.credit_card_id, t.category_id
    from public.transactions t
    join public.transaction_tags tt on tt.transaction_id = t.id
    where tt.tag_id = b.tag_id
      and t.workspace_id = b.workspace_id
      and t.type = 'expense'
      and (
        t.account_id is not null
        or t.credit_card_id in (select bcc.credit_card_id from public.budget_credit_cards bcc where bcc.budget_id = b.id)
      )
      and t.date >= public.budget_period_start(b.period, p_ref)
      and t.date < public.budget_period_end(b.period, p_ref)
    order by t.date desc;
  end if;
end;
$$;
