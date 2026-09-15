-- Replanejamento das categorias globais padrão (workspace_id null), a
-- pedido do usuário: toda categoria ganha uma subcategoria "Outros",
-- pesquisa de categorias comuns de apps de finança pessoal BR (Pets,
-- Presentes/Doações, Cuidados Pessoais, Dívidas/Empréstimos, Transferência)
-- pra cobrir lacunas, e reorganização de hierarquia (Streaming -> sub de
-- Lazer, Contas Fixas ganha descrição/subcategorias).
--
-- Só ADD e MOVE (update de parent_id) — nada é apagado. Categoria
-- existente referenciada por transactions/budgets/subscriptions via FK
-- nunca é removida aqui; ids preservados o tempo todo. Todo insert é
-- idempotente (where not exists), seguro rodar de novo.

-- ============================================================================
-- 1) Streaming vira subcategoria de Lazer (hoje é pai sem sub nenhuma; a
--    cor já bate — ambos usam o mesmo verde #10b981 do seed original).
-- ============================================================================
do $$
declare
  v_lazer_id uuid;
begin
  select id into v_lazer_id from public.categories
  where name = 'Lazer' and type = 'expense' and workspace_id is null limit 1;

  update public.categories set parent_id = v_lazer_id
  where name = 'Streaming' and type = 'expense' and workspace_id is null and parent_id is null;
end $$;

-- ============================================================================
-- 2) Contas Fixas ganha descrição (hoje null) — repropósito pra contas
--    recorrentes que não são de Moradia (Energia/Água/Internet já moram lá).
-- ============================================================================
update public.categories
set description = 'Telefone, seguros e mensalidades recorrentes fora de Moradia'
where name = 'Contas Fixas' and type = 'expense' and workspace_id is null and description is null;

-- ============================================================================
-- 3) "Outros" pros pais existentes que já têm subcategoria mas nunca tiveram
--    um "Outros" — cobre os dois lados de Cartão de Crédito/Ajuste de Saldo
--    (cada um existe 1x por tipo, mesmo nome, ids diferentes).
-- ============================================================================
do $$
declare
  r record;
begin
  for r in
    select id as parent_id, name as parent_name, type as parent_type, color
    from public.categories
    where workspace_id is null
      and parent_id is null
      and type in ('income', 'expense')
      and name in ('Alimentação', 'Transporte', 'Moradia', 'Saúde', 'Lazer', 'Cartão de Crédito', 'Ajuste de Saldo', 'Salário', 'Freelance', 'Investimentos', 'Vendas')
  loop
    if not exists (
      select 1 from public.categories where parent_id = r.parent_id and name = 'Outros' and workspace_id is null
    ) then
      insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
      values (null, 'Outros', 'Demais itens de ' || r.parent_name, false, r.parent_type, r.parent_id, 'md-morehoriz', r.color);
    end if;
  end loop;
end $$;

-- ============================================================================
-- 4) Subcategorias novas pros pais existentes que hoje não têm nenhuma.
-- ============================================================================
do $$
declare
  v_id uuid;
begin
  select id into v_id from public.categories where name = 'Educação' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#3b82f6'
  from (values
    ('Mensalidade/Escola', 'Mensalidade escolar ou faculdade', true, 'md-school'),
    ('Cursos', 'Cursos livres e capacitação', false, 'md-menubook'),
    ('Material Didático', 'Livros e material escolar', false, 'md-book'),
    ('Outros', 'Demais itens de Educação', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);

  select id into v_id from public.categories where name = 'Vestuário' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#f59e0b'
  from (values
    ('Roupas', null, false, 'md-checkroom'),
    ('Calçados', null, false, 'md-footprint'),
    ('Acessórios', null, false, 'md-watch'),
    ('Outros', 'Demais itens de Vestuário', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);

  select id into v_id from public.categories where name = 'Tecnologia' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#6366f1'
  from (values
    ('Eletrônicos', 'Celular, computador, gadgets', false, 'md-devices'),
    ('Software/Apps', 'Assinaturas de software e apps', false, 'md-apps'),
    ('Outros', 'Demais itens de Tecnologia', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);

  select id into v_id from public.categories where name = 'Serviços' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#84cc16'
  from (values
    ('Limpeza', 'Diarista, faxina', false, 'md-cleaningservices'),
    ('Manutenção/Reparos', 'Serviços de manutenção em geral', false, 'md-handyman'),
    ('Outros', 'Demais itens de Serviços', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);

  select id into v_id from public.categories where name = 'Impostos' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#dc2626'
  from (values
    ('IPVA', 'Imposto sobre veículo', true, 'md-directionscar'),
    ('IRPF', 'Imposto de renda pessoa física', true, 'md-receiptlong'),
    ('Outros', 'Demais itens de Impostos', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);

  select id into v_id from public.categories where name = 'Contas Fixas' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#ef4444'
  from (values
    ('Telefone/Celular', 'Plano de telefonia', true, 'md-phoneiphone'),
    ('Seguros', 'Seguro de vida, residencial, veicular', false, 'md-shield'),
    ('Outros', 'Demais itens de Contas Fixas', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);
end $$;

-- ============================================================================
-- 5) Categorias novas de topo (achados na pesquisa de apps de finança
--    pessoal BR — Organizze, Minhas Economias) + suas subcategorias.
-- ============================================================================

-- Transferência (despesa: dinheiro enviado a terceiros) — mesmo padrão de
-- duplicidade por tipo já usado em Ajuste de Saldo/Cartão de Crédito
-- (categoria é de um tipo só; 'both' existe no schema mas Categories.vue não
-- trata esse tipo na tela de gestão, então evitado aqui de propósito).
do $$
declare
  v_id uuid;
begin
  insert into public.categories (name, description, is_essential, type, icon_slug, color)
  select 'Transferência', 'Dinheiro enviado a outra pessoa (Pix, TED, empréstimo concedido)', false, 'expense', 'md-swaphoriz', '#06b6d4'
  where not exists (select 1 from public.categories where name = 'Transferência' and type = 'expense' and workspace_id is null);

  select id into v_id from public.categories where name = 'Transferência' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#06b6d4'
  from (values
    ('Pix/TED Enviado', 'Transferência enviada a outra pessoa', false, 'md-send'),
    ('Empréstimo Concedido', 'Dinheiro emprestado a alguém', false, 'md-handshake'),
    ('Outros', 'Demais transferências enviadas', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);
end $$;

-- Transferência (receita: dinheiro recebido de terceiros)
do $$
declare
  v_id uuid;
begin
  insert into public.categories (name, description, is_essential, type, icon_slug, color)
  select 'Transferência', 'Dinheiro recebido de outra pessoa (Pix, TED, empréstimo devolvido, reembolso)', false, 'income', 'md-swaphoriz', '#06b6d4'
  where not exists (select 1 from public.categories where name = 'Transferência' and type = 'income' and workspace_id is null);

  select id into v_id from public.categories where name = 'Transferência' and type = 'income' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'income', v_id, x.icon_slug, '#06b6d4'
  from (values
    ('Pix/TED Recebido', 'Transferência recebida de outra pessoa', false, 'md-callreceived'),
    ('Empréstimo Devolvido', 'Dinheiro emprestado que voltou', false, 'md-handshake'),
    ('Reembolso', 'Reembolso de gasto adiantado', false, 'md-currencyexchange'),
    ('Outros', 'Demais transferências recebidas', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);
end $$;

-- Pets
do $$
declare
  v_id uuid;
begin
  insert into public.categories (name, description, is_essential, type, icon_slug, color)
  select 'Pets', 'Gastos com animais de estimação', false, 'expense', 'md-pets', '#d946ef'
  where not exists (select 1 from public.categories where name = 'Pets' and type = 'expense' and workspace_id is null);

  select id into v_id from public.categories where name = 'Pets' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#d946ef'
  from (values
    ('Veterinário', 'Consultas, vacinas, exames', false, 'md-medicalservices'),
    ('Ração e Petshop', 'Ração, banho, tosa, acessórios', false, 'md-shoppingbag'),
    ('Outros', 'Demais gastos com pets', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);
end $$;

-- Presentes e Doações
do $$
declare
  v_id uuid;
begin
  insert into public.categories (name, description, is_essential, type, icon_slug, color)
  select 'Presentes e Doações', 'Presentes dados e doações', false, 'expense', 'md-cardgiftcard', '#fbbf24'
  where not exists (select 1 from public.categories where name = 'Presentes e Doações' and type = 'expense' and workspace_id is null);

  select id into v_id from public.categories where name = 'Presentes e Doações' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#fbbf24'
  from (values
    ('Presentes', 'Presentes pra outras pessoas', false, 'md-redeem'),
    ('Doações', 'Doações e caridade', false, 'md-volunteeractivism'),
    ('Outros', 'Demais presentes e doações', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);
end $$;

-- Cuidados Pessoais
do $$
declare
  v_id uuid;
begin
  insert into public.categories (name, description, is_essential, type, icon_slug, color)
  select 'Cuidados Pessoais', 'Higiene, estética e bem-estar', false, 'expense', 'md-spa', '#f472b6'
  where not exists (select 1 from public.categories where name = 'Cuidados Pessoais' and type = 'expense' and workspace_id is null);

  select id into v_id from public.categories where name = 'Cuidados Pessoais' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#f472b6'
  from (values
    ('Cabelo/Estética', 'Salão, barbearia, estética', false, 'md-contentcut'),
    ('Higiene Pessoal', 'Produtos de higiene', false, 'md-soap'),
    ('Outros', 'Demais cuidados pessoais', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);
end $$;

-- Dívidas e Empréstimos (diferente de Transferência: aqui é a quitação de
-- dívida/financiamento próprio, não dinheiro passando pra outra pessoa)
do $$
declare
  v_id uuid;
begin
  insert into public.categories (name, description, is_essential, type, icon_slug, color)
  select 'Dívidas e Empréstimos', 'Pagamento de dívidas, financiamentos e empréstimos próprios', false, 'expense', 'md-requestquote', '#7c2d12'
  where not exists (select 1 from public.categories where name = 'Dívidas e Empréstimos' and type = 'expense' and workspace_id is null);

  select id into v_id from public.categories where name = 'Dívidas e Empréstimos' and type = 'expense' and workspace_id is null limit 1;
  insert into public.categories (workspace_id, name, description, is_essential, type, parent_id, icon_slug, color)
  select null, x.name, x.description, x.is_essential, 'expense', v_id, x.icon_slug, '#7c2d12'
  from (values
    ('Empréstimo Pessoal', 'Parcela de empréstimo pessoal', true, 'md-accountbalancewallet'),
    ('Financiamento', 'Financiamento de veículo/imóvel', true, 'md-carcrash'),
    ('Juros/Multas', 'Juros e multas por atraso', false, 'md-warning'),
    ('Outros', 'Demais dívidas e empréstimos', false, 'md-morehoriz')
  ) as x(name, description, is_essential, icon_slug)
  where not exists (select 1 from public.categories c2 where c2.parent_id = v_id and c2.name = x.name and c2.workspace_id is null);
end $$;
