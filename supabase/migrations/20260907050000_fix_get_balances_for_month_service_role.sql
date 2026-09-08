-- get_balances_for_month ficou sem o bypass de service_role que
-- get_budget_status já ganhou em 20260904150000_fix_get_balances_and_budget_status_membership.sql
-- (o comentário daquela migração já dizia que as DUAS precisavam do bypass,
-- só a de budget_status recebeu). Resultado: toda chamada dessa RPC pela
-- edge function `chat` (service_role, auth.uid() NULL) sempre batia em
-- "Access denied" e silenciosamente devolvia erro — é a RPC usada tanto pela
-- tool get_account_monthly_summary quanto pelo contexto estático de saldo de
-- contas, então o Cato sempre informava saldo 0 pra todo mundo.

create or replace function "public"."get_balances_for_month"("p_month" timestamptz, "p_workspace_id" uuid) returns table(
    "account_id" uuid, "month" timestamptz, "income" numeric, "transfers_in" numeric,
    "expenses" numeric, "transfers_out" numeric, "monthly_net" numeric, "saldo_mensal" numeric,
    "saldo_atual" numeric, "initial_balance" numeric, "data_criacao_conta" timestamptz
)
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  -- service_role (chamado pela edge function `chat`) já validou membership
  -- antes de chamar esta RPC; auth.uid() é NULL nessa sessão, então
  -- is_workspace_member() sempre falharia — deixa passar só pra essa role.
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  with classified_tx as (
    select
        t.account_id,
        date_trunc('month', t.date) as month,
        t.amount,
        t.type,
        case
            when t.type = 'expense' then -abs(t.amount)
            when t.type = 'transfer' and t.amount < 0 then -abs(t.amount)
            when t.type = 'transfer' and t.amount >= 0 then abs(t.amount)
            else abs(t.amount)
        end as signed_amount,
        abs(t.amount) as magnitude_amount,
        case
            when t.type = 'transfer' and t.amount >= 0 then 'transfer_in'
            when t.type = 'transfer' and t.amount < 0 then 'transfer_out'
            when t.type = 'income' and exists (select 1 from transfers tr where tr.destination_transaction_id = t.id) then 'transfer_in'
            when t.type = 'income' then 'income'
            when t.type = 'expense' and exists (select 1 from transfers tr where tr.origin_transaction_id = t.id) then 'transfer_out'
            when t.type = 'expense' then 'expense'
            else 'expense'
        end as category_type
    from transactions t
    where t.workspace_id = p_workspace_id
      and t.credit_card_id is null
      and t.date <= (date_trunc('month', p_month) + interval '1 month' - interval '1 second')
  ),
  monthly_agg as (
    select
        c.account_id,
        c.month,
        coalesce(sum(c.magnitude_amount) filter (where c.category_type = 'income'), 0) as income,
        coalesce(sum(c.magnitude_amount) filter (where c.category_type = 'transfer_in'), 0) as transfers_in,
        coalesce(sum(c.magnitude_amount) filter (where c.category_type = 'expense'), 0) as expenses,
        coalesce(sum(c.magnitude_amount) filter (where c.category_type = 'transfer_out'), 0) as transfers_out,
        sum(c.signed_amount) as monthly_net
    from classified_tx c
    group by c.account_id, c.month
  ),
  cumulative as (
    select
        ma.account_id,
        ma.month,
        ma.income,
        ma.transfers_in,
        ma.expenses,
        ma.transfers_out,
        ma.monthly_net,
        (ma.income + ma.transfers_in - ma.expenses - ma.transfers_out) as saldo_mensal,
        sum(ma.monthly_net) over (partition by ma.account_id order by ma.month) as saldo_atual,
        coalesce(abs(tx_init.amount), 0) as initial_balance,
        a.created_at as data_criacao_conta
    from monthly_agg ma
    join accounts a on ma.account_id = a.id
    left join transactions tx_init on a.initial_balance_transaction_id = tx_init.id
  )
  select distinct on (c.account_id)
    c.account_id, c.month, c.income, c.transfers_in, c.expenses, c.transfers_out,
    c.monthly_net, c.saldo_mensal, c.saldo_atual, c.initial_balance, c.data_criacao_conta
  from cumulative c
  where c.month <= p_month
  order by c.account_id, c.month desc;
end;
$$;
