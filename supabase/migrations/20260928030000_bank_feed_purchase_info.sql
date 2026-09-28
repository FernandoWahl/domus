-- Open Finance: dados da compra parcelada no cartão, vindos da Pluggy
-- (creditCardMetadata.totalAmount / purchaseDate). Mostrados em
-- Lançamentos › A conferir ("parcela 2/6 de R$ 966,00 · compra em 12/07").
-- Preenche o que já chegou a partir do raw.

alter table public.bank_feed_entries
  add column installment_total_amount numeric(14,2),
  add column purchase_date date;

update public.bank_feed_entries set
  installment_total_amount = abs(nullif(raw #>> '{creditCardMetadata,totalAmount}', '')::numeric),
  purchase_date = left(nullif(raw #>> '{creditCardMetadata,purchaseDate}', ''), 10)::date
where raw ? 'creditCardMetadata';
