-- Data de efetivação (transactions.date) é só DIA; a hora fica na Data de
-- Lançamento (transactions.created_at).
--
-- Convenção do app: dia sem hora é gravado como 00:00 UTC (o formulário manda
-- 'YYYY-MM-DD'). Caminhos que mandam timestamp real (now(), new Date()
-- .toISOString() — Saldo Inicial, Ajuste de Saldo, Cato, Open Finance) caíam
-- no dia seguinte quando lançados entre 21h e 0h de Brasília. Este trigger
-- normaliza: valor com hora vira o dia de Brasília às 00:00 UTC; valor já em
-- 00:00 UTC (dia puro) fica como está.
--
-- Não troca o tipo da coluna para `date`: views (monthly_category_spending,
-- budget_status) e dezenas de filtros no front/edge functions comparam
-- `date` com timestamps — a normalização dá o mesmo efeito sem quebrá-los.
-- Nome do trigger ordena antes de trg_normalize_transaction_due_date, que
-- deriva due_date de `date`.

create or replace function public.normalize_transaction_effective_date() returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if NEW.date is not null
     and NEW.date <> date_trunc('day', NEW.date at time zone 'UTC') at time zone 'UTC' then
    NEW.date := ((NEW.date at time zone 'America/Sao_Paulo')::date)::timestamp at time zone 'UTC';
  end if;
  return NEW;
end;
$$;

create trigger trg_normalize_effective_date
  before insert or update of date on public.transactions
  for each row execute function public.normalize_transaction_effective_date();

-- Corrige as já gravadas com hora (o trigger normaliza no próprio UPDATE).
update public.transactions
set date = date
where date <> date_trunc('day', date at time zone 'UTC') at time zone 'UTC';
