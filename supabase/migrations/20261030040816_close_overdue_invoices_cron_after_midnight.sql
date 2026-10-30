-- Fechamento de fatura rodava 05:50 GMT (02:50 Brasília): a fatura que
-- fechou no dia anterior ficava "aberta" na madrugada inteira. Roda agora
-- 03:30 GMT = 00:30 Brasília (current_date do banco já é o dia novo).
select cron.alter_job(
  (select jobid from cron.job where jobname = 'close-overdue-invoices'),
  schedule := '30 3 * * *'
);
