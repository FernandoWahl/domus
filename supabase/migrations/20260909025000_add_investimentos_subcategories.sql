-- Subcategorias de receita dentro de "Investimentos" (globais, workspace_id
-- null), seguindo padrão de hierarquia via parent_id já usado nas categorias
-- de despesa (Alimentação > Supermercado, etc).
do $$
declare
  v_parent_id uuid;
begin
  select id into v_parent_id
  from public.categories
  where name = 'Investimentos' and type = 'income' and workspace_id is null
  limit 1;

  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color) values
    (null, 'Dividendos', 'Proventos de ações e FIIs', false, 'income', v_parent_id, 'md-payments', '#7c3aed'),
    (null, 'Bolsa de Valores', 'Ganho de capital com ações', false, 'income', v_parent_id, 'md-showchart', '#7c3aed'),
    (null, 'Criptomoedas', 'Ganho/venda de criptoativos', false, 'income', v_parent_id, 'md-currencybitcoin', '#7c3aed'),
    (null, 'Renda Fixa', 'CDB, LCI/LCA, Tesouro Direto', false, 'income', v_parent_id, 'md-accountbalance', '#7c3aed'),
    (null, 'Fundos Imobiliários', 'Rendimento mensal de FIIs', false, 'income', v_parent_id, 'md-apartment', '#7c3aed'),
    (null, 'Poupança', 'Juros/rendimento de poupança', false, 'income', v_parent_id, 'md-savings', '#7c3aed');
end $$;
