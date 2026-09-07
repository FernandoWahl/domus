-- 1) Extrai a lógica de "qual mês/ano é a fatura pra essa data" de
--    get_or_create_invoice_for_card pra uma função reutilizável (mesmo
--    algoritmo, fechamento fixo ou dinâmico, sem nenhuma mudança de regra).
create or replace function "public"."compute_invoice_period_for_card"(
    "p_card_id" uuid,
    "p_date" date,
    out "out_month" integer,
    out "out_year" integer
)
    language plpgsql
    set search_path to 'public'
    as $$
declare
  rec_card record;
  v_due_date_full date;
  v_current_invoice_closing_date date;
  v_calc_year integer;
  v_calc_month integer;
begin
  select * into rec_card from public.credit_cards where id = p_card_id;
  if rec_card.id is null then
    raise exception 'Cartão não encontrado';
  end if;

  if rec_card.is_closing_date_dynamic is true then
    v_calc_year := extract(year from p_date);
    v_calc_month := extract(month from p_date);

    begin
       v_due_date_full := make_date(v_calc_year, v_calc_month, rec_card.due_day);
    exception when others then
       v_due_date_full := (date_trunc('month', p_date) + interval '1 month' - interval '1 day')::date;
    end;

    if rec_card.due_day < extract(day from p_date) then
       v_due_date_full := v_due_date_full + interval '1 month';
    end if;

    v_current_invoice_closing_date := v_due_date_full - (coalesce(rec_card.closing_days_buffer, 10) || ' days')::interval;

    if p_date > v_current_invoice_closing_date then
       out_month := extract(month from (v_due_date_full + interval '1 month'));
       out_year := extract(year from (v_due_date_full + interval '1 month'));
    else
       out_month := extract(month from v_due_date_full);
       out_year := extract(year from v_due_date_full);
    end if;
  else
    if extract(day from p_date) >= rec_card.closing_day then
      out_month := extract(month from p_date) + 1;
      out_year := extract(year from p_date);
      if out_month > 12 then
        out_month := 1;
        out_year := out_year + 1;
      end if;
    else
      out_month := extract(month from p_date);
      out_year := extract(year from p_date);
    end if;
  end if;
end;
$$;

-- 2) Extrai o cálculo de due_date (dia de vencimento + regra de dia útil) de
--    get_or_create_invoice_for_card, também pra reuso.
create or replace function "public"."compute_invoice_due_date"(
    "p_due_day" integer,
    "p_adjust_to_business_day" boolean,
    "p_month" integer,
    "p_year" integer
) returns date
    language plpgsql
    set search_path to 'public'
    as $$
declare
  v_due_date_full date;
  v_dow integer;
begin
  begin
    v_due_date_full := make_date(p_year, p_month, p_due_day);
  exception when others then
    v_due_date_full := (make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day')::date;
  end;

  if p_adjust_to_business_day is true then
    v_dow := extract(isodow from v_due_date_full);
    if v_dow = 6 then
      v_due_date_full := v_due_date_full + interval '2 days';
    elsif v_dow = 7 then
      v_due_date_full := v_due_date_full + interval '1 day';
    end if;
  end if;

  return v_due_date_full;
end;
$$;

-- 3) get_or_create_invoice_for_card reescrita pra usar os helpers acima +
--    "self-heal": toda vez que resolve/cria a fatura de uma data, também
--    FECHA (status='closed', nunca 'paid' — pagamento é evento separado,
--    feito por transação de verdade) qualquer fatura ANTERIOR ao período de
--    HOJE deste cartão que ainda esteja 'open' (nunca mexe em 'paid').
--    Faturas futuras (ex: parcelamento) continuam 'open' até chegar a vez
--    delas — só fatura passada não pode ficar 'open' pra sempre, que era o
--    bug (múltiplas faturas abertas pro mesmo cartão).
drop function if exists "public"."get_or_create_invoice_for_card"("p_card_id" uuid, "p_date" date);
create or replace function "public"."get_or_create_invoice_for_card"("p_card_id" uuid, "p_date" date) returns uuid
    language plpgsql
    set search_path to 'public'
    as $$
declare
  rec_card record;
  v_target_month integer;
  v_target_year integer;
  v_today_month integer;
  v_today_year integer;
  v_invoice_id uuid;
  v_due_date_full date;
begin
  select * into rec_card from public.credit_cards where id = p_card_id;
  if rec_card.id is null then
    raise exception 'Cartão não encontrado';
  end if;

  select out_month, out_year into v_target_month, v_target_year
  from public.compute_invoice_period_for_card(p_card_id, p_date);

  select id into v_invoice_id
  from public.invoices
  where credit_card_id = p_card_id and month = v_target_month and year = v_target_year;

  if v_invoice_id is null then
    v_due_date_full := public.compute_invoice_due_date(rec_card.due_day, rec_card.adjust_due_date_to_business_day, v_target_month, v_target_year);

    insert into public.invoices (workspace_id, credit_card_id, month, year, status, due_date, total_amount)
    values (rec_card.workspace_id, p_card_id, v_target_month, v_target_year, 'open', v_due_date_full, 0)
    returning id into v_invoice_id;
  end if;

  select out_month, out_year into v_today_month, v_today_year
  from public.compute_invoice_period_for_card(p_card_id, current_date);

  update public.invoices
  set status = 'closed'
  where credit_card_id = p_card_id
    and status = 'open'
    and (year, month) < (v_today_year, v_today_month);

  return v_invoice_id;
end;
$$;

-- 4) Nova RPC: pega/cria a fatura de um cartão por mês/ano DIRETO (sem
--    inferir a partir de uma data de compra) — usada pelo seletor explícito
--    de fatura no CardTransactionModal.vue (12 meses pra trás / 12 pra
--    frente). Fatura nova cujo período já ficou no passado (relativo a
--    hoje) já nasce 'closed' em vez de 'open' — nunca 'paid' (só o fluxo de
--    pagamento de verdade seta isso).
create or replace function "public"."get_or_create_invoice_for_card_period"(
    "p_card_id" uuid,
    "p_month" integer,
    "p_year" integer
) returns uuid
    language plpgsql
    set search_path to 'public'
    as $$
declare
  rec_card record;
  v_invoice_id uuid;
  v_due_date_full date;
  v_today_month integer;
  v_today_year integer;
  v_initial_status text;
begin
  select * into rec_card from public.credit_cards where id = p_card_id;
  if rec_card.id is null then
    raise exception 'Cartão não encontrado';
  end if;

  select id into v_invoice_id
  from public.invoices
  where credit_card_id = p_card_id and month = p_month and year = p_year;

  if v_invoice_id is not null then
    return v_invoice_id;
  end if;

  select out_month, out_year into v_today_month, v_today_year
  from public.compute_invoice_period_for_card(p_card_id, current_date);

  v_initial_status := case when (p_year, p_month) < (v_today_year, v_today_month) then 'closed' else 'open' end;
  v_due_date_full := public.compute_invoice_due_date(rec_card.due_day, rec_card.adjust_due_date_to_business_day, p_month, p_year);

  insert into public.invoices (workspace_id, credit_card_id, month, year, status, due_date, total_amount)
  values (rec_card.workspace_id, p_card_id, p_month, p_year, v_initial_status, v_due_date_full, 0)
  returning id into v_invoice_id;

  update public.invoices
  set status = 'closed'
  where credit_card_id = p_card_id
    and status = 'open'
    and (year, month) < (v_today_year, v_today_month);

  return v_invoice_id;
end;
$$;

-- 5) Backfill pontual: aplica o mesmo self-heal (só fecha, nunca paga) em
--    toda fatura já existente na base local, pra não depender de esperar
--    alguém chamar a RPC de novo pra cada cartão.
do $$
declare
  r record;
  v_month integer;
  v_year integer;
begin
  for r in select id from public.credit_cards loop
    select out_month, out_year into v_month, v_year
    from public.compute_invoice_period_for_card(r.id, current_date);

    update public.invoices
    set status = 'closed'
    where credit_card_id = r.id
      and status = 'open'
      and (year, month) < (v_year, v_month);
  end loop;
end $$;
