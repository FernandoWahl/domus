-- Categoria global "Pagamento de Cartão" — usada quando uma conta bancária
-- paga uma fatura de cartão de crédito (seed simula isso pras faturas
-- antigas; a feature de "Registrar Pagamento" de verdade fica pra depois).
insert into public.categories (name, description, is_essential, type, icon_slug, color) values
  ('Pagamento de Cartão', 'Pagamento de fatura de cartão de crédito', true, 'expense', 'md-creditcard', '#0ea5e9');
