-- Fechamento de fatura (self-heal) só rodava DENTRO de
-- get_or_create_invoice_for_card/_period — ou seja, só quando alguma ação
-- acontecia naquele cartão (compra, pagamento, abrir seletor de fatura).
-- Cartão parado (sem nenhuma transação nova) fica com fatura 'open' pra
-- sempre no banco, mesmo já tendo passado o fechamento há meses — nada
-- força a atualização. Mesmo bug de "função de manutenção existe mas nunca
-- roda sozinha" do process_subscriptions.
--
-- Extrai a lógica do backfill pontual (fim de
-- 20260906050000_add_invoice_period_rpc_and_self_heal.sql) pra uma função
-- reutilizável e agenda ela — mesma regra de sempre: só FECHA fatura
-- passada 'open' (nunca mexe em 'closed'/'paid', nunca fecha fatura
-- atual/futura).
create or replace function "public"."close_overdue_invoices"() returns void
    language plpgsql
    set search_path to 'public'
    as $$
declare
  r record;
  v_month integer;
  v_year integer;
begin
  for r in select id from public.credit_cards where archived = false loop
    select out_month, out_year into v_month, v_year
    from public.compute_invoice_period_for_card(r.id, current_date);

    update public.invoices
    set status = 'closed'
    where credit_card_id = r.id
      and status = 'open'
      and (year, month) < (v_year, v_month);
  end loop;
end;
$$;

select
  cron.schedule(
    'close-overdue-invoices',
    '50 5 * * *', -- todo dia às 5h50, um pouco antes de process-subscriptions (6h)
    'select public.close_overdue_invoices();'
  );
