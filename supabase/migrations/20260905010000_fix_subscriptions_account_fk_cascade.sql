-- Mesma classe de bug do fix anterior (20260905000000), só que do lado da
-- conta: subscriptions_account_id_fkey usava ON DELETE SET NULL. Parecia
-- razoável (é o que existe pra outras FKs opcionais), mas sub_source_check
-- exige exatamente um entre account_id/credit_card_id não nulo — numa
-- assinatura vinculada a conta, credit_card_id já é null, então zerar
-- account_id também deixa os dois nulos e quebra a check constraint na
-- hora do DELETE (erro 23514 "sub_source_check", visto ao excluir uma conta
-- com assinatura vinculada).
--
-- Troca pra CASCADE, mesma decisão e mesmo motivo do fix do cartão: uma
-- assinatura paga por uma conta que não existe mais não faz sentido ficar
-- órfã, e cascade já é o comportamento usado pra fatura/transações do
-- cartão.
alter table "public"."subscriptions" drop constraint "subscriptions_account_id_fkey";
alter table "public"."subscriptions" add constraint "subscriptions_account_id_fkey"
    foreign key ("account_id") references "public"."accounts"("id") on delete cascade;
