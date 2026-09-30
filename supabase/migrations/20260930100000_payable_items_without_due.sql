-- A pagar: item sem vencimento em qualquer tipo (antes só em 'personal').
-- Caso real: dívida ativa de IPTU esperando programa de negociação — não tem
-- parcela nem data. Item sem vencimento nunca fica vencido, não gera aviso
-- payable_due e não entra no fluxo de caixa (os dois já ignoram due_date nulo).
-- Financiamento não muda: as parcelas vêm do contrato, sempre com data.
--
-- Mesma save_payable da 20260930090000_payable_kinds_financing, sem a trava.

create or replace function public.save_payable(p jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_ws uuid;
  v_creditor text := btrim(coalesce(p ->> 'creditor', ''));
  v_category uuid := nullif(p ->> 'category_id', '')::uuid;
  v_items jsonb := coalesce(p -> 'items', '[]'::jsonb);
  v_kind text := coalesce(nullif(p ->> 'kind', ''), 'other');
  v_in_cashflow boolean := coalesce((p ->> 'in_cashflow')::boolean, false);
  v_account uuid := nullif(p ->> 'payment_account_id', '')::uuid;
  v_fine_mode text := coalesce(nullif(p ->> 'fine_mode', ''), 'none');
  v_fine_pct numeric := coalesce(nullif(p ->> 'fine_pct', '')::numeric, 0);
  v_fine_cap numeric := nullif(p ->> 'fine_cap_pct', '')::numeric;
  v_interest numeric := coalesce(nullif(p ->> 'interest_monthly_pct', '')::numeric, 0);
  v_fin jsonb := p -> 'financing';
  v_prev_kind text;
  v_keep uuid[];
  v_item jsonb;
  v_pos integer;
  v_item_id uuid;
  v_amount numeric;
  v_due date;
  v_paid numeric;
  v_blocked record;
begin
  if v_id is null then
    v_ws := nullif(p ->> 'workspace_id', '')::uuid;
  else
    select workspace_id, kind into v_ws, v_prev_kind from public.payables where id = v_id;
    if v_ws is null then
      raise exception 'A pagar não encontrado';
    end if;
  end if;
  if v_ws is null or not public.can_write_finance(v_ws) then
    raise exception 'Access denied';
  end if;
  if v_creditor = '' then
    raise exception 'Informe para quem é a dívida';
  end if;
  if v_kind not in ('tax', 'financing', 'loan', 'agreement', 'overdue_bill', 'service', 'personal', 'other') then
    raise exception 'Tipo de dívida inválido';
  end if;
  if v_prev_kind is not null and (v_prev_kind = 'financing') <> (v_kind = 'financing') then
    raise exception 'Financiamento não pode virar outro tipo (nem o contrário); crie um a pagar novo';
  end if;
  if v_kind <> 'financing' and (jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0) then
    raise exception 'Adicione pelo menos um item';
  end if;
  if v_kind = 'financing' and (v_fin is null or jsonb_typeof(v_fin) <> 'object') then
    raise exception 'Informe os dados do contrato';
  end if;
  if v_category is not null and not exists (
    select 1 from public.categories c
    where c.id = v_category and (c.workspace_id is null or c.workspace_id = v_ws)
      and coalesce(c.type, 'expense') in ('expense', 'both')
  ) then
    raise exception 'Categoria inválida';
  end if;
  if v_account is not null and not exists (select 1 from public.accounts where id = v_account and workspace_id = v_ws) then
    raise exception 'Conta inválida';
  end if;
  if v_in_cashflow and v_account is null then
    raise exception 'Escolha a conta em que a dívida entra no fluxo de caixa';
  end if;

  if v_fine_mode not in ('none', 'fixed', 'daily') then
    raise exception 'Tipo de multa inválido';
  end if;
  if v_fine_pct < 0 or v_fine_pct > 100 or v_interest < 0 or v_interest > 100
     or (v_fine_cap is not null and (v_fine_cap < 0 or v_fine_cap > 100)) then
    raise exception 'Percentuais de multa e juros precisam estar entre 0 e 100';
  end if;
  if v_fine_mode = 'none' then
    v_fine_pct := 0;
    v_fine_cap := null;
  elsif v_fine_mode = 'fixed' then
    v_fine_cap := null;
  end if;

  if v_id is null then
    insert into public.payables (workspace_id, creditor, description, category_id, notes,
                                 fine_mode, fine_pct, fine_cap_pct, interest_monthly_pct,
                                 kind, reference, in_cashflow, payment_account_id)
    values (v_ws, v_creditor, nullif(btrim(coalesce(p ->> 'description', '')), ''), v_category,
            nullif(btrim(coalesce(p ->> 'notes', '')), ''),
            v_fine_mode, v_fine_pct, v_fine_cap, v_interest,
            v_kind, nullif(btrim(coalesce(p ->> 'reference', '')), ''), v_in_cashflow, v_account)
    returning id into v_id;
  else
    update public.payables set
      creditor = v_creditor,
      description = nullif(btrim(coalesce(p ->> 'description', '')), ''),
      category_id = v_category,
      notes = nullif(btrim(coalesce(p ->> 'notes', '')), ''),
      fine_mode = v_fine_mode,
      fine_pct = v_fine_pct,
      fine_cap_pct = v_fine_cap,
      interest_monthly_pct = v_interest,
      kind = v_kind,
      reference = nullif(btrim(coalesce(p ->> 'reference', '')), ''),
      in_cashflow = v_in_cashflow,
      payment_account_id = v_account
    where id = v_id;
  end if;

  -- ── Financiamento: grava o contrato e gera as parcelas ──
  if v_kind = 'financing' then
    if coalesce(nullif(v_fin ->> 'annual_rate', '')::numeric, -1) < 0
       or coalesce(nullif(v_fin ->> 'reference_balance', '')::numeric, -1) < 0
       or nullif(v_fin ->> 'reference_date', '') is null
       or coalesce(nullif(v_fin ->> 'remaining_months', '')::int, 0) < 1
       or coalesce(nullif(v_fin ->> 'due_day', '')::int, 0) not between 1 and 31 then
      raise exception 'Preencha taxa, saldo devedor, data de referência, parcelas restantes e dia de vencimento';
    end if;
    insert into public.payable_financing (payable_id, workspace_id, bank, contract_number, system, annual_rate, indexer,
                                          reference_balance, reference_date, remaining_months, due_day,
                                          insurance_monthly, admin_fee_monthly, updated_at)
    values (v_id, v_ws,
            nullif(btrim(coalesce(v_fin ->> 'bank', '')), ''),
            nullif(btrim(coalesce(v_fin ->> 'contract_number', '')), ''),
            coalesce(nullif(v_fin ->> 'system', ''), 'price'),
            (v_fin ->> 'annual_rate')::numeric,
            coalesce(nullif(v_fin ->> 'indexer', ''), 'none'),
            round((v_fin ->> 'reference_balance')::numeric, 2),
            (v_fin ->> 'reference_date')::date,
            (v_fin ->> 'remaining_months')::int,
            (v_fin ->> 'due_day')::int,
            round(coalesce(nullif(v_fin ->> 'insurance_monthly', '')::numeric, 0), 2),
            round(coalesce(nullif(v_fin ->> 'admin_fee_monthly', '')::numeric, 0), 2),
            now())
    on conflict (payable_id) do update set
      bank = excluded.bank, contract_number = excluded.contract_number, system = excluded.system,
      annual_rate = excluded.annual_rate, indexer = excluded.indexer,
      reference_balance = excluded.reference_balance, reference_date = excluded.reference_date,
      remaining_months = excluded.remaining_months, due_day = excluded.due_day,
      insurance_monthly = excluded.insurance_monthly, admin_fee_monthly = excluded.admin_fee_monthly,
      updated_at = now();
    perform public._regenerate_financing(v_id);
    return v_id;
  end if;

  -- ── Demais tipos: lista de itens enviada ──
  select coalesce(array_agg(nullif(x ->> 'id', '')::uuid) filter (where nullif(x ->> 'id', '') is not null), '{}')
    into v_keep from jsonb_array_elements(v_items) x;

  select i.description, i.due_date into v_blocked
    from public.payable_items i
    where i.payable_id = v_id and not (i.id = any(v_keep))
      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)
    limit 1;
  if found then
    raise exception 'O item % (%) já tem pagamento e não pode ser removido',
      coalesce(v_blocked.description, 'sem descrição'), coalesce(to_char(v_blocked.due_date, 'DD/MM/YYYY'), 'sem vencimento');
  end if;
  delete from public.payable_items where payable_id = v_id and not (id = any(v_keep));

  for v_item, v_pos in select value, ordinality from jsonb_array_elements(v_items) with ordinality loop
    v_amount := round((v_item ->> 'amount')::numeric, 2);
    v_due := nullif(v_item ->> 'due_date', '')::date;
    if coalesce(v_amount, 0) <= 0 then
      raise exception 'Informe um valor maior que zero em todos os itens';
    end if;
    v_item_id := nullif(v_item ->> 'id', '')::uuid;

    if v_item_id is null then
      insert into public.payable_items (workspace_id, payable_id, description, amount, due_date, position)
      values (v_ws, v_id, nullif(btrim(coalesce(v_item ->> 'description', '')), ''), v_amount, v_due, v_pos);
    else
      if not exists (select 1 from public.payable_items where id = v_item_id and payable_id = v_id) then
        raise exception 'Item inválido';
      end if;
      select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_item_id = v_item_id;
      if v_amount < v_paid - 0.005 then
        raise exception 'O item de % já tem % pago; o valor não pode ficar menor',
          coalesce(to_char(v_due, 'DD/MM/YYYY'), 'sem vencimento'), public.format_brl(v_paid);
      end if;
      update public.payable_items set
        description = nullif(btrim(coalesce(v_item ->> 'description', '')), ''),
        amount = v_amount, due_date = v_due, position = v_pos
      where id = v_item_id;
    end if;
  end loop;

  return v_id;
end;
$$;
