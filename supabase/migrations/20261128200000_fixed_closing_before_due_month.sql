-- Fechamento fixo no mês ANTERIOR ao vencimento (ex.: fecha 29, vence 4).
--
-- Caso real: Cartão Mercado Pago fecha dia 29 e vence dia 4 do mês seguinte
-- (fatura 12/2026: fecha 29/11, vence 04/12; fatura 01/2027: fecha 29/12,
-- vence 04/01). Não é "vencimento − N dias" (o intervalo varia 5/6 dias com o
-- tamanho do mês), é dia fixo — mas o modo fixo de
-- compute_invoice_period_for_card supunha fechamento e vencimento no MESMO
-- mês (ex.: C6 fecha 1, vence 10): compra em 15/11 ia pra fatura 11/2026
-- (vence 04/11) em vez de 12/2026 — sempre um mês atrasada.
--
-- Regra nova (modo fixo):
--   * closing_day >= due_day → o fechamento da fatura M é no mês M-1, então
--     a fatura calculada anda +1 mês (Invoices.vue já exibia o fechamento
--     assim, com monthOffset -1).
--   * Dia de fechamento inexistente no mês (29/30/31 em fevereiro etc.) vira o
--     último dia do mês — antes a fatura simplesmente não fechava naquele mês.
--   * Compra NO dia do fechamento continua indo pra próxima fatura (igual
--     antes).
-- Cartões com closing_day < due_day e dia existente: resultado idêntico ao
-- anterior. Fechamento dinâmico e benefício: inalterados.
--
-- Espelhos no front (mudar junto): src/utils/invoicePeriodRule.ts e
-- closingDate() em src/utils/invoicePicker.ts.

-- ─── Helper: data de fechamento (modo fixo) da fatura mês/ano ───────────────
create or replace function public.compute_fixed_invoice_closing_date(
  p_closing_day integer,
  p_due_day integer,
  p_month integer,
  p_year integer
) returns date
  language plpgsql
  immutable
  set search_path to 'public'
as $$
declare
  v_month_start date := make_date(p_year, p_month, 1);
  v_last_day integer;
begin
  if coalesce(p_closing_day, 1) >= coalesce(p_due_day, 1) then
    v_month_start := (v_month_start - interval '1 month')::date;
  end if;
  v_last_day := extract(day from (v_month_start + interval '1 month' - interval '1 day'))::integer;
  return v_month_start + (least(greatest(coalesce(p_closing_day, 1), 1), v_last_day) - 1);
end;
$$;

-- ─── Período da fatura de uma data ───────────────────────────────────────────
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
  v_closing_day integer;
  v_period date;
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
    -- Fechamento deste mês do calendário (dia inexistente → último dia).
    v_closing_day := least(
      greatest(coalesce(rec_card.closing_day, 1), 1),
      extract(day from (date_trunc('month', p_date) + interval '1 month' - interval '1 day'))::integer
    );

    v_period := date_trunc('month', p_date)::date;
    if extract(day from p_date) >= v_closing_day then
      v_period := (v_period + interval '1 month')::date;
    end if;
    -- Fecha no mês anterior ao vencimento → a fatura é a do mês seguinte.
    if coalesce(rec_card.closing_day, 1) >= coalesce(rec_card.due_day, 1) then
      v_period := (v_period + interval '1 month')::date;
    end if;

    out_month := extract(month from v_period);
    out_year := extract(year from v_period);
  end if;
end;
$function$;

-- ─── Notificação "Fechamento em ..." usa a mesma regra ──────────────────────
-- Troca só o trecho do modo fixo no corpo atual de generate_notifications
-- (mesmo padrão de 20260929040000_workspace_roles.sql).
do $$
declare
  def text;
  v_old_select constant text := 'c.closing_days_buffer, c.closing_day';
  v_new_select constant text := 'c.closing_days_buffer, c.closing_day, c.due_day as card_due_day';
  v_old_calc constant text := 'v_closing_date := make_date(inv.year, inv.month, inv.closing_day);';
  v_new_calc constant text := 'v_closing_date := public.compute_fixed_invoice_closing_date(inv.closing_day, inv.card_due_day, inv.month, inv.year);';
begin
  def := pg_get_functiondef('public.generate_notifications()'::regprocedure);
  if position(v_old_select in def) = 0 or position(v_old_calc in def) = 0 then
    raise exception 'generate_notifications mudou: trecho do fechamento fixo não encontrado';
  end if;
  def := replace(def, v_old_select, v_new_select);
  def := replace(def, v_old_calc, v_new_calc);
  execute def;
end $$;
