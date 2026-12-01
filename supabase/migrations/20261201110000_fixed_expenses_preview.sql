-- Gastos fixos: prévia do mês seguinte e geração no dia 15.
--
-- - is_preview: relatório de um mês que ainda não chegou, feito com os dados do
--   mês atual. É substituído pelo relatório de verdade daquele mês, que o cron
--   grava no dia 15 (mesma linha: unique workspace_id + month).
-- - Cron: dia 15, 10:00 UTC (07:00 de Brasília), no meio do mês. A edge
--   function grava o relatório do mês atual e a prévia do mês seguinte.

alter table public.fixed_expense_reports add column is_preview boolean not null default false;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'fixed-expenses-report') then
    perform cron.unschedule('fixed-expenses-report');
  end if;
  perform cron.schedule('fixed-expenses-report', '0 10 15 * *', 'select public.trigger_fixed_expenses_report()');
end;
$$;
