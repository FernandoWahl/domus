-- Saldo inicial nasce com categoria de sistema "Ajuste de Saldo" (antes era
-- sempre sem categoria): entrada (balance_adjust_in) quando positivo, saída
-- (balance_adjust_out) quando negativo, e saída no "Saldo Inicial da Fatura"
-- do cartão. Saldo inicial não é receita/despesa real — é o ponto de partida.
-- Não mexe nos lançamentos que já existem (sem backfill). Saldos das contas
-- não mudam: get_balances_for_month classifica pelo tipo da transação, não
-- pela categoria. Pluggy (pluggy-sync) faz o mesmo no código da function.

-- Id da categoria de sistema pelo system_key (migration 20260926050000).
create or replace function "public"."system_category_id"("p_key" text) returns uuid
    language sql stable
    set search_path to 'public'
    as $$ select id from public.categories where system_key = p_key $$;

CREATE OR REPLACE FUNCTION public.upsert_account(p_id uuid, p_name text, p_type text, p_initial_balance numeric, p_overdraft_limit numeric, p_is_default boolean, p_exclude_from_totals boolean, p_institution_id uuid, p_additional_info text, p_workspace_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
            done = true,
            -- Saldo trocou de sinal: acompanha a categoria de ajuste do novo
            -- tipo. Categoria escolhida pelo usuário (ou nula) fica como está.
            category_id = case
                when category_id in (select id from categories where system_key in ('balance_adjust_in', 'balance_adjust_out'))
                    then public.system_category_id(case when v_tx_type = 'income' then 'balance_adjust_in' else 'balance_adjust_out' end)
                else category_id
            end
        where id = v_current_tx_id;
    else
        insert into transactions (
            workspace_id, account_id, amount, type, date, merchant_name, category_id, done, source
        ) values (
            p_workspace_id, v_account_id, abs(p_initial_balance), v_tx_type,
            (select created_at from accounts where id = v_account_id),
            'Saldo Inicial',
            public.system_category_id(case when v_tx_type = 'income' then 'balance_adjust_in' else 'balance_adjust_out' end),
            true, 'system'
        ) returning id into v_tx_id;
        update accounts set initial_balance_transaction_id = v_tx_id where id = v_account_id;
    end if;
    return v_account_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_credit_card_complete(p_name text, p_workspace_id uuid, p_institution_id uuid, p_limit_amount numeric, p_closing_day integer, p_due_day integer, p_default_payment_account_id uuid, p_color text, p_brand text, p_initial_balance numeric, p_adjust_due_date_to_business_day boolean, p_is_closing_date_dynamic boolean, p_closing_days_buffer integer, p_is_main boolean, p_last_4_digits text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_card_id uuid;
  v_invoice_id uuid;
  v_today date := current_date;
begin
  if not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  insert into public.credit_cards (
    workspace_id, name, institution_id, limit_amount, closing_day, due_day,
    default_payment_account_id, color, brand,
    adjust_due_date_to_business_day, is_closing_date_dynamic, closing_days_buffer,
    is_main, last_4_digits
  ) values (
    p_workspace_id, p_name, p_institution_id, p_limit_amount, p_closing_day, p_due_day,
    p_default_payment_account_id, p_color, p_brand,
    p_adjust_due_date_to_business_day, p_is_closing_date_dynamic, p_closing_days_buffer,
    p_is_main, public.parse_last_4_digits(p_last_4_digits)
  )
  returning id into v_card_id;

  v_invoice_id := public.get_or_create_invoice_for_card(v_card_id, v_today);

  if p_initial_balance > 0 then
    insert into public.transactions (
      workspace_id, merchant_name, amount, date, type, invoice_id, credit_card_id, category_id
    ) values (
      p_workspace_id, 'Saldo Inicial da Fatura', p_initial_balance, v_today, 'expense', v_invoice_id, v_card_id,
      public.system_category_id('balance_adjust_out')
    );

    update public.invoices
    set total_amount = total_amount + p_initial_balance
    where id = v_invoice_id;
  end if;

  return json_build_object('id', v_card_id, 'invoice_id', v_invoice_id);
end;
$function$;
