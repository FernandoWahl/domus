-- A pagar: origem 'external' — "pago fora do Domus". Marca a parcela (ou a
-- amortização extra) como paga sem criar nem vincular lançamento e sem mexer
-- em saldo. Caso real: parcelas de IPTU 2026 quitadas antes de existir o A
-- pagar, sem o pagamento lançado no Domus. Mesmo efeito do 'fgts' no banco;
-- nome separado pra relatório/tela dizerem a verdade.
--
-- Funções iguais às da 20260930090000_payable_kinds_financing, só com a
-- origem nova aceita.

alter table public.payable_payments drop constraint payable_payments_source_check;
alter table public.payable_payments add constraint payable_payments_source_check
  check (source in ('account', 'linked', 'fgts', 'external'));

alter table public.payable_amortizations drop constraint payable_amortizations_source_check;
alter table public.payable_amortizations add constraint payable_amortizations_source_check
  check (source in ('account', 'linked', 'fgts', 'external'));

create or replace function public.register_payable_payment(
  p_item_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_date date,
  p_notes text default null,
  p_fine numeric default 0,
  p_interest numeric default 0,
  p_source text default 'account',
  p_transaction_id uuid default null,
  p_breakdown jsonb default null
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
  v_source text := coalesce(nullif(p_source, ''), 'account');
  v_financing boolean;
  v_amort numeric;
  v_int numeric;
  v_ins numeric;
  v_adm numeric;
  v_tx uuid;
begin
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
  if v_source not in ('account', 'linked', 'fgts', 'external') then
    raise exception 'Origem do pagamento inválida';
  end if;
  if v_fine < 0 or v_interest < 0 then
    raise exception 'Multa e juros não podem ser negativos';
  end if;
  if p_date is null then
    raise exception 'Informe a data do pagamento';
  end if;

  v_financing := pb.kind = 'financing';
  select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_item_id = it.id;

  if v_financing then
    if v_paid > 0 then
      raise exception 'Essa parcela já foi paga';
    end if;
    v_amort := round(coalesce(nullif(p_breakdown ->> 'amortization', '')::numeric, it.amortization, 0), 2);
    v_int := round(coalesce(nullif(p_breakdown ->> 'interest', '')::numeric, it.interest, 0), 2);
    v_ins := round(coalesce(nullif(p_breakdown ->> 'insurance', '')::numeric, it.insurance, 0), 2);
    v_adm := round(coalesce(nullif(p_breakdown ->> 'admin_fee', '')::numeric, it.admin_fee, 0), 2);
    if least(v_amort, v_int, v_ins, v_adm) < 0 then
      raise exception 'Valores da parcela não podem ser negativos';
    end if;
    v_amount := v_amort + v_int + v_ins + v_adm;
  elsif v_amount > it.amount - v_paid + 0.005 then
    raise exception 'Valor maior que o que falta nesse item (%)', public.format_brl(greatest(0, it.amount - v_paid));
  end if;
  if v_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;

  if v_source = 'account' then
    if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = it.workspace_id) then
      raise exception 'Conta inválida';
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
  elsif v_source = 'linked' then
    perform public._check_linkable_transaction(p_transaction_id, it.workspace_id);
    v_tx := p_transaction_id;
  end if;

  insert into public.payable_payments (workspace_id, payable_item_id, transaction_id, amount, fine_amount, interest_amount,
                                       paid_at, source, amortization, interest, insurance, admin_fee)
  values (it.workspace_id, it.id, v_tx, v_amount, v_fine, v_interest, p_date, v_source,
          case when v_financing then v_amort end, case when v_financing then v_int end,
          case when v_financing then v_ins end, case when v_financing then v_adm end);

  if v_financing then
    -- A parcela vira o valor real; as futuras seguem o saldo real.
    update public.payable_items set amount = v_amount, amortization = v_amort, interest = v_int,
      insurance = v_ins, admin_fee = v_adm where id = it.id;
    perform public._regenerate_financing(pb.id);
  end if;

  return v_tx;
end;
$$;

create or replace function public.register_extra_amortization(
  p_payable_id uuid,
  p_date date,
  p_amount numeric,
  p_mode text,
  p_source text,
  p_account_id uuid default null,
  p_transaction_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  pb public.payables;
  f public.payable_financing;
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_saldo numeric;
  v_i numeric;
  v_next record;
  v_kept integer;
  v_n integer;
  v_tx uuid;
  v_category uuid;
  v_id uuid;
begin
  select * into pb from public.payables where id = p_payable_id for update;
  if pb.id is null then
    raise exception 'A pagar não encontrado';
  end if;
  if not public.can_write_finance(pb.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into f from public.payable_financing where payable_id = pb.id;
  if f.payable_id is null then
    raise exception 'Amortização extra é só para financiamento';
  end if;
  if pb.closed_at is not null then
    raise exception 'Esse a pagar está encerrado';
  end if;
  if p_mode not in ('reduce_term', 'reduce_payment') then
    raise exception 'Escolha reduzir prazo ou reduzir parcela';
  end if;
  if coalesce(p_source, '') not in ('account', 'linked', 'fgts', 'external') then
    raise exception 'Origem inválida';
  end if;
  if p_date is null or p_date < f.reference_date then
    raise exception 'Data da amortização precisa ser a partir da data de referência do saldo';
  end if;
  v_saldo := public.payable_financing_balance(pb.id);
  if v_amount <= 0 or v_amount > v_saldo + 0.005 then
    raise exception 'Valor precisa ser maior que zero e até o saldo devedor (%)', public.format_brl(v_saldo);
  end if;

  -- Parcela atual (amortização + juros) da próxima em aberto, pra reduzir prazo.
  select i.amortization, i.interest into v_next
    from public.payable_items i
    where i.payable_id = pb.id and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)
    order by i.due_date limit 1;

  if p_source = 'account' then
    if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = pb.workspace_id) then
      raise exception 'Conta inválida';
    end if;
    v_category := coalesce(pb.category_id, (
      select c.id from public.categories c join public.categories p on p.id = c.parent_id
      where c.workspace_id is null and c.name = 'Financiamento' and p.name = 'Dívidas e Empréstimos' limit 1));
    insert into public.transactions (workspace_id, account_id, category_id, category_source, merchant_name,
                                     amount, type, date, due_date, done, source)
    values (pb.workspace_id, p_account_id, v_category, 'manual', pb.creditor || ' · Amortização extra',
            v_amount, 'expense', p_date, p_date, true, 'manual')
    returning id into v_tx;
  elsif p_source = 'linked' then
    perform public._check_linkable_transaction(p_transaction_id, pb.workspace_id);
    v_tx := p_transaction_id;
  end if;

  insert into public.payable_amortizations (workspace_id, payable_id, date, amount, mode, source, transaction_id)
  values (pb.workspace_id, pb.id, p_date, v_amount, p_mode, p_source, v_tx)
  returning id into v_id;

  select count(*) into v_kept from public.payable_items
    where payable_id = pb.id and due_date > f.reference_date
      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = payable_items.id);
  v_saldo := v_saldo - v_amount;

  if p_mode = 'reduce_term' and v_saldo > 0.005 and v_next.amortization is not null then
    v_i := f.annual_rate / 100 / 12;
    if f.system = 'sac' then
      v_n := ceil(v_saldo / greatest(v_next.amortization, 0.01));
    elsif v_i = 0 then
      v_n := ceil(v_saldo / greatest(v_next.amortization + v_next.interest, 0.01));
    elsif v_saldo * v_i >= (v_next.amortization + v_next.interest) then
      v_n := f.remaining_months - v_kept; -- parcela não cobre juros: mantém o prazo
    else
      v_n := ceil(-ln(1 - v_saldo * v_i / (v_next.amortization + v_next.interest)) / ln(1 + v_i));
    end if;
    update public.payable_financing set remaining_months = greatest(1, v_kept + least(v_n, remaining_months - v_kept)), updated_at = now()
      where payable_id = pb.id;
  end if;

  perform public._regenerate_financing(pb.id);
  return v_id;
end;
$$;
