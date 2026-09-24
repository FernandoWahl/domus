-- Regra única de saldo de conta.
--
-- Diagnóstico (tests/sql/account_balance_simulation.sql): havia 5 cálculos de
-- saldo divergentes. get_balances_for_month/get_balance_before_date somavam
-- transações pendentes como se já tivessem acontecido e ignoravam taxas; o
-- Extrato descontava taxas; o Previsto do Dashboard contava pendentes 2×; e
-- vários lançamentos nasciam pendentes sem due_date (Saldo Inicial,
-- transferência pendente, parcelas, assinaturas), então o cron de efetivação
-- nunca os pegava.
--
-- Regras (definidas pelo dono do produto):
--   1. Saldo ATUAL = só efetivadas (done = true). PREVISTO = atual + pendentes
--      até o fim do mês consultado.
--   2. Pendente com vencimento <= hoje vira efetivada (na hora, ao inserir, e
--      no cron diário). "Hoje" = data de Brasília.
--   3. Taxas sempre afetam o saldo: despesa −(valor + taxa), receita
--      valor − taxa, transferência (perna com sinal) valor − taxa.
--
-- Datas: o app grava data sem hora como meia-noite UTC (TransactionModal manda
-- 'YYYY-MM-DD'), então o corte de mês continua em UTC — trocar para o fuso
-- local recuaria todas essas transações um dia. Transações com hora real entre
-- 21h e 0h (Brasília) caem no dia seguinte; limitação conhecida, fora daqui.

-- ─── Efeito de uma transação no saldo da conta ──────────────────────────────
create or replace function public.transaction_balance_effect(p_type text, p_amount numeric, p_fees numeric)
returns numeric
language sql immutable
set search_path to 'public'
as $$
  select case p_type
    when 'expense'  then -(abs(p_amount) + abs(coalesce(p_fees, 0)))
    when 'transfer' then p_amount - abs(coalesce(p_fees, 0))
    else abs(p_amount) - abs(coalesce(p_fees, 0))
  end
$$;

-- "Hoje" do usuário (Brasília), usado para decidir o que já venceu.
create or replace function public.local_today() returns date
language sql stable
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- ─── Pendente sempre tem vencimento; vencida vira efetivada ao inserir ──────
-- Garante a regra 2 para TODO caminho de escrita (front, RPCs, edge functions
-- de importação/Open Finance/Cato, parcelas, assinaturas, transferências)
-- sem repetir a lógica em cada um — mesmo princípio do TransactionModal, que
-- já efetivava na hora quando o vencimento é hoje ou passado.
create or replace function public.normalize_transaction_due_date() returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if coalesce(NEW.done, false) = false then
    if NEW.due_date is null and NEW.date is not null then
      NEW.due_date := (NEW.date at time zone 'UTC')::date;
    end if;
    if TG_OP = 'INSERT' and NEW.due_date is not null and NEW.due_date <= public.local_today() then
      NEW.done := true;
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_normalize_transaction_due_date on public.transactions;
create trigger trg_normalize_transaction_due_date
  before insert or update of done, due_date, date on public.transactions
  for each row execute function public.normalize_transaction_due_date();

-- Cron diário: mesma regra, com "hoje" em Brasília (antes: current_date UTC).
create or replace function public.effectuate_due_transactions() returns void
language plpgsql
set search_path to 'public', 'extensions'
as $$
begin
  update public.transactions
  set done = true,
      date = due_date::timestamptz
  where done = false
    and due_date is not null
    and due_date <= public.local_today();
end;
$$;

-- ─── Saldo Inicial nasce efetivado ──────────────────────────────────────────
create or replace function public.upsert_account(
  p_id uuid, p_name text, p_type text, p_initial_balance numeric, p_overdraft_limit numeric,
  p_is_default boolean, p_exclude_from_totals boolean, p_institution_id uuid, p_additional_info text, p_workspace_id uuid
) returns uuid
language plpgsql security definer
set search_path to 'public'
as $$
declare
    v_account_id uuid;
    v_tx_id uuid;
    v_tx_type text;
    v_current_tx_id uuid;
begin
    if not public.is_workspace_member(p_workspace_id) then
        raise exception 'Access denied';
    end if;
    if p_id is null then
        insert into accounts (
            workspace_id, name, type, overdraft_limit, is_default, exclude_from_totals, institution_id, additional_info, created_by
        ) values (
            p_workspace_id, p_name, p_type, p_overdraft_limit, p_is_default, p_exclude_from_totals, p_institution_id, p_additional_info, auth.uid()
        ) returning id into v_account_id;
    else
        update accounts set
            name = p_name,
            type = p_type,
            overdraft_limit = p_overdraft_limit,
            is_default = p_is_default,
            exclude_from_totals = p_exclude_from_totals,
            institution_id = p_institution_id,
            additional_info = p_additional_info
        where id = p_id
          and workspace_id = p_workspace_id
        returning id into v_account_id;
        if v_account_id is null then
            raise exception 'Access denied';
        end if;
    end if;
    if p_initial_balance >= 0 then
        v_tx_type := 'income';
    else
        v_tx_type := 'expense';
    end if;
    select initial_balance_transaction_id into v_current_tx_id from accounts where id = v_account_id;
    if v_current_tx_id is not null then
        update transactions set
            amount = abs(p_initial_balance),
            type = v_tx_type,
            merchant_name = 'Saldo Inicial',
            done = true
        where id = v_current_tx_id;
    else
        insert into transactions (
            workspace_id, account_id, amount, type, date, merchant_name, category_id, done
        ) values (
            p_workspace_id, v_account_id, abs(p_initial_balance), v_tx_type,
            (select created_at from accounts where id = v_account_id),
            'Saldo Inicial', null, true
        ) returning id into v_tx_id;
        update accounts set initial_balance_transaction_id = v_tx_id where id = v_account_id;
    end if;
    return v_account_id;
end;
$$;

-- ─── Saldo por mês (Contas, Dashboard, Gráficos, Metas, AccountPicker, Cato) ─
-- Nova coluna saldo_previsto → muda o tipo de retorno, precisa DROP.
drop function if exists public.get_balances_for_month(timestamptz, uuid);

create function public.get_balances_for_month(p_month timestamptz, p_workspace_id uuid)
returns table(
  account_id uuid, month timestamptz, income numeric, transfers_in numeric, expenses numeric,
  transfers_out numeric, monthly_net numeric, saldo_mensal numeric, saldo_atual numeric,
  initial_balance numeric, data_criacao_conta timestamptz, saldo_previsto numeric
)
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_month_end timestamptz := date_trunc('month', p_month) + interval '1 month' - interval '1 second';
begin
  -- service_role (edge function `chat`) já validou membership antes.
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  with tx as (
    select
      t.account_id,
      date_trunc('month', t.date) as tx_month,
      coalesce(t.done, false) as is_done,
      public.transaction_balance_effect(t.type, t.amount, t.fees) as effect,
      case
        when t.type = 'transfer' and t.amount >= 0 then 'transfer_in'
        when t.type = 'transfer' then 'transfer_out'
        when t.type = 'income' and exists (select 1 from transfers tr where tr.destination_transaction_id = t.id) then 'transfer_in'
        when t.type = 'income' then 'income'
        when exists (select 1 from transfers tr where tr.origin_transaction_id = t.id) then 'transfer_out'
        when t.type = 'expense' then 'expense'
        else 'income'
      end as category_type
    from transactions t
    where t.workspace_id = p_workspace_id
      and t.credit_card_id is null
      and t.account_id is not null
      and t.date <= v_month_end
  ),
  monthly_agg as (
    -- Só efetivadas. Magnitudes já com taxa (receita líquida, despesa bruta),
    -- então income + transfers_in − expenses − transfers_out = monthly_net.
    select
      tx.account_id,
      tx.tx_month,
      coalesce(sum(tx.effect) filter (where tx.category_type = 'income'), 0) as income,
      coalesce(sum(tx.effect) filter (where tx.category_type = 'transfer_in'), 0) as transfers_in,
      coalesce(-sum(tx.effect) filter (where tx.category_type = 'expense'), 0) as expenses,
      coalesce(-sum(tx.effect) filter (where tx.category_type = 'transfer_out'), 0) as transfers_out,
      sum(tx.effect) as monthly_net
    from tx
    where tx.is_done
    group by tx.account_id, tx.tx_month
  ),
  cumulative as (
    select
      ma.*,
      (ma.income + ma.transfers_in - ma.expenses - ma.transfers_out) as saldo_mensal,
      sum(ma.monthly_net) over (partition by ma.account_id order by ma.tx_month) as saldo_atual
    from monthly_agg ma
  ),
  latest as (
    select distinct on (c.account_id) c.*
    from cumulative c
    where c.tx_month <= p_month
    order by c.account_id, c.tx_month desc
  ),
  pending as (
    select tx.account_id, sum(tx.effect) as total
    from tx
    where not tx.is_done
    group by tx.account_id
  ),
  accs as (
    select distinct tx.account_id from tx
  )
  select
    accs.account_id,
    coalesce(l.tx_month, date_trunc('month', p_month)),
    coalesce(l.income, 0),
    coalesce(l.transfers_in, 0),
    coalesce(l.expenses, 0),
    coalesce(l.transfers_out, 0),
    coalesce(l.monthly_net, 0),
    coalesce(l.saldo_mensal, 0),
    coalesce(l.saldo_atual, 0),
    coalesce(abs(tx_init.amount), 0),
    a.created_at,
    coalesce(l.saldo_atual, 0) + coalesce(p.total, 0)
  from accs
  join accounts a on a.id = accs.account_id
  left join latest l on l.account_id = accs.account_id
  left join pending p on p.account_id = accs.account_id
  left join transactions tx_init on tx_init.id = a.initial_balance_transaction_id;
end;
$$;

grant execute on function public.get_balances_for_month(timestamptz, uuid) to anon, authenticated, service_role;

-- ─── Saldo anterior a uma data (Extrato) ────────────────────────────────────
-- Conta: só efetivadas + taxas (regra única). Cartão: fórmula antiga mantida —
-- saldo de cartão é invoices.total_amount, fora do escopo desta correção.
create or replace function public.get_balance_before_date(
  p_workspace_id uuid, p_date timestamptz, p_account_id uuid default null,
  p_credit_card_id uuid default null, p_scope text default null
) returns numeric
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_balance numeric;
begin
  if not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  select coalesce(sum(
    case
      when account_id is not null then public.transaction_balance_effect(type, amount, fees)
      when type = 'expense' then -abs(amount)
      else amount
    end
  ), 0)
  into v_balance
  from transactions
  where workspace_id = p_workspace_id
    and date < p_date
    and (account_id is null or coalesce(done, false))
    and (
      (p_account_id is null and p_credit_card_id is null and p_scope is null)
      or (p_account_id is not null and account_id = p_account_id)
      or (p_credit_card_id is not null and credit_card_id = p_credit_card_id)
      or (p_scope = 'accounts_only' and account_id is not null)
      or (p_scope = 'cards_only' and credit_card_id is not null)
    );
  return v_balance;
end;
$$;

-- ─── Correção dos dados existentes ──────────────────────────────────────────
-- Ordem importa: sem isso, lançamentos antigos pendentes sumiriam do saldo
-- atual de uma vez quando as RPCs passam a considerar só efetivadas.
update public.transactions t
set done = true
from public.accounts a
where a.initial_balance_transaction_id = t.id
  and coalesce(t.done, false) = false;

update public.transactions
set due_date = (date at time zone 'UTC')::date
where coalesce(done, false) = false
  and due_date is null
  and date is not null;

select public.effectuate_due_transactions();
