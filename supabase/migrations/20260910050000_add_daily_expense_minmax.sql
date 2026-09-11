-- RPC pro mapa de calor do calendário: min/max histórico do gasto diário
-- (soma de transações type='expense' por dia, conta+cartão juntos) pra
-- escalar a cor de fundo sem trazer todas as linhas de transactions pro
-- client. Segue o padrão de get_balances_for_month (security definer +
-- checagem manual de membership com bypass pra service_role).
create or replace function "public"."get_daily_expense_minmax"("p_workspace_id" uuid)
returns table("min_total" numeric, "max_total" numeric)
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  with daily as (
    select date, sum(abs(amount)) as total
    from public.transactions
    where workspace_id = p_workspace_id and type = 'expense'
    group by date
  )
  select min(total), max(total) from daily;
end;
$$;
