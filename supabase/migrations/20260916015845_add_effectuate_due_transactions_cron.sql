-- Transação pendente (done = false) com Data Efetivação (transactions.date)
-- chegando no dia deve virar efetivada sozinha, sem depender do usuário
-- abrir e salvar o registro de novo. O front já efetiva na hora quando o
-- usuário salva com data de hoje/passado (TransactionModal / CardTransactionModal);
-- esse cron cobre o caso de transação agendada que fica parada sem edição
-- manual até o dia chegar.
create or replace function "public"."effectuate_due_transactions"() returns void
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
begin
  update public.transactions
  set done = true
  where done = false
    and date::date <= current_date;
end;
$$;

select
  cron.schedule(
    'effectuate-due-transactions',
    '5 3 * * *', -- todo dia às 3h05, antes do generate_notifications (3h10)
    'select public.effectuate_due_transactions();'
  );
