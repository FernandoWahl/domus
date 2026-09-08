-- process_subscriptions() existia mas nunca foi agendada (só "cleanup-chat"
-- tinha cron) — nenhuma assinatura vencida virava transação de verdade.
-- Corrige bugs da função original e agenda ela.
--
-- Bugs corrigidos:
-- 1) Não setava subscription_id na transação criada — perdia o rastro de
--    qual assinatura gerou qual lançamento.
-- 2) Assinatura de cartão (credit_card_id) não resolvia invoice_id nem
--    atualizava invoices.total_amount — a cobrança nunca entrava em
--    nenhuma fatura (mesma convenção do resto do app: invoices.total_amount
--    não tem trigger, todo insert de transação linkada precisa somar à mão).
-- 3) new_date calculado DEPOIS do insert, sem "else" — frequência fora de
--    'monthly'/'yearly'/'weekly' deixava next_due_date NULL, travando a
--    assinatura pra sempre (nunca mais processada, silenciosamente).
create or replace function "public"."process_subscriptions"() returns void
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
declare
  sub record;
  new_date date;
  v_invoice_id uuid;
begin
  for sub in select * from public.subscriptions where active = true and next_due_date <= now()::date loop

    if sub.frequency = 'monthly' then
      new_date := sub.next_due_date + interval '1 month';
    elsif sub.frequency = 'yearly' then
      new_date := sub.next_due_date + interval '1 year';
    elsif sub.frequency = 'weekly' then
      new_date := sub.next_due_date + interval '1 week';
    else
      raise warning 'Assinatura % (%) com frequência desconhecida "%" — pulando.', sub.id, sub.name, sub.frequency;
      continue;
    end if;

    v_invoice_id := null;
    if sub.credit_card_id is not null then
      v_invoice_id := public.get_or_create_invoice_for_card(sub.credit_card_id, sub.next_due_date);
    end if;

    insert into public.transactions (
      workspace_id, account_id, credit_card_id, invoice_id, category_id, subscription_id,
      merchant_name, amount, type, date, search_text
    ) values (
      sub.workspace_id, sub.account_id, sub.credit_card_id, v_invoice_id, sub.category_id, sub.id,
      sub.name, sub.amount, 'expense', sub.next_due_date,
      'Assinatura Recorrente: ' || sub.name
    );

    if v_invoice_id is not null then
      update public.invoices set total_amount = total_amount + sub.amount where id = v_invoice_id;
    end if;

    update public.subscriptions set next_due_date = new_date where id = sub.id;

  end loop;
end;
$$;

select
  cron.schedule(
    'process-subscriptions',
    '0 6 * * *', -- todo dia às 6h
    'select public.process_subscriptions();'
  );
