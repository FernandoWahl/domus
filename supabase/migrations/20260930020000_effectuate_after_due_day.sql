-- Pendente só vira efetivado depois que o dia do vencimento passa (virada
-- de 00:00 do dia seguinte, horário de Brasília). Antes, `due_date <= hoje`
-- efetivava no próprio dia: um lançamento pendente com vencimento hoje já
-- nascia efetivado no insert, e o cron das 00:05 efetivava o que vence no
-- dia que estava só começando.

create or replace function "public"."normalize_transaction_due_date"()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if coalesce(NEW.done, false) = false then
    if NEW.due_date is null and NEW.date is not null then
      NEW.due_date := (NEW.date at time zone 'UTC')::date;
    end if;
    -- Lançamento retroativo (venceu antes de hoje) entra já efetivado.
    if TG_OP = 'INSERT' and NEW.due_date is not null and NEW.due_date < public.local_today() then
      NEW.done := true;
    end if;
  end if;
  return NEW;
end;
$$;

-- Cron effectuate-due-transactions (00:05 de Brasília): efetiva o que venceu
-- até ontem.
create or replace function "public"."effectuate_due_transactions"()
returns void
language plpgsql
set search_path to 'public', 'extensions'
as $$
begin
  update public.transactions
  set done = true,
      date = due_date::timestamptz
  where done = false
    and due_date is not null
    and due_date < public.local_today();
end;
$$;
