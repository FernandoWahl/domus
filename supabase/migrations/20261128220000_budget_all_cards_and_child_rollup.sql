-- Migration: orçamento conta qualquer cartão + soma subcategorias sem orçamento próprio.
--
-- 1. Cartões: antes, gasto no cartão só entrava no orçamento se o cartão
--    estivesse em budget_credit_cards (gasto em conta sempre entrava). Na
--    prática isso deixava compra fora do orçamento sem ninguém perceber
--    (ex.: cartão de benefício fora de "Restaurante", cartão novo fora de
--    todos). Agora conta + qualquer cartão entram sempre. A tabela
--    budget_credit_cards fica no banco, mas não é mais lida nem gravada.
--
-- 2. Subcategorias (revisa a regra da 20260915030000, só para orçamento):
--    o orçamento de uma categoria-pai soma também as filhas que NÃO têm
--    orçamento próprio. Filha com orçamento próprio continua contando só
--    nele — nada é contado em dois orçamentos.
--    Ex.: Saúde (orçada) soma Saúde + Consultas + Plano de Saúde + Outros;
--    Medicamentos e Academia têm orçamento próprio e ficam de fora.
--    Ranking/lista por categoria (monthly_category_spending) não muda.
--
-- Orçamento por tag: só perde o filtro de cartão.

-- Categorias que entram no orçamento: a própria + filhas diretas sem orçamento
-- próprio no mesmo workspace (qualquer período). A hierarquia tem 2 níveis.
create or replace function public.budget_category_ids(p_budget_id uuid)
returns setof uuid
language sql
stable
set search_path to 'public'
as $$
  select b.category_id
  from public.budgets b
  where b.id = p_budget_id and b.category_id is not null
  union
  select ch.id
  from public.budgets b
  join public.categories ch on ch.parent_id = b.category_id
  where b.id = p_budget_id
    and not exists (
      select 1 from public.budgets ob
      where ob.workspace_id = b.workspace_id
        and ob.category_id = ch.id
    )
$$;

revoke all on function public.budget_category_ids(uuid) from public, anon;
grant execute on function public.budget_category_ids(uuid) to authenticated, service_role;

create or replace function public.budget_current_spent(p_budget_id uuid, p_ref timestamptz default now())
returns numeric
language plpgsql
stable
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
      and t.category_id in (select public.budget_category_ids(b.id))
      and t.type = v_tx_type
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
      and t.date >= public.budget_period_start(b.period, p_ref)
      and t.date < public.budget_period_end(b.period, p_ref);

    return coalesce(v_sum, 0);
  end if;

  return 0;
end;
$$;

create or replace function public.get_budget_transactions(p_budget_id uuid, p_ref timestamptz default now())
returns table(
  id uuid, date timestamptz, merchant_name text, amount numeric, type text,
  account_id uuid, credit_card_id uuid, category_id uuid
)
language plpgsql
stable
security definer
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
      and t.category_id in (select public.budget_category_ids(b.id))
      and t.type = v_tx_type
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
      and t.date >= public.budget_period_start(b.period, p_ref)
      and t.date < public.budget_period_end(b.period, p_ref)
    order by t.date desc;
  end if;
end;
$$;

comment on table public.budget_credit_cards is
  'Obsoleta desde 20261128220000: orçamento conta qualquer cartão. Não é mais lida nem gravada.';
