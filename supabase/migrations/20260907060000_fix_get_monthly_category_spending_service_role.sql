-- Mesma classe de bug corrigida em 20260907050000 pra get_balances_for_month:
-- get_monthly_category_spending também nunca ganhou o bypass de service_role
-- que get_budget_status tem desde 20260904150000. É a RPC usada pela tool
-- get_category_spending_summary do Cato — toda pergunta sobre gasto por
-- categoria/orçamento batia em "Access denied" silencioso vindo da edge
-- function `chat` (service_role, auth.uid() NULL nessa sessão).

create or replace function "public"."get_monthly_category_spending"("p_workspace_id" uuid, "p_month" date) returns table("category_id" uuid, "total_amount" numeric)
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
