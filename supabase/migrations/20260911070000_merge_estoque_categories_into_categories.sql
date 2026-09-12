-- Unifica categorias de estoque na mesma tabela `categories` financeira, como
-- um 3º type ('estoque') ao lado de income/expense/both — decisão do usuário
-- de gerenciar tudo numa tela só (Categories.vue ganha aba "Estoque"), em vez
-- de manter `estoque_categories` como tabela/CRUD separados.
--
-- Seguro porque toda tela/RPC que filtra categoria por type faz igualdade
-- exata (ou 'both' explícito) — nenhum lugar do financeiro varre "todas as
-- categorias" sem filtrar tipo, então linhas type='estoque' nunca aparecem
-- em pickers de transação/orçamento por engano.

alter table "public"."categories" drop constraint "categories_type_check";
alter table "public"."categories" add constraint "categories_type_check"
  check (type = any (array['income', 'expense', 'both', 'estoque']));

-- Migra as 5 categorias globais já seedadas em estoque_categories pra
-- categories (mesmo name/icon_slug/color, workspace_id preservado — todas
-- são globais hoje, mas o join abaixo cobre também uma eventual linha
-- workspace-scoped criada manualmente).
insert into public.categories (workspace_id, name, type, icon_slug, color)
select ec.workspace_id, ec.name, 'estoque', ec.icon_slug, ec.color
from public.estoque_categories ec
where not exists (
  select 1 from public.categories c
  where c.name = ec.name and c.type = 'estoque' and c.workspace_id is not distinct from ec.workspace_id
);

-- Precisa soltar a FK antiga ANTES do update — senão o valor novo (id de
-- `categories`) é rejeitado pela FK que ainda aponta pra `estoque_categories`.
alter table "public"."estoque_items" drop constraint "estoque_items_category_id_fkey";

-- Repõe estoque_items.category_id pra apontar pra linha nova (id mudou).
update public.estoque_items ei
set category_id = c.id
from public.estoque_categories ec
join public.categories c
  on c.name = ec.name and c.type = 'estoque' and c.workspace_id is not distinct from ec.workspace_id
where ei.category_id = ec.id;

alter table "public"."estoque_items" add constraint "estoque_items_category_id_fkey"
  foreign key (category_id) references public.categories(id);

drop table "public"."estoque_categories";
