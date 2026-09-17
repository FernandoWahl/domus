-- Categorização opcional de objetivos — mesmo padrão usado pra unificar
-- categorias de estoque (migration 20260911070000): novo type ('goal') na
-- tabela `categories` compartilhada, em vez de uma tabela própria.
alter table "public"."categories" drop constraint "categories_type_check";
alter table "public"."categories" add constraint "categories_type_check"
  check (type = any (array['income', 'expense', 'both', 'estoque', 'goal']));

alter table "public"."goals"
  add column "category_id" uuid references public.categories(id) on delete set null;
