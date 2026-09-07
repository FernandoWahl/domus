-- Categorias globais "Ajuste de Saldo" (income + expense) — usadas pelo
-- fluxo de Reajustar Saldo (BalanceAdjustmentModal): opção "O app vai criar
-- uma transação" grava direto com essa categoria, e as opções "Eu mesmo
-- quero criar"/"Vou criar uma transferência" já casam por nome via o
-- best-effort match existente em TransactionModal.vue (busca por categoria
-- cujo nome contém "ajuste" pro tipo da transação).
insert into public.categories (name, description, is_essential, type, icon_slug, color) values
  ('Ajuste de Saldo', 'Correção manual de saldo de conta', false, 'income', 'md-tune', '#64748b'),
  ('Ajuste de Saldo', 'Correção manual de saldo de conta', false, 'expense', 'md-tune', '#64748b');
