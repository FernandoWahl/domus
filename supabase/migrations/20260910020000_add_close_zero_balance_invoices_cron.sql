-- Fatura fechada que chega a R$0,00 (pagamento total já lançado, ou nunca
-- teve gasto) ficava presa em "closed" pra sempre — não tem como o usuário
-- marcar como paga pelo formulário de pagamento (o campo de valor não aceita
-- 0). Corrige sozinho 1x/dia: fatura fechada com saldo zerado vira "paid".
create or replace function "public"."close_zero_balance_invoices"() returns void
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
begin
  update public.invoices
  set status = 'paid'
  where status = 'closed' and total_amount <= 0.005;
end;
$$;

select
  cron.schedule(
    'close-zero-balance-invoices',
    '0 12 * * *', -- meio-dia, longe dos outros jobs de manhã cedo
    'select public.close_zero_balance_invoices();'
  );
