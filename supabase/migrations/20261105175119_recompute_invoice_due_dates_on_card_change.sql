-- Faturas não acompanhavam a mudança de vencimento do cartão.
--
-- `invoices.due_date` é calculado uma vez, na criação da fatura
-- (get_or_create_invoice_for_card_period → compute_invoice_due_date), com o
-- due_day / adjust_due_date_to_business_day do cartão naquele momento. Quando
-- o usuário editava o cartão (ex.: vencimento 13 → 10), as faturas já criadas
-- (aberta, fechada e as futuras geradas por parcelas) continuavam com o
-- vencimento antigo — caso real: Cartão C6 com faturas vencendo 13/11 e 14/12
-- e cartão configurado pra dia 10.
--
-- Correção: trigger AFTER UPDATE em credit_cards que, quando due_day ou
-- adjust_due_date_to_business_day mudam, recalcula o due_date de todas as
-- faturas NÃO pagas do cartão usando a mesma função da criação
-- (compute_invoice_due_date), então o resultado é idêntico ao de uma fatura
-- criada do zero com a configuração nova.
--
-- Fica de fora só fatura paga — histórico, vencimento real já aconteceu.
--
-- Não mexe em status nem no período (mês/ano) das faturas: só a data de
-- vencimento. Mudança de closing_day/closing_days_buffer afeta só em qual
-- fatura caem lançamentos novos, não o vencimento.

create or replace function public.recompute_card_invoice_due_dates()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  update public.invoices i
  set due_date = public.compute_invoice_due_date(
        new.due_day, new.adjust_due_date_to_business_day, i.month, i.year)
  where i.credit_card_id = new.id
    and i.status <> 'paid'
    and i.due_date is distinct from public.compute_invoice_due_date(
        new.due_day, new.adjust_due_date_to_business_day, i.month, i.year);

  return new;
end;
$function$;

drop trigger if exists trg_recompute_invoice_due_dates on public.credit_cards;

create trigger trg_recompute_invoice_due_dates
after update of due_day, adjust_due_date_to_business_day on public.credit_cards
for each row
when (
  new.due_day is not null
  and (old.due_day is distinct from new.due_day
       or old.adjust_due_date_to_business_day is distinct from new.adjust_due_date_to_business_day)
)
execute function public.recompute_card_invoice_due_dates();

-- Backfill: alinha faturas não pagas que já estão divergentes hoje (mesma
-- regra do trigger), pra não depender do usuário re-salvar o cartão.
update public.invoices i
set due_date = public.compute_invoice_due_date(c.due_day, c.adjust_due_date_to_business_day, i.month, i.year)
from public.credit_cards c
where c.id = i.credit_card_id
  and c.due_day is not null
  and i.status <> 'paid'
  and i.due_date is distinct from public.compute_invoice_due_date(c.due_day, c.adjust_due_date_to_business_day, i.month, i.year);
