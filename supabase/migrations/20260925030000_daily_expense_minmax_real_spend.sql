-- Escala "Histórico" do mapa de calor do Calendário.
--
-- Antes: somava toda despesa por dia, inclusive o pagamento de fatura (a
-- compra no cartão já conta, então o dia do pagamento virava sempre o
-- "máximo" e apagava o resto do mapa) e sem taxas.
-- Agora: gasto real do dia (despesa + taxa), sem pagamento de fatura e sem
-- contas "fora dos totais". O topo da escala é o percentil 95 dos dias com
-- gasto, para um dia fora da curva não achatar todos os outros.

create or replace function public.get_daily_expense_minmax(p_workspace_id uuid)
returns table(min_total numeric, max_total numeric)
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  with daily as (
    select t.date::date as day, sum(abs(t.amount) + abs(coalesce(t.fees, 0))) as total
    from public.transactions t
    left join public.categories c on c.id = t.category_id
    left join public.accounts a on a.id = t.account_id
    where t.workspace_id = p_workspace_id
      and t.type = 'expense'
      and coalesce(c.name, '') not in ('Pagamento Cartão', 'Pagamento Antecipado')
      and (t.credit_card_id is not null or coalesce(a.exclude_from_totals, false) = false)
    group by t.date::date
  )
  select
    min(total),
    coalesce(percentile_cont(0.95) within group (order by total), 0)::numeric
  from daily
  where total > 0;
end;
$$;

grant execute on function public.get_daily_expense_minmax(uuid) to authenticated, service_role;
