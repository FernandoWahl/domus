-- Extrato precisa filtrar por conta/cartão específico OU "todas as contas"/
-- "todos os cartões" — get_balance_before_date só aceitava p_account_id;
-- quando nulo, somava conta E cartão juntos sem distinção.
--
-- IMPORTANTE: Postgres identifica função por (nome, tipos de parâmetro).
-- Adicionar parâmetros novos via `create or replace` NÃO substitui a versão
-- de 3 parâmetros — cria uma segunda sobrecarga, e o PostgREST não consegue
-- decidir entre as duas (erro PGRST203, "Could not choose the best candidate
-- function"). Precisa dropar a assinatura antiga explicitamente antes.
drop function if exists "public"."get_balance_before_date"("p_workspace_id" uuid, "p_date" timestamptz, "p_account_id" uuid);

create or replace function "public"."get_balance_before_date"(
    "p_workspace_id" uuid,
    "p_date" timestamptz,
    "p_account_id" uuid default null,
    "p_credit_card_id" uuid default null,
    "p_scope" text default null  -- null | 'accounts_only' | 'cards_only'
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
    case when type = 'expense' then -abs(amount) else amount end
  ), 0)
  into v_balance
  from transactions
  where workspace_id = p_workspace_id
    and date < p_date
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
