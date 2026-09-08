-- Categoria global "Cartão de Crédito" com subcategorias Estorno, Pagamento
-- Cartão e Pagamento Antecipado. Categorias são efetivamente de um tipo só
-- (income/expense) — Categories.vue filtra a árvore inteira (pai+filhos) por
-- tipo, e um filho de tipo diferente do pai simplesmente não aparece em
-- nenhuma aba. Como as 3 subcategorias se dividem entre expense (pagamento
-- que sai da conta) e income (crédito que abate a fatura — estorno ou
-- pagamento antecipado), usa 2 categorias-pai "Cartão de Crédito" (uma por
-- tipo), mesmo padrão de duplicidade por tipo já usado em "Ajuste de Saldo".
do $$
declare
  v_parent_expense_id uuid;
  v_parent_income_id uuid;
  v_old_category_id uuid;
begin
  insert into public.categories (name, description, is_essential, type, icon_slug, color)
  values ('Cartão de Crédito', 'Pagamentos de fatura de cartão de crédito', true, 'expense', 'md-creditcard', '#0ea5e9')
  returning id into v_parent_expense_id;

  insert into public.categories (name, description, is_essential, type, icon_slug, color)
  values ('Cartão de Crédito', 'Créditos automáticos de cartão de crédito (estorno/pagamento)', true, 'income', 'md-creditcard', '#0ea5e9')
  returning id into v_parent_income_id;

  -- "Pagamento de Cartão" (migration 20260906060000) vira subcategoria
  -- "Pagamento Cartão" — renomeia em vez de duplicar pra não perder o
  -- category_id já usado em transações existentes.
  select id into v_old_category_id
  from public.categories
  where workspace_id is null and type = 'expense' and name = 'Pagamento de Cartão';

  if v_old_category_id is not null then
    update public.categories
    set name = 'Pagamento Cartão', parent_id = v_parent_expense_id
    where id = v_old_category_id;
  else
    insert into public.categories (name, description, is_essential, type, parent_id, icon_slug, color)
    values ('Pagamento Cartão', 'Pagamento de fatura de cartão de crédito', true, 'expense', v_parent_expense_id, 'md-creditcard', '#0ea5e9');
  end if;

  insert into public.categories (name, description, is_essential, type, parent_id, icon_slug, color) values
    ('Estorno', 'Estorno de compra no cartão de crédito', false, 'income', v_parent_income_id, 'md-replay', '#10b981'),
    ('Pagamento Antecipado', 'Crédito recebido na fatura (pagamento/adiantamento)', true, 'income', v_parent_income_id, 'md-paid', '#10b981');
end $$;
