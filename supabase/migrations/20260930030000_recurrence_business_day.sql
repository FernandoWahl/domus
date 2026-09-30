-- Recorrência com dia útil: cada série escolhe o que fazer quando a data cai
-- em fim de semana ou feriado nacional (tabela holidays).
--   none      mantém a data (padrão, comportamento de antes)
--   previous  dia útil anterior (salário: a FCAMARA paga no último dia útil)
--   next      próximo dia útil (conta a pagar: o banco aceita no dia útil seguinte)
-- A âncora não muda: o ajuste é só na data de cada ocorrência gerada, então
-- dia 31 continua voltando a 31 nos meses que têm. Cartão de crédito fica de
-- fora (a data da compra decide a fatura).

alter table public.recurrences
  add column if not exists business_day_rule text not null default 'none'
  check (business_day_rule in ('none', 'previous', 'next'));

create or replace function "public"."next_business_day"(p_date date)
returns date
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_date date := p_date;
  v_guard integer := 0;
begin
  while not public.is_business_day(v_date) and v_guard < 10 loop
    v_date := v_date + 1;
    v_guard := v_guard + 1;
  end loop;
  return v_date;
end;
$$;

create or replace function "public"."adjust_business_day"(p_date date, p_rule text)
returns date
language sql
stable
set search_path to 'public'
as $$
  select case coalesce(p_rule, 'none')
    when 'previous' then public.previous_business_day(p_date)
    when 'next' then public.next_business_day(p_date)
    else p_date
  end
$$;

create or replace function "public"."recurrence_insert_occurrence"(p_recurrence_id uuid, p_number integer, p_date date, p_amount numeric, p_done boolean, p_source text)
returns uuid
language plpgsql
set search_path to 'public'
as $$
declare
  r public.recurrences;
  v_tx_id uuid;
  v_transfer_id uuid;
  v_invoice_id uuid;
  v_total integer;
  v_date date := p_date;
begin
  select * into r from public.recurrences where id = p_recurrence_id;
  v_total := case when r.kind = 'installment' then r.total_count end;

  if r.credit_card_id is null then
    v_date := public.adjust_business_day(p_date, r.business_day_rule);
  end if;

  if r.type = 'transfer' then
    v_transfer_id := public.create_transfer(
      r.workspace_id, r.account_id, r.destination_account_id, p_amount, v_date,
      coalesce(r.merchant_name, 'Transferência'), r.notes, coalesce(p_done, false)
    );
    select origin_transaction_id into v_tx_id from public.transfers where id = v_transfer_id;
    update public.transactions
    set recurrence_id = r.id,
        installment_group_id = case when r.kind = 'installment' then r.id end,
        installment_number = p_number,
        installment_total = v_total,
        source = p_source,
        created_by = coalesce(created_by, r.created_by)
    where id in (
      select origin_transaction_id from public.transfers where id = v_transfer_id
      union all
      select destination_transaction_id from public.transfers where id = v_transfer_id
    );
  else
    if r.credit_card_id is not null then
      v_invoice_id := public.get_or_create_invoice_for_card(r.credit_card_id, v_date);
    end if;

    insert into public.transactions (
      workspace_id, account_id, credit_card_id, invoice_id, category_id,
      merchant_name, notes, amount, type, date, done,
      recurrence_id, installment_group_id, installment_number, installment_total,
      search_text, source, created_by
    ) values (
      r.workspace_id, r.account_id, r.credit_card_id, v_invoice_id, r.category_id,
      r.merchant_name, r.notes, p_amount, r.type, v_date, coalesce(p_done, false),
      r.id, case when r.kind = 'installment' then r.id end, p_number, v_total,
      r.merchant_name, p_source, r.created_by
    ) returning id into v_tx_id;

    if v_invoice_id is not null then
      update public.invoices
      set total_amount = total_amount + case when r.type = 'income' then -p_amount else p_amount end
      where id = v_invoice_id;
    end if;
  end if;

  if array_length(r.tag_ids, 1) > 0 then
    insert into public.transaction_tags (transaction_id, tag_id)
    select v_tx_id, tag_id
    from unnest(r.tag_ids) as tag_id
    where exists (select 1 from public.tags g where g.id = tag_id and g.workspace_id = r.workspace_id)
    on conflict do nothing;
  end if;

  return v_tx_id;
end;
$$;

-- Troca a regra de uma série e remarca as ocorrências ainda pendentes pela
-- data original (âncora) + a regra nova. Efetivadas não mudam.
create or replace function "public"."set_recurrence_business_day_rule"(p_recurrence_id uuid, p_rule text)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r public.recurrences;
  v_count integer;
begin
  select * into r from public.recurrences where id = p_recurrence_id;
  if r.id is null then
    raise exception 'Recorrência não encontrada';
  end if;
  if coalesce(auth.role(), '') <> 'service_role' and not public.can_write_finance(r.workspace_id) then
    raise exception 'Access denied';
  end if;
  if p_rule not in ('none', 'previous', 'next') then
    raise exception 'Regra inválida';
  end if;
  if r.credit_card_id is not null then
    raise exception 'Cartão de crédito não usa ajuste de dia útil';
  end if;

  update public.recurrences set business_day_rule = p_rule where id = r.id;

  update public.transactions t
  set date = x.new_date::timestamptz,
      due_date = x.new_date
  from (
    select t2.id,
           public.adjust_business_day(
             public.recurrence_occurrence_date(r.anchor_date, r.period, r.interval_days, t2.installment_number - r.start_number),
             p_rule
           ) as new_date
    from public.transactions t2
    where t2.recurrence_id = r.id and not t2.done and t2.installment_number is not null
  ) x
  where t.id = x.id and (t.date::date is distinct from x.new_date or t.due_date is distinct from x.new_date);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.set_recurrence_business_day_rule(uuid, text) to authenticated;
