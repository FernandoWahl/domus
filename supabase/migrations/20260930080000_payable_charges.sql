-- A pagar: multa e juros por atraso (regra por dívida).
--
-- Regra (vale pra todos os itens do a pagar, calculada no front em
-- src/utils/payables.ts — é estimativa: órgão que corrige por Selic, como a
-- Prefeitura de SP, não bate no centavo):
--   fine_mode 'none'  — sem multa
--             'fixed' — fine_pct % uma vez, a partir do 1º dia de atraso
--             'daily' — fine_pct % por dia de atraso, até fine_cap_pct %
--   interest_monthly_pct — juros simples ao mês, proporcional ao dia (÷ 30)
-- Sempre sobre o principal em aberto do item.
--
-- No pagamento, multa e juros são informados (o front sugere a estimativa e a
-- pessoa corrige pelo boleto) e vão no campo fees da MESMA despesa: amount =
-- principal (é o que abate o item), fees = multa + juros (saldo desconta os
-- dois, via transaction_balance_effect). A divisão fica em payable_payments.

alter table public.payables
  add column fine_mode text not null default 'none' check (fine_mode in ('none', 'fixed', 'daily')),
  add column fine_pct numeric(7, 4) not null default 0 check (fine_pct >= 0 and fine_pct <= 100),
  add column fine_cap_pct numeric(7, 4) check (fine_cap_pct is null or (fine_cap_pct >= 0 and fine_cap_pct <= 100)),
  add column interest_monthly_pct numeric(7, 4) not null default 0 check (interest_monthly_pct >= 0 and interest_monthly_pct <= 100);

alter table public.payable_payments
  add column fine_amount numeric(12, 2) not null default 0 check (fine_amount >= 0),
  add column interest_amount numeric(12, 2) not null default 0 check (interest_amount >= 0);

-- ─── save_payable: grava a regra de encargos ────────────────────────────────
-- Mesma função da 20260930070000_payables, com os 4 campos da regra.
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
  v_fine_mode text := coalesce(nullif(p ->> 'fine_mode', ''), 'none');
  v_fine_pct numeric := coalesce(nullif(p ->> 'fine_pct', '')::numeric, 0);
  v_fine_cap numeric := nullif(p ->> 'fine_cap_pct', '')::numeric;
  v_interest numeric := coalesce(nullif(p ->> 'interest_monthly_pct', '')::numeric, 0);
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
    select workspace_id into v_ws from public.payables where id = v_id;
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
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'Adicione pelo menos um item';
  end if;
  if v_category is not null and not exists (
    select 1 from public.categories c
    where c.id = v_category and (c.workspace_id is null or c.workspace_id = v_ws)
      and coalesce(c.type, 'expense') in ('expense', 'both')
  ) then
    raise exception 'Categoria inválida';
  end if;

  -- Regra de encargos: sem multa zera os campos; teto só existe na diária.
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
                                 fine_mode, fine_pct, fine_cap_pct, interest_monthly_pct)
    values (v_ws, v_creditor, nullif(btrim(coalesce(p ->> 'description', '')), ''), v_category,
            nullif(btrim(coalesce(p ->> 'notes', '')), ''),
            v_fine_mode, v_fine_pct, v_fine_cap, v_interest)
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
      interest_monthly_pct = v_interest
    where id = v_id;
  end if;

  -- Itens que saem da lista: recusa se algum já tem pagamento.
  select coalesce(array_agg(nullif(x ->> 'id', '')::uuid) filter (where nullif(x ->> 'id', '') is not null), '{}')
    into v_keep from jsonb_array_elements(v_items) x;

  select i.description, i.due_date into v_blocked
    from public.payable_items i
    where i.payable_id = v_id and not (i.id = any(v_keep))
      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)
    limit 1;
  if found then
    raise exception 'O item % (%) já tem pagamento e não pode ser removido',
      coalesce(v_blocked.description, 'sem descrição'), to_char(v_blocked.due_date, 'DD/MM/YYYY');
  end if;
  delete from public.payable_items where payable_id = v_id and not (id = any(v_keep));

  for v_item, v_pos in select value, ordinality from jsonb_array_elements(v_items) with ordinality loop
    v_amount := round((v_item ->> 'amount')::numeric, 2);
    v_due := nullif(v_item ->> 'due_date', '')::date;
    if coalesce(v_amount, 0) <= 0 then
      raise exception 'Informe um valor maior que zero em todos os itens';
    end if;
    if v_due is null then
      raise exception 'Informe o vencimento de todos os itens';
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
          to_char(v_due, 'DD/MM/YYYY'), public.format_brl(v_paid);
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

-- ─── register_payable_payment: principal + multa + juros ────────────────────
-- Assinatura muda (2 parâmetros novos com default): cria nova e remove a antiga
-- pra não deixar duas sobrecargas ambíguas.
drop function if exists public.register_payable_payment(uuid, uuid, numeric, date, text);

create or replace function public.register_payable_payment(
  p_item_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_date date,
  p_notes text default null,
  p_fine numeric default 0,
  p_interest numeric default 0
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  it public.payable_items;
  pb public.payables;
  v_paid numeric;
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_fine numeric := round(coalesce(p_fine, 0), 2);
  v_interest numeric := round(coalesce(p_interest, 0), 2);
  v_tx uuid;
begin
  -- Trava o item: dois pagamentos ao mesmo tempo não passam do restante.
  select * into it from public.payable_items where id = p_item_id for update;
  if it.id is null then
    raise exception 'Item não encontrado';
  end if;
  if not public.can_write_finance(it.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into pb from public.payables where id = it.payable_id;
  if pb.closed_at is not null then
    raise exception 'Esse a pagar está encerrado';
  end if;
  if v_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;
  if v_fine < 0 or v_interest < 0 then
    raise exception 'Multa e juros não podem ser negativos';
  end if;
  if p_date is null then
    raise exception 'Informe a data do pagamento';
  end if;
  if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = it.workspace_id) then
    raise exception 'Conta inválida';
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_item_id = it.id;
  if v_amount > it.amount - v_paid + 0.005 then
    raise exception 'Valor maior que o que falta nesse item (%)', public.format_brl(greatest(0, it.amount - v_paid));
  end if;

  insert into public.transactions (
    workspace_id, account_id, category_id, category_source, merchant_name, notes,
    amount, fees, type, date, due_date, done, source
  ) values (
    it.workspace_id, p_account_id, pb.category_id, 'manual',
    pb.creditor || coalesce(' · ' || nullif(btrim(it.description), ''), coalesce(' · ' || nullif(btrim(pb.description), ''), '')),
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_amount, nullif(v_fine + v_interest, 0), 'expense', p_date, p_date, true, 'manual'
  ) returning id into v_tx;

  insert into public.payable_payments (workspace_id, payable_item_id, transaction_id, amount, fine_amount, interest_amount, paid_at)
  values (it.workspace_id, it.id, v_tx, v_amount, v_fine, v_interest, p_date);

  return v_tx;
end;
$$;

revoke execute on function public.register_payable_payment(uuid, uuid, numeric, date, text, numeric, numeric) from public, anon;
grant execute on function public.register_payable_payment(uuid, uuid, numeric, date, text, numeric, numeric) to authenticated;
