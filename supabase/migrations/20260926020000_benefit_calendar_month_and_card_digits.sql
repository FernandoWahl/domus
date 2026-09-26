-- Cartão de benefício sem fechamento/vencimento + vários finais de cartão.
--
-- 1. Benefício: a fatura é sempre o mês do calendário da compra. Fechamento e
--    vencimento somem da tela; no banco ficam fixos (fecha 1, vence 31 = último
--    dia) só pra satisfazer as colunas NOT NULL e dar um due_date coerente.
-- 2. credit_cards.last_4_digits vira text[]: o formulário sempre deixou
--    adicionar mais de um final (cartão físico + virtual, adicional...), mas
--    a coluna era um texto só e o front gravava apenas o primeiro.

-- ─── Finais do cartão: text → text[] ───────────────────────────────────────
-- Aceita "1234", "1234, 5678" e o legado '["1234"]' (bug antigo do front que
-- gravava o array serializado como texto).
create or replace function public.parse_last_4_digits(p_value text) returns text[]
language sql immutable
as $$
  -- Mantém a ordem digitada, sem repetir.
  select nullif(array(
    select d from (
      select d, min(n) as n
      from regexp_split_to_table(regexp_replace(coalesce(p_value, ''), '[\[\]" ]', '', 'g'), ',') with ordinality as t(d, n)
      where d ~ '^\d{4}$'
      group by d
    ) s
    order by n
  ), '{}'::text[])
$$;

alter table public.credit_cards
  alter column last_4_digits type text[] using public.parse_last_4_digits(last_4_digits);

alter table public.credit_cards
  drop constraint if exists credit_cards_last_4_digits_check,
  add constraint credit_cards_last_4_digits_check check (
    last_4_digits is null
    or (cardinality(last_4_digits) > 0 and array_to_string(last_4_digits, ',') ~ '^\d{4}(,\d{4})*$')
  );

-- Mesma assinatura (o front manda "1234,5678"); só converte ao gravar.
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
      p_workspace_id, 'Saldo Inicial da Fatura', p_initial_balance, v_today, 'expense', v_invoice_id, v_card_id, null
    );

    update public.invoices
    set total_amount = total_amount + p_initial_balance
    where id = v_invoice_id;
  end if;

  return json_build_object('id', v_card_id, 'invoice_id', v_invoice_id);
end;
$function$;

-- ─── Benefício: fatura = mês do calendário ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.compute_invoice_period_for_card(p_card_id uuid, p_date date, OUT out_month integer, OUT out_year integer)
 RETURNS record
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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

  -- Cartão de benefício: a "fatura" é o mês do calendário (não tem
  -- fechamento nem vencimento de verdade).
  if rec_card.card_type = 'benefit' then
    out_month := extract(month from p_date);
    out_year := extract(year from p_date);
    return;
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
$function$;

update public.credit_cards
set closing_day = 1, due_day = 31, is_closing_date_dynamic = false,
    closing_days_buffer = null, adjust_due_date_to_business_day = false
where card_type = 'benefit';

-- Faturas de benefício já criadas: vencimento no último dia do próprio mês.
update public.invoices i
set due_date = (make_date(i.year, i.month, 1) + interval '1 month - 1 day')::date
from public.credit_cards c
where c.id = i.credit_card_id and c.card_type = 'benefit';

create or replace function public.create_benefit_credit_card(p jsonb) returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_workspace_id uuid := (p->>'workspace_id')::uuid;
  v_card_id uuid;
  v_invoice_id uuid;
  v_initial numeric := coalesce((p->>'initial_balance')::numeric, 0);
begin
  if not public.is_workspace_member(v_workspace_id) then
    raise exception 'Access denied';
  end if;

  insert into public.credit_cards (
    workspace_id, name, brand, color, limit_amount, closing_day, due_day,
    default_payment_account_id, institution_id,
    adjust_due_date_to_business_day, is_closing_date_dynamic, closing_days_buffer,
    is_main, last_4_digits,
    card_type, benefit_amount, benefit_day, benefit_adjust_to_business_day
  ) values (
    v_workspace_id, p->>'name', coalesce(p->>'brand', 'outros'), coalesce(p->>'color', '#000000'), 0,
    1, 31,
    null, null,
    false, false, null,
    coalesce((p->>'is_main')::boolean, false), public.parse_last_4_digits(p->>'last_4_digits'),
    'benefit', coalesce((p->>'benefit_amount')::numeric, 0), (p->>'benefit_day')::int,
    coalesce((p->>'benefit_adjust_to_business_day')::boolean, true)
  ) returning id into v_card_id;

  v_invoice_id := public.get_or_create_invoice_for_card(v_card_id, public.local_today());

  if v_initial > 0 then
    insert into public.transactions (
      workspace_id, credit_card_id, invoice_id, category_id, merchant_name,
      amount, type, date, done, search_text, source, created_by
    ) values (
      v_workspace_id, v_card_id, null, public.benefit_credit_category_id(), 'Saldo inicial',
      v_initial, 'income', public.local_today(), true, 'Saldo inicial ' || (p->>'name'), 'manual', auth.uid()
    );
  end if;

  return json_build_object('id', v_card_id, 'invoice_id', v_invoice_id);
end;
$$;
