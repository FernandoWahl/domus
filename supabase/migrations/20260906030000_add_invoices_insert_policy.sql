-- invoices tem policy de select/update por membership de workspace, mas
-- nunca teve policy de insert — get_or_create_invoice_for_card (chamada por
-- funções invoker-rights como create_installment_transaction_card e pelo
-- fluxo de criação de despesa/estorno de cartão em CardTransactionModal.vue)
-- faz "insert into invoices" quando a fatura do mês ainda não existe, e sem
-- essa policy o RLS rejeita o insert pra qualquer usuário comum (só
-- funcionava de dentro de create_credit_card_complete, que é security
-- definer). Corrige o gap seguindo o mesmo padrão de membership já usado nas
-- outras policies desta tabela.
create policy "Users insert invoices in their workspace" on "public"."invoices" for insert with check (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = invoices.workspace_id and workspace_members.user_id = (select auth.uid())
));
