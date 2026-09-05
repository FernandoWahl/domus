-- deleteCard() em CreditCards.vue só apaga o cartão e conta com o banco
-- cascatear o resto ("O SQL cuidará do resto (faturas e transações)") — isso
-- já funciona pra invoices/transactions (FK com ON DELETE CASCADE), mas
-- subscriptions_credit_card_id_fkey foi criada sem nenhuma ação, então excluir
-- um cartão com assinatura vinculada quebra com erro de FK cru pro usuário.
--
-- Não dá pra usar ON DELETE SET NULL aqui (como foi feito pra account_id):
-- sub_source_check exige exatamente um entre account_id/credit_card_id não
-- nulo, então zerar só credit_card_id deixaria os dois nulos e violaria essa
-- check constraint. CASCADE é a opção coerente com o resto do cartão (fatura
-- e transações também somem junto) e com a intenção já registrada no código.
alter table "public"."subscriptions" drop constraint "subscriptions_credit_card_id_fkey";
alter table "public"."subscriptions" add constraint "subscriptions_credit_card_id_fkey"
    foreign key ("credit_card_id") references "public"."credit_cards"("id") on delete cascade;
