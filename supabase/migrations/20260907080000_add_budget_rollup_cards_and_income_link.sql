-- Cobre 3 lacunas identificadas em budgets/budget_status:
--   1. Orçamento numa categoria-raiz não somava subcategorias (só match exato).
--   2. Não dava pra incluir cartões de crédito no orçamento (por padrão só conta).
--   3. `percentage_of_income` existia mas era um número solto, sem vínculo a um
--      orçamento de receita nem cálculo nenhum.
-- Achado extra: current_spent sempre somava type='expense', então orçamento numa
-- categoria de receita sempre dava 0 — agora soma o tipo certo por categoria.

create table "public"."budget_credit_cards" (
    "budget_id" uuid not null references public.budgets(id) on delete cascade,
    "credit_card_id" uuid not null references public.credit_cards(id) on delete cascade,
    primary key ("budget_id", "credit_card_id")
);

alter table "public"."budget_credit_cards" enable row level security;

create policy "Users manage budget_credit_cards in their workspace"
on "public"."budget_credit_cards"
using (
  exists (
    select 1 from public.budgets b
    where b.id = budget_credit_cards.budget_id
    and public.is_workspace_member(b.workspace_id)
  )
);

-- Orçamento de despesa pode, em vez de valor fixo, usar um percentual sobre o
-- "realizado" de um orçamento de receita já cadastrado.
alter table "public"."budgets" add column "income_budget_id" uuid references public.budgets(id) on delete set null;
alter table "public"."budgets" alter column "amount_limit" drop not null;

alter table "public"."budgets" add constraint "budget_limit_mode_check" check (
  (income_budget_id is null and amount_limit is not null)
  or (income_budget_id is not null and percentage_of_income is not null)
);

alter table "public"."budgets" add constraint "budget_income_not_self" check (income_budget_id is distinct from id);

create or replace function "public"."validate_budget_income_link"() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
declare
  ref_budget record;
  ref_type text;
begin
  if new.income_budget_id is null then
    return new;
  end if;

  select b.workspace_id, coalesce(c.type, 'expense') as cat_type
    into ref_budget
    from public.budgets b
    left join public.categories c on c.id = b.category_id
    where b.id = new.income_budget_id;

  if not found then
    raise exception 'income_budget_id inválido: orçamento não encontrado';
  end if;

  if ref_budget.workspace_id <> new.workspace_id then
    raise exception 'income_budget_id deve ser um orçamento do mesmo workspace';
  end if;

  if ref_budget.cat_type not in ('income', 'both') then
    raise exception 'income_budget_id deve apontar pra um orçamento de categoria de receita (income/both)';
  end if;

  return new;
end;
$$;

drop trigger if exists "trg_validate_budget_income_link" on "public"."budgets";
create trigger "trg_validate_budget_income_link"
  before insert or update on "public"."budgets"
  for each row execute function "public"."validate_budget_income_link"();

-- Soma o gasto/recebimento do orçamento no período corrente: categoria-raiz soma
-- as descendentes (mesmo padrão recursivo de monthly_category_spending), tipo de
-- transação segue o type da categoria (income soma income, resto soma expense),
-- despesa de conta sempre entra, despesa de cartão só entra se o cartão estiver
-- em budget_credit_cards pra esse orçamento.
create or replace function "public"."budget_current_spent"("p_budget_id" uuid) returns numeric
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
        or t.credit_card_id in (select credit_card_id from public.budget_credit_cards where budget_id = b.id)
      )
      and t.date >= public.budget_period_start(b.period)
      and t.date < public.budget_period_end(b.period);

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
        or t.credit_card_id in (select credit_card_id from public.budget_credit_cards where budget_id = b.id)
      )
      and t.date >= public.budget_period_start(b.period)
      and t.date < public.budget_period_end(b.period);

    return coalesce(v_sum, 0);
  end if;

  return 0;
end;
$$;

-- Limite efetivo: fixo (amount_limit) ou percentual sobre o realizado do
-- orçamento de receita referenciado.
create or replace function "public"."budget_effective_limit"("p_budget_id" uuid) returns numeric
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
    return public.budget_current_spent(b.income_budget_id) * (b.percentage_of_income / 100.0);
  end if;

  return coalesce(b.amount_limit, 0);
end;
$$;

drop view if exists "public"."budget_status";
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
