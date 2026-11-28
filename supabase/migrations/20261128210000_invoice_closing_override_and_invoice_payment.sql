-- Fechamento por fatura (exceção) + pagamento de fatura por RPC.
--
-- 1) invoices.closing_date: exceção de fechamento SÓ daquela fatura — sem
--    mexer no padrão do cartão (closing_day / dinâmico). Semântica: ÚLTIMO
--    DIA DE COMPRAS da fatura (inclusivo). "Fechar agora" = hoje: compras de
--    hoje ainda entram nela, de amanhã em diante vão pra próxima. null = vale
--    o padrão do cartão.
--
--    compute_invoice_period_for_card passa a ser: período padrão (regra do
--    cartão, agora em compute_invoice_default_period) + ajuste pelas exceções
--    vizinhas — fatura anterior adiada (compra até a nova data fica nela) ou
--    fatura padrão antecipada (compra depois da nova data vai pra próxima).
--    Cron de fechamento, self-heal e seletor de fatura já chamam essa função,
--    então respeitam a exceção sem mudança.
--
-- 2) set_invoice_closing(invoice_id, closing_date|null, move, dry_run):
--    grava/limpa a exceção, valida que a data fica entre os fechamentos das
--    faturas vizinhas, move lançamentos avulsos que mudaram de lado (com o
--    total das faturas) e acerta o status: fecha se a data já chegou, reabre
--    se voltou pro futuro (nunca mexe em fatura paga). dry_run = só a prévia.
--
-- 3) pay_invoice(p jsonb): a mesma lógica do RegisterInvoicePaymentModal
--    (perna expense na conta + perna income no cartão ligadas em transfers,
--    saldo rolado opcional, status 'paid' quando quita) num lugar só — usada
--    pela tela e pelo Cato/MCP.
--
-- Espelhos no front: src/utils/invoicePeriodRule.ts e closingDate() em
-- src/utils/invoicePicker.ts.

alter table public.invoices add column if not exists closing_date date;

comment on column public.invoices.closing_date is
  'Exceção de fechamento só desta fatura: último dia de compras (inclusivo). null = padrão do cartão.';

-- ─── Período padrão (regra do cartão, sem exceções) ─────────────────────────
-- Corpo idêntico ao compute_invoice_period_for_card de
-- 20261128200000_fixed_closing_before_due_month.sql.
create or replace function public.compute_invoice_default_period(p_card_id uuid, p_date date, out out_month integer, out out_year integer)
  returns record
  language plpgsql
  set search_path to 'public'
as $function$
declare
  rec_card record;
  v_due_date_full date;
  v_current_invoice_closing_date date;
  v_calc_year integer;
  v_calc_month integer;
  v_closing_day integer;
  v_period date;
begin
  select * into rec_card from public.credit_cards where id = p_card_id;
  if rec_card.id is null then
    raise exception 'Cartão não encontrado';
  end if;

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
    v_closing_day := least(
      greatest(coalesce(rec_card.closing_day, 1), 1),
      extract(day from (date_trunc('month', p_date) + interval '1 month' - interval '1 day'))::integer
    );

    v_period := date_trunc('month', p_date)::date;
    if extract(day from p_date) >= v_closing_day then
      v_period := (v_period + interval '1 month')::date;
    end if;
    if coalesce(rec_card.closing_day, 1) >= coalesce(rec_card.due_day, 1) then
      v_period := (v_period + interval '1 month')::date;
    end if;

    out_month := extract(month from v_period);
    out_year := extract(year from v_period);
  end if;
end;
$function$;

-- ─── Período de uma data: padrão + exceções vizinhas ────────────────────────
CREATE OR REPLACE FUNCTION public.compute_invoice_period_for_card(p_card_id uuid, p_date date, OUT out_month integer, OUT out_year integer)
 RETURNS record
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_period date;
  v_prev date;
  v_override date;
begin
  select make_date(d.out_year, d.out_month, 1) into v_period
  from public.compute_invoice_default_period(p_card_id, p_date) d;

  -- Fatura anterior adiada: compra até a nova data ainda é dela.
  v_prev := (v_period - interval '1 month')::date;
  select closing_date into v_override from public.invoices
  where credit_card_id = p_card_id and year = extract(year from v_prev) and month = extract(month from v_prev);
  if v_override is not null and p_date <= v_override then
    v_period := v_prev;
  else
    -- Esta fatura antecipada: compra depois da nova data vai pra próxima.
    select closing_date into v_override from public.invoices
    where credit_card_id = p_card_id and year = extract(year from v_period) and month = extract(month from v_period);
    if v_override is not null and p_date > v_override then
      v_period := (v_period + interval '1 month')::date;
    end if;
  end if;

  out_month := extract(month from v_period);
  out_year := extract(year from v_period);
end;
$function$;

-- ─── Último dia de compras da fatura pela regra do cartão ──────────────────
create or replace function public.compute_invoice_default_last_day(p_card_id uuid, p_month integer, p_year integer)
  returns date
  language plpgsql
  stable
  set search_path to 'public'
as $$
declare
  rec_card record;
  v_due date;
begin
  select * into rec_card from public.credit_cards where id = p_card_id;
  if rec_card.id is null then
    raise exception 'Cartão não encontrado';
  end if;

  if rec_card.card_type = 'benefit' then
    return (make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day')::date;
  end if;

  if rec_card.is_closing_date_dynamic is true then
    begin
      v_due := make_date(p_year, p_month, rec_card.due_day);
    exception when others then
      v_due := (make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day')::date;
    end;
    -- Dinâmico: compra NO dia do fechamento ainda entra.
    return (v_due - (coalesce(rec_card.closing_days_buffer, 10) || ' days')::interval)::date;
  end if;

  -- Fixo: compra no dia do fechamento já vai pra próxima.
  return public.compute_fixed_invoice_closing_date(rec_card.closing_day, rec_card.due_day, p_month, p_year) - 1;
end;
$$;

-- Último dia de compras efetivo (exceção da fatura, senão o padrão).
create or replace function public.compute_invoice_last_day(p_card_id uuid, p_month integer, p_year integer)
  returns date
  language sql
  stable
  set search_path to 'public'
as $$
  select coalesce(
    (select i.closing_date from public.invoices i
      where i.credit_card_id = p_card_id and i.month = p_month and i.year = p_year),
    public.compute_invoice_default_last_day(p_card_id, p_month, p_year)
  )
$$;

-- ─── Fechar agora / mudar data / voltar ao padrão ───────────────────────────
create or replace function public.set_invoice_closing(
  p_invoice_id uuid,
  p_closing_date date,
  p_move_transactions boolean default true,
  p_dry_run boolean default false
) returns jsonb
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_inv record;
  v_card record;
  v_period date;
  v_prev date;
  v_next date;
  v_prev_last date;
  v_next_last date;
  v_today date := public.local_today();
  v_status text;
  v_moved integer := 0;
  v_moved_out numeric := 0;
  v_moved_in numeric := 0;
  v_items jsonb := '[]'::jsonb;
  v_result jsonb;
  r record;
  v_target uuid;
  v_delta numeric;
begin
  select * into v_inv from public.invoices where id = p_invoice_id;
  if v_inv.id is null then
    raise exception 'Fatura não encontrada';
  end if;
  if coalesce(auth.role(), '') <> 'service_role' and not public.can_write_finance(v_inv.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into v_card from public.credit_cards where id = v_inv.credit_card_id;
  if v_card.card_type = 'benefit' then
    raise exception 'Cartão de benefício não tem fechamento';
  end if;
  if v_inv.status = 'paid' then
    raise exception 'Fatura paga não muda de fechamento';
  end if;

  v_period := make_date(v_inv.year, v_inv.month, 1);
  v_prev := (v_period - interval '1 month')::date;
  v_next := (v_period + interval '1 month')::date;

  if p_closing_date is not null then
    v_prev_last := public.compute_invoice_last_day(v_card.id, extract(month from v_prev)::int, extract(year from v_prev)::int);
    v_next_last := public.compute_invoice_last_day(v_card.id, extract(month from v_next)::int, extract(year from v_next)::int);
    if p_closing_date <= v_prev_last or p_closing_date >= v_next_last then
      raise exception 'O fechamento precisa ficar entre % e % (fechamentos das faturas vizinhas)',
        to_char(v_prev_last + 1, 'DD/MM/YYYY'), to_char(v_next_last - 1, 'DD/MM/YYYY');
    end if;
  end if;

  begin
    -- Lançamentos avulsos das faturas vizinhas, com a fatura que a regra
    -- dava ANTES da mudança. Só mexe em quem estava onde a data mandava
    -- (fatura escolhida à mão fica), nunca em pagamento/estorno ligado
    -- (transfers), parcela/assinatura (recurrence_id: andam fatura a
    -- fatura) nem lançamento de sistema (saldo inicial/rolado).
    if to_regclass('pg_temp.closing_candidates') is null then
      create temp table closing_candidates (
        id uuid primary key, invoice_id uuid, day date, type text, amount numeric,
        merchant_name text, before_month int, before_year int
      ) on commit drop;
    end if;
    delete from pg_temp.closing_candidates where true;

    if p_move_transactions then
      insert into pg_temp.closing_candidates
      select t.id, t.invoice_id, (t.date at time zone 'UTC')::date, t.type, t.amount, t.merchant_name, p.out_month, p.out_year
      from public.transactions t
      join public.invoices i on i.id = t.invoice_id
      cross join lateral public.compute_invoice_period_for_card(v_card.id, (t.date at time zone 'UTC')::date) p
      where t.credit_card_id = v_card.id
        and make_date(i.year, i.month, 1) between v_prev and v_next
        and t.recurrence_id is null
        and t.merchant_name not in ('Saldo Rolado da Fatura Anterior', 'Saldo Inicial da Fatura')
        and not exists (select 1 from public.transfers tr where tr.origin_transaction_id = t.id or tr.destination_transaction_id = t.id)
        and (i.month, i.year) = (p.out_month, p.out_year);
    end if;

    update public.invoices set closing_date = p_closing_date where id = v_inv.id;

    for r in
      select c.*, p.out_month as after_month, p.out_year as after_year
      from pg_temp.closing_candidates c
      cross join lateral public.compute_invoice_period_for_card(v_card.id, c.day) p
      where (p.out_month, p.out_year) <> (c.before_month, c.before_year)
      order by c.day
    loop
      v_target := public.get_or_create_invoice_for_card_period(v_card.id, r.after_month, r.after_year);
      if (select status from public.invoices where id = v_target) = 'paid' then
        raise exception 'Lançamento de % iria pra fatura %/% que já está paga', to_char(r.day, 'DD/MM'), r.after_month, r.after_year;
      end if;
      update public.transactions set invoice_id = v_target where id = r.id;
      v_delta := case when r.type = 'expense' then r.amount else -r.amount end;
      update public.invoices set total_amount = total_amount - v_delta where id = r.invoice_id;
      update public.invoices set total_amount = total_amount + v_delta where id = v_target;

      v_moved := v_moved + 1;
      if r.invoice_id = v_inv.id then v_moved_out := v_moved_out + v_delta; else v_moved_in := v_moved_in + v_delta; end if;
      v_items := v_items || jsonb_build_object(
        'transaction_id', r.id, 'date', r.day, 'merchant_name', r.merchant_name, 'amount', r.amount, 'type', r.type,
        'from', r.before_month || '/' || r.before_year, 'to', r.after_month || '/' || r.after_year);
    end loop;

    -- Status: com exceção, fecha quando o último dia de compras chegou
    -- ("fechar agora" = hoje → já fecha) e reabre se a data voltou pro
    -- futuro. Sem exceção (voltar ao padrão), mesma regra do cron: fechada
    -- só se é anterior à fatura de hoje.
    if p_closing_date is not null then
      v_status := case when p_closing_date <= v_today then 'closed' else 'open' end;
    else
      select case when (v_inv.year, v_inv.month) < (p.out_year, p.out_month) then 'closed' else 'open' end
        into v_status
      from public.compute_invoice_period_for_card(v_card.id, v_today) p;
    end if;
    update public.invoices set status = v_status where id = v_inv.id;

    v_result := jsonb_build_object(
      'invoice_id', v_inv.id,
      'month', v_inv.month,
      'year', v_inv.year,
      'closing_date', p_closing_date,
      'last_day', public.compute_invoice_last_day(v_card.id, v_inv.month, v_inv.year),
      'default_last_day', public.compute_invoice_default_last_day(v_card.id, v_inv.month, v_inv.year),
      'status', v_status,
      'moved_count', v_moved,
      'moved_out_amount', round(v_moved_out, 2),
      'moved_in_amount', round(v_moved_in, 2),
      'moved', v_items,
      'dry_run', p_dry_run
    );

    if p_dry_run then
      raise exception using errcode = 'P0001', message = '__dry_run__';
    end if;
  exception when raise_exception then
    if sqlerrm <> '__dry_run__' then
      raise;
    end if;
  end;

  return v_result;
end;
$$;

revoke all on function public.set_invoice_closing(uuid, date, boolean, boolean) from public, anon;
grant execute on function public.set_invoice_closing(uuid, date, boolean, boolean) to authenticated, service_role;

-- ─── Pagar fatura (conta → cartão) ──────────────────────────────────────────
-- p: invoice_id, account_id, amount (padrão = total da fatura), date
-- (padrão hoje), fees, notes, roll_remainder (joga o resto na próxima
-- fatura), set_default_account (vira a conta padrão de pagamento do cartão),
-- origin ('manual'|'cato'|'mcp' → transactions.source), created_by.
create or replace function public.pay_invoice(p jsonb) returns jsonb
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_inv record;
  v_card record;
  v_account uuid := nullif(p->>'account_id', '')::uuid;
  v_amount numeric;
  v_date date := coalesce(nullif(p->>'date', '')::date, public.local_today());
  v_fees numeric := coalesce(nullif(p->>'fees', '')::numeric, 0);
  v_notes text := nullif(trim(p->>'notes'), '');
  v_roll boolean := coalesce((p->>'roll_remainder')::boolean, false);
  v_source text := coalesce(nullif(p->>'origin', ''), 'manual');
  v_created_by uuid := coalesce(nullif(p->>'created_by', '')::uuid, auth.uid());
  v_merchant text;
  v_origin_tx uuid;
  v_card_tx uuid;
  v_remainder numeric := 0;
  v_next date;
  v_next_inv uuid;
  v_new_total numeric;
  v_status text;
begin
  select * into v_inv from public.invoices where id = nullif(p->>'invoice_id', '')::uuid;
  if v_inv.id is null then
    raise exception 'Fatura não encontrada';
  end if;
  if coalesce(auth.role(), '') <> 'service_role' and not public.can_write_finance(v_inv.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into v_card from public.credit_cards where id = v_inv.credit_card_id;
  if v_card.card_type = 'benefit' then
    raise exception 'Cartão de benefício não tem fatura a pagar';
  end if;
  if v_inv.status = 'paid' then
    raise exception 'Fatura já está paga';
  end if;
  v_account := coalesce(v_account, v_card.default_payment_account_id);
  if v_account is null or not exists (
    select 1 from public.accounts a where a.id = v_account and a.workspace_id = v_inv.workspace_id
  ) then
    raise exception 'Escolha a conta de onde sai o pagamento';
  end if;

  v_amount := round(coalesce(nullif(p->>'amount', '')::numeric, v_inv.total_amount), 2);
  if v_amount is null or v_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;

  v_merchant := case when v_inv.status = 'open' then 'Adiantamento de Fatura' else 'Pagamento de Fatura' end;

  insert into public.transactions (
    workspace_id, account_id, category_id, merchant_name, amount, fees, type, date, due_date, notes, done, source, created_by
  ) values (
    v_inv.workspace_id, v_account,
    (select id from public.categories where workspace_id is null and type = 'expense' and name = 'Pagamento Cartão' limit 1),
    v_merchant, v_amount, v_fees, 'expense', v_date, v_date, v_notes, true, v_source, v_created_by
  ) returning id into v_origin_tx;

  insert into public.transactions (
    workspace_id, credit_card_id, invoice_id, category_id, merchant_name, amount, type, date, due_date, done, source, created_by
  ) values (
    v_inv.workspace_id, v_card.id, v_inv.id,
    (select id from public.categories where workspace_id is null and type = 'income' and name = 'Pagamento Antecipado' limit 1),
    v_merchant, v_amount, 'income', v_date, v_date, true, v_source, v_created_by
  ) returning id into v_card_tx;

  insert into public.transfers (workspace_id, origin_transaction_id, destination_transaction_id, description)
  values (v_inv.workspace_id, v_origin_tx, v_card_tx, v_merchant);

  v_new_total := v_inv.total_amount - v_amount;

  if v_roll and v_new_total > 0.005 then
    v_remainder := round(v_new_total, 2);
    v_next := (make_date(v_inv.year, v_inv.month, 1) + interval '1 month')::date;
    v_next_inv := public.get_or_create_invoice_for_card_period(v_card.id, extract(month from v_next)::int, extract(year from v_next)::int);
    insert into public.transactions (
      workspace_id, credit_card_id, invoice_id, merchant_name, amount, type, date, source, created_by
    ) values (
      v_inv.workspace_id, v_card.id, v_next_inv, 'Saldo Rolado da Fatura Anterior', v_remainder, 'expense', v_date, v_source, v_created_by
    );
    update public.invoices set total_amount = total_amount + v_remainder where id = v_next_inv;
    v_new_total := v_new_total - v_remainder;
  end if;

  v_status := case when v_new_total <= 0.005 then 'paid' else v_inv.status end;
  update public.invoices set total_amount = v_new_total, status = v_status where id = v_inv.id;

  if coalesce((p->>'set_default_account')::boolean, false) then
    update public.credit_cards set default_payment_account_id = v_account where id = v_card.id;
  end if;

  return jsonb_build_object(
    'invoice_id', v_inv.id, 'status', v_status, 'paid', v_amount, 'remaining', greatest(round(v_new_total, 2), 0),
    'rolled', v_remainder, 'account_transaction_id', v_origin_tx, 'card_transaction_id', v_card_tx
  );
end;
$$;

revoke all on function public.pay_invoice(jsonb) from public, anon;
grant execute on function public.pay_invoice(jsonb) to authenticated, service_role;

-- ─── Notificação "Fechamento em ..." respeita a exceção ─────────────────────
do $$
declare
  def text;
  v_old constant text := 'if inv.is_closing_date_dynamic then';
  v_new constant text := 'if inv.closing_date is not null then
          v_closing_date := inv.closing_date;
        elsif inv.is_closing_date_dynamic then';
begin
  def := pg_get_functiondef('public.generate_notifications()'::regprocedure);
  if position(v_old in def) = 0 or position('inv.closing_date is not null' in def) > 0 then
    raise exception 'generate_notifications mudou: trecho do fechamento não encontrado';
  end if;
  execute replace(def, v_old, v_new);
end $$;
