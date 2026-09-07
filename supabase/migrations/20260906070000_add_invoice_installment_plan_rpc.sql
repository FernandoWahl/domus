-- Parcelar Fatura — transforma o restante de uma fatura (após entrada
-- opcional) em N parcelas futuras, uma por fatura. "Juros" aqui não é uma
-- taxa configurada em lugar nenhum do app — é só a diferença entre o que o
-- usuário decidiu pagar no total (p_installment_amount * count) e o que
-- realmente restava na fatura de origem; se for negativa, é um desconto
-- (estorno) aplicado na própria fatura de origem. Pagamento (entrada) nunca
-- muda status da fatura — só total_amount (mesma regra do pagamento normal).
create or replace function "public"."create_invoice_installment_plan"(
    "p_workspace_id" uuid,
    "p_credit_card_id" uuid,
    "p_invoice_id" uuid,
    "p_down_payment_account_id" uuid,
    "p_down_payment_amount" numeric,
    "p_installment_amount" numeric,
    "p_installments_count" integer,
    "p_first_installment_date" date,
    "p_notes" text default null
) returns uuid
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
declare
  v_group_id uuid := gen_random_uuid();
  v_invoice_status text;
  v_invoice_total numeric;
  v_remaining numeric;
  v_total_repayment numeric;
  v_juros numeric;
  v_current_date date;
  v_target_invoice_id uuid;
  v_target_month integer;
  v_target_year integer;
  v_final_amount numeric;
  v_payment_category_id uuid;
  i integer;
begin
  select status, total_amount into v_invoice_status, v_invoice_total
  from public.invoices where id = p_invoice_id;
  if v_invoice_status is null then
    raise exception 'Fatura não encontrada';
  end if;

  select id into v_payment_category_id
  from public.categories
  where workspace_id is null and type = 'expense' and name = 'Pagamento de Cartão';

  -- Entrada (opcional) — mesma semântica de "Registrar Pagamento": cria a
  -- transação de pagamento na conta e desconta da fatura de origem, sem
  -- mexer no status dela.
  if p_down_payment_amount > 0 then
    if p_down_payment_account_id is null then
      raise exception 'Selecione a conta pra pagar a entrada';
    end if;

    insert into public.transactions (
      workspace_id, account_id, category_id, merchant_name, amount, type, date, notes, search_text
    ) values (
      p_workspace_id, p_down_payment_account_id, v_payment_category_id, 'Entrada Parcelamento de Fatura', p_down_payment_amount, 'expense', p_first_installment_date, p_notes, 'Entrada Parcelamento de Fatura'
    );

    update public.invoices set total_amount = total_amount - p_down_payment_amount where id = p_invoice_id;
  end if;

  v_remaining := v_invoice_total - p_down_payment_amount;
  v_total_repayment := p_installment_amount * p_installments_count;
  v_juros := v_total_repayment - v_remaining;

  -- Juros negativo = usuário parcelou por menos do que devia — a diferença
  -- é um desconto extra (estorno) na fatura de origem.
  if v_juros < 0 then
    update public.invoices set total_amount = total_amount + v_juros where id = p_invoice_id;
  end if;

  v_current_date := p_first_installment_date;
  for i in 1..p_installments_count loop
    v_current_date := v_current_date + interval '1 month';
    v_final_amount := p_installment_amount;

    select out_month, out_year into v_target_month, v_target_year
    from public.compute_invoice_period_for_card(p_credit_card_id, v_current_date);

    v_target_invoice_id := public.get_or_create_invoice_for_card_period(p_credit_card_id, v_target_month, v_target_year);

    insert into public.transactions (
      workspace_id, credit_card_id, invoice_id, merchant_name, amount, type, date,
      installment_group_id, installment_number, installment_total, search_text
    ) values (
      p_workspace_id, p_credit_card_id, v_target_invoice_id, 'Parcelamento de Fatura', v_final_amount, 'expense', v_current_date,
      v_group_id, i, p_installments_count,
      'Parcelamento de Fatura (Parcela ' || i || '/' || p_installments_count || ')'
    );

    update public.invoices
    set total_amount = total_amount + v_final_amount
    where id = v_target_invoice_id;
  end loop;

  return v_group_id;
end;
$$;
