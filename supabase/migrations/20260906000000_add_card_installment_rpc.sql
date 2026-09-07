-- Parcelamento é conceito de cartão de crédito, não de conta bancária.
-- create_installment_transaction (conta) segue existindo pra não quebrar
-- histórico já lançado, mas a tela deixa de oferecer parcelamento por conta —
-- só por cartão daqui pra frente, usando esta função nova.
create or replace function "public"."create_installment_transaction_card"(
    "p_workspace_id" uuid,
    "p_credit_card_id" uuid,
    "p_category_id" uuid,
    "p_merchant_name" text,
    "p_amount_total" numeric,
    "p_installments_count" integer,
    "p_first_purchase_date" date,
    "p_description" text
) returns uuid
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
declare
  v_group_id uuid := gen_random_uuid();
  v_installment_amount numeric;
  v_remainder numeric;
  v_current_date date;
  v_final_amount numeric;
  v_invoice_id uuid;
  i integer;
begin
  v_installment_amount := trunc(p_amount_total / p_installments_count, 2);
  v_remainder := p_amount_total - (v_installment_amount * p_installments_count);
  v_current_date := p_first_purchase_date;

  for i in 1..p_installments_count loop
    if i = 1 then
      v_final_amount := v_installment_amount + v_remainder;
    else
      v_final_amount := v_installment_amount;
    end if;

    v_invoice_id := public.get_or_create_invoice_for_card(p_credit_card_id, v_current_date);

    insert into public.transactions (
      workspace_id, credit_card_id, invoice_id, category_id,
      merchant_name, amount, type, date,
      installment_group_id, installment_number, installment_total,
      search_text
    ) values (
      p_workspace_id, p_credit_card_id, v_invoice_id, p_category_id,
      p_merchant_name, v_final_amount, 'expense', v_current_date,
      v_group_id, i, p_installments_count,
      p_merchant_name || ' (Parcela ' || i || '/' || p_installments_count || ')'
    );

    update public.invoices
    set total_amount = total_amount + v_final_amount
    where id = v_invoice_id;

    v_current_date := v_current_date + interval '1 month';
  end loop;

  return v_group_id;
end;
$$;
