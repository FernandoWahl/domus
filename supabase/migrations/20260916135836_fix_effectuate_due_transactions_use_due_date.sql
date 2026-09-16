-- Campo errado: olhava transactions.date (Data Efetivação) em vez de
-- due_date (Vencimento). O Vencimento é quem deve disparar a efetivação;
-- ao efetivar, a Data Efetivação passa a valer o mesmo dia do Vencimento
-- (default combinado com o front — ver TransactionModal.vue/
-- CardTransactionModal.vue, onDoneToggle e o check no handleSubmit).
create or replace function "public"."effectuate_due_transactions"() returns void
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
begin
  update public.transactions
  set done = true,
      date = due_date::timestamptz
  where done = false
    and due_date is not null
    and due_date <= current_date;
end;
$$;
