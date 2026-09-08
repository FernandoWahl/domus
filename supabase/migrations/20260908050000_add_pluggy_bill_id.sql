-- Pluggy tem uma entidade Bill (fatura) de verdade — GET /bills?accountId=,
-- com dueDate/billClosingDate/totalAmount reais do banco — e cada transação
-- de cartão pode vir com creditCardMetadata.billId apontando pra ela. Isso é
-- MUITO melhor que inferir o mês da fatura pela data da compra (que não
-- reflete corretamente ciclo de fechamento/virada de mês real). pluggy_bill_id
-- guarda essa referência pra idempotência: mesma fatura da Pluggy sempre cai
-- na mesma linha de invoices, nunca duplica.
alter table "public"."invoices"
  add column "pluggy_bill_id" text,
  add constraint "invoices_pluggy_bill_id_key" unique ("pluggy_bill_id");
