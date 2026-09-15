-- Migration: Remove o rollup de subcategorias no gasto por categoria.
-- Motivo: gasto registrado numa subcategoria (ex: "Restaurante") deve contar
-- só nela — nunca na categoria pai (ex: "Alimentação") no ranking, lista ou orçamento.

drop materialized view if exists "public"."monthly_category_spending" cascade;

create materialized view "public"."monthly_category_spending" as
select
    t.category_id,
    t.workspace_id,
    (date_trunc('month', t.date))::date as month,
    sum(t.amount) as total_amount
from public.transactions t
where t.category_id is not null
group by t.category_id, t.workspace_id, (date_trunc('month', t.date))
with data;

create unique index "monthly_category_spending_category_workspace_month_idx"
    on "public"."monthly_category_spending" using btree ("category_id", "workspace_id", "month");

create or replace function "public"."get_monthly_category_spending"("p_workspace_id" uuid, "p_month" date)
returns table("category_id" uuid, "total_amount" numeric)
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
    if (select auth.role()) <> 'service_role' and not public.is_member_of(p_workspace_id) then
        raise exception 'Access denied';
    end if;

    return query
    select
        mcs.category_id,
        mcs.total_amount
    from
        public.monthly_category_spending mcs
    where
        mcs.workspace_id = p_workspace_id
        and mcs.month = p_month;
end;
$$;

create or replace function "public"."refresh_monthly_category_spending"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  refresh materialized view concurrently public.monthly_category_spending;
  return null;
end;
$$;

drop trigger if exists "trg_refresh_monthly_category_spending" on "public"."transactions";

create trigger "trg_refresh_monthly_category_spending"
    after insert or update or delete on "public"."transactions"
    for each statement
    execute function "public"."refresh_monthly_category_spending"();

-- Orçamentos: mesma regra — só transações com category_id exatamente igual ao do orçamento.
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

    select coalesce(sum(t.amount), 0) into v_sum
    from public.transactions t
    where t.workspace_id = b.workspace_id
      and t.category_id = b.category_id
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
    select t.id, t.date, t.merchant_name, t.amount, t.type, t.account_id, t.credit_card_id, t.category_id
    from public.transactions t
    where t.workspace_id = b.workspace_id
      and t.category_id = b.category_id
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
