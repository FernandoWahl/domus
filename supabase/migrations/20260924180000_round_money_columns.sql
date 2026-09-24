-- Valores monetários sempre em centavos.
--
-- As colunas de dinheiro são `numeric` sem escala, então aceitam o que o front
-- manda — incluindo resíduo de ponto flutuante do JS (ex.: "Ajuste de Saldo"
-- gravado como 239.0699999999997). Mudar o tipo para numeric(…,2) exigiria
-- derrubar/recriar as views que dependem das colunas (monthly_category_spending,
-- budget_status); um trigger BEFORE INSERT/UPDATE resolve para todo caminho de
-- escrita (front, RPCs, edge functions, Pluggy, importação) sem mexer nelas.

-- Arredonda para 2 casas as colunas passadas como argumentos do trigger.
create or replace function public.round_money_columns() returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_col text;
  v_row jsonb := to_jsonb(NEW);
  v_patch jsonb := '{}'::jsonb;
begin
  foreach v_col in array TG_ARGV loop
    if v_row ? v_col and jsonb_typeof(v_row -> v_col) = 'number' then
      v_patch := v_patch || jsonb_build_object(v_col, round((v_row ->> v_col)::numeric, 2));
    end if;
  end loop;
  if v_patch <> '{}'::jsonb then
    NEW := jsonb_populate_record(NEW, v_patch);
  end if;
  return NEW;
end;
$$;

create trigger trg_round_money before insert or update on public.transactions
  for each row execute function public.round_money_columns('amount', 'fees');
create trigger trg_round_money before insert or update on public.invoices
  for each row execute function public.round_money_columns('total_amount');
create trigger trg_round_money before insert or update on public.accounts
  for each row execute function public.round_money_columns('balance', 'overdraft_limit', 'pluggy_synced_balance');
create trigger trg_round_money before insert or update on public.credit_cards
  for each row execute function public.round_money_columns('limit_amount', 'pluggy_available_credit_limit', 'pluggy_synced_balance');
create trigger trg_round_money before insert or update on public.subscriptions
  for each row execute function public.round_money_columns('amount');
create trigger trg_round_money before insert or update on public.budgets
  for each row execute function public.round_money_columns('amount_limit');
create trigger trg_round_money before insert or update on public.goals
  for each row execute function public.round_money_columns('initial_balance', 'target_amount');
create trigger trg_round_money before insert or update on public.goal_deposits
  for each row execute function public.round_money_columns('amount');

-- Corrige os valores já gravados com mais de 2 casas (o trigger acima
-- arredonda no próprio UPDATE).
update public.transactions set amount = amount where amount <> round(amount, 2);
update public.transactions set fees = fees where fees <> round(fees, 2);
update public.invoices set total_amount = total_amount where total_amount <> round(total_amount, 2);
update public.accounts set balance = balance where balance <> round(balance, 2);
update public.accounts set overdraft_limit = overdraft_limit where overdraft_limit <> round(overdraft_limit, 2);
update public.accounts set pluggy_synced_balance = pluggy_synced_balance where pluggy_synced_balance <> round(pluggy_synced_balance, 2);
update public.credit_cards set limit_amount = limit_amount where limit_amount <> round(limit_amount, 2);
update public.credit_cards set pluggy_available_credit_limit = pluggy_available_credit_limit where pluggy_available_credit_limit <> round(pluggy_available_credit_limit, 2);
update public.credit_cards set pluggy_synced_balance = pluggy_synced_balance where pluggy_synced_balance <> round(pluggy_synced_balance, 2);
update public.subscriptions set amount = amount where amount <> round(amount, 2);
update public.budgets set amount_limit = amount_limit where amount_limit <> round(amount_limit, 2);
update public.goals set initial_balance = initial_balance where initial_balance <> round(initial_balance, 2);
update public.goals set target_amount = target_amount where target_amount <> round(target_amount, 2);
update public.goal_deposits set amount = amount where amount <> round(amount, 2);
