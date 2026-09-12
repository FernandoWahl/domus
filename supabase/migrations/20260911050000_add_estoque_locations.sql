-- Módulo Estoque — localização do item (Geladeira, Gaveta, Armário, etc.),
-- opcional. Cadastro próprio por workspace (dicionário simples, sem
-- hierarquia — diferente de estoque_categories, que tem parent_id/seed
-- global; localização é sempre específica da casa de cada workspace).
create table "public"."estoque_locations" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
    "name" text not null,
    "created_at" timestamptz default now(),
    primary key ("id"),
    unique ("workspace_id", "name")
);
create index "idx_estoque_locations_workspace_id" on "public"."estoque_locations" using btree ("workspace_id");

alter table "public"."estoque_locations" enable row level security;
create policy "estoque_locations_workspace_access" on "public"."estoque_locations" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

-- on delete set null: apagar uma localização não é motivo pra travar nem
-- apagar o item — o campo é opcional por natureza (mesma decisão do usuário).
alter table "public"."estoque_items" add column "location_id" uuid references "public"."estoque_locations"("id") on delete set null;
create index "idx_estoque_items_location_id" on "public"."estoque_items" using btree ("location_id");
