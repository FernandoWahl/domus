-- Marca de item de estoque vira cadastro próprio (dicionário, mesmo padrão
-- de estoque_locations) em vez de coluna texto livre — decisão do usuário
-- pra ganhar CRUD de verdade (renomear/mesclar duplicata etc), evolução já
-- prevista no plano original ("evoluir pra tabela dedicada só se precisar
-- merge de duplicatas").
create table "public"."estoque_brands" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
    "name" text not null,
    "created_at" timestamptz default now(),
    primary key ("id"),
    unique ("workspace_id", "name")
);
create index "idx_estoque_brands_workspace_id" on "public"."estoque_brands" using btree ("workspace_id");

alter table "public"."estoque_brands" enable row level security;
create policy "estoque_brands_workspace_access" on "public"."estoque_brands" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

-- Migra os valores de texto já existentes em estoque_items.brand pra linhas
-- de estoque_brands (1 por combinação workspace+nome distinta).
insert into public.estoque_brands (workspace_id, name)
select distinct workspace_id, brand from public.estoque_items where brand is not null;

alter table "public"."estoque_items" add column "brand_id" uuid references "public"."estoque_brands"("id") on delete set null;
create index "idx_estoque_items_brand_id" on "public"."estoque_items" using btree ("brand_id");

update public.estoque_items ei
set brand_id = eb.id
from public.estoque_brands eb
where eb.workspace_id = ei.workspace_id and eb.name = ei.brand;

alter table "public"."estoque_items" drop column "brand";
drop index if exists "public"."idx_estoque_items_brand_lower";
