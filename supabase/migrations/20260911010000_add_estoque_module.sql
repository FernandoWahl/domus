-- Módulo Estoque (despensa/casa) — fatia 1: schema base + RLS + seed de
-- categorias globais. RPCs de saldo/consumo/avisos, storage e frontend vêm
-- em migrations/PRs seguintes (plano em ~/.claude/plans/lazy-leaping-dahl.md).

-- Catálogo global (cache OpenFoodFacts) — sem workspace_id, só produtos com
-- match confirmado na API. Cadastro manual (EAN não encontrado, ou sem EAN)
-- NUNCA entra aqui — fica isolado em estoque_items do workspace.
create table "public"."product_catalog" (
    "id" uuid default gen_random_uuid() not null,
    "ean" text not null,
    "product_name" text,
    "brand" text,
    "quantity_value" numeric,
    "quantity_unit" text,
    "categories_tags" text[],
    "image_url" text,
    "raw_response" jsonb,
    "created_by" uuid references "public"."profiles"("id"),
    "created_at" timestamptz default now(),
    "updated_at" timestamptz default now(),
    primary key ("id"),
    unique ("ean"),
    -- EAN/UPC só tem 8/12/13/14 dígitos — validação barata pra reduzir o
    -- risco de lixo no cache global (insert é aberto a qualquer authenticated,
    -- só a checagem de formato + created_by evita poluir o catálogo de todo
    -- mundo; ver policies abaixo, mesmo espírito do fix de "institutions" em
    -- 20260904160000_fix_p0_security_findings.sql).
    constraint "product_catalog_ean_format_check" check (ean ~ '^[0-9]{8,14}$')
);
create index "idx_product_catalog_ean" on "public"."product_catalog" using btree ("ean");

-- Categorias de estoque (dedicada — "categories" financeira tem type check
-- acoplado a budgets/monthly_category_spending, misturar domínio quebraria).
create table "public"."estoque_categories" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid references "public"."workspaces"("id"),
    "name" text not null,
    "parent_id" uuid references "public"."estoque_categories"("id"),
    "icon_slug" text,
    "color" text,
    "created_at" timestamptz default now(),
    primary key ("id")
);
create index "idx_estoque_categories_workspace_id" on "public"."estoque_categories" using btree ("workspace_id");
create index "idx_estoque_categories_parent_id" on "public"."estoque_categories" using btree ("parent_id");

-- Item de estoque (produto cadastrado no workspace)
create table "public"."estoque_items" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
    "created_by" uuid references "public"."profiles"("id"),
    "name" text not null,
    "brand" text,
    "ean" text,
    "unit" text not null default 'un',
    "category_id" uuid references "public"."estoque_categories"("id"),
    "product_catalog_id" uuid references "public"."product_catalog"("id"),
    "source" text default 'manual' not null,
    "image_path" text,          -- path no bucket estoque-items, não URL pública (bucket privado)
    "min_quantity" numeric default 0,
    "notes" text,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "estoque_items_source_check" check (source = any (array['openfoodfacts', 'manual'])),
    constraint "estoque_items_min_quantity_check" check (min_quantity >= 0)
);
create index "idx_estoque_items_workspace_id" on "public"."estoque_items" using btree ("workspace_id");
create index "idx_estoque_items_category_id" on "public"."estoque_items" using btree ("category_id");
create index "idx_estoque_items_brand_lower" on "public"."estoque_items" using btree ("workspace_id", (lower(brand)));
create index "idx_estoque_items_ean" on "public"."estoque_items" using btree ("ean");

-- Lotes (N por item, cada um com validade e quantidade próprias)
create table "public"."estoque_lotes" (
    "id" uuid default gen_random_uuid() not null,
    "item_id" uuid not null references "public"."estoque_items"("id") on delete cascade,
    "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,  -- desnormalizado p/ RLS/índice direto
    "quantity" numeric not null,
    "expiration_date" date,          -- nullable: nem tudo tem validade (ex: detergente)
    "purchased_at" date default current_date,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "estoque_lotes_quantity_check" check (quantity >= 0)
);
create index "idx_estoque_lotes_item_id" on "public"."estoque_lotes" using btree ("item_id");
create index "idx_estoque_lotes_workspace_id" on "public"."estoque_lotes" using btree ("workspace_id");
create index "idx_estoque_lotes_expiration" on "public"."estoque_lotes" using btree ("expiration_date")
    where (expiration_date is not null and quantity > 0);

-- Movimentações (auditoria entrada/saída/ajuste, source extensível p/ IA/scan)
create table "public"."estoque_movements" (
    "id" uuid default gen_random_uuid() not null,
    "item_id" uuid not null references "public"."estoque_items"("id") on delete cascade,
    "lote_id" uuid references "public"."estoque_lotes"("id") on delete set null,
    "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
    "created_by" uuid references "public"."profiles"("id"),
    "type" text not null,             -- 'in' | 'out' | 'adjustment'
    "quantity" numeric not null,
    "source" text default 'manual' not null,  -- 'manual' | 'ia' | 'scan'
    "notes" text,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "estoque_movements_type_check" check (type = any (array['in', 'out', 'adjustment'])),
    constraint "estoque_movements_source_check" check (source = any (array['manual', 'ia', 'scan'])),
    constraint "estoque_movements_quantity_check" check (quantity > 0)
);
create index "idx_estoque_movements_item_id" on "public"."estoque_movements" using btree ("item_id");
create index "idx_estoque_movements_workspace_id" on "public"."estoque_movements" using btree ("workspace_id");
create index "idx_estoque_movements_created_at" on "public"."estoque_movements" using btree ("created_at" desc);

-- Tags (junção, mesmo padrão de transaction_tags + fix RESTRICT já aplicado)
create table "public"."estoque_item_tags" (
    "item_id" uuid not null references "public"."estoque_items"("id") on delete cascade,
    "tag_id" uuid not null references "public"."tags"("id") on delete restrict,
    primary key ("item_id", "tag_id")
);
create index "idx_estoque_item_tags_tag_id" on "public"."estoque_item_tags" using btree ("tag_id");

-- ============================================================================
-- RLS
-- ============================================================================
alter table "public"."product_catalog" enable row level security;
alter table "public"."estoque_categories" enable row level security;
alter table "public"."estoque_items" enable row level security;
alter table "public"."estoque_lotes" enable row level security;
alter table "public"."estoque_movements" enable row level security;
alter table "public"."estoque_item_tags" enable row level security;

-- product_catalog: leitura livre (cache compartilhado). Insert exige
-- created_by = próprio usuário (evita spoofing); sem policy de UPDATE/DELETE
-- pra client — nunca sobrescreve o achado de outro usuário (o fluxo de
-- "achou EAN já cacheado" é select-then-reuse, não upsert; um segundo scan
-- do mesmo EAN só reaproveita a linha existente). Corrigir/expirar cache
-- errado fica pra uma rotina admin futura, não client direto — mesma lição
-- do fix de "institutions" em 20260904160000_fix_p0_security_findings.sql
-- (insert aberto sem dono virou vandalismo do catálogo global).
create policy "product_catalog_select" on "public"."product_catalog" for select
  using ((select auth.role()) = 'authenticated');
create policy "product_catalog_insert" on "public"."product_catalog" for insert
  with check ((select auth.role()) = 'authenticated' and created_by = (select auth.uid()));

-- estoque_categories: mesmo padrão de "categories" (select libera linha
-- global; insert/update/delete exigem workspace_id preenchido + membership).
create policy "estoque_categories_select" on "public"."estoque_categories" for select using (
  workspace_id is null or public.is_workspace_member(workspace_id)
);
create policy "estoque_categories_insert" on "public"."estoque_categories" for insert with check (
  workspace_id is not null and public.is_workspace_member(workspace_id)
);
create policy "estoque_categories_update" on "public"."estoque_categories" for update using (
  workspace_id is not null and public.is_workspace_member(workspace_id)
);
create policy "estoque_categories_delete" on "public"."estoque_categories" for delete using (
  workspace_id is not null and public.is_workspace_member(workspace_id)
);

-- estoque_items / estoque_lotes / estoque_movements: policy única por
-- workspace, mesmo padrão de accounts/credit_cards/tags.
create policy "estoque_items_workspace_access" on "public"."estoque_items" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "estoque_lotes_workspace_access" on "public"."estoque_lotes" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "estoque_movements_workspace_access" on "public"."estoque_movements" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

create policy "estoque_item_tags_workspace_access" on "public"."estoque_item_tags" for all
  using (exists (select 1 from public.estoque_items ei where ei.id = item_id and public.is_workspace_member(ei.workspace_id)))
  with check (exists (select 1 from public.estoque_items ei where ei.id = item_id and public.is_workspace_member(ei.workspace_id)));

-- ============================================================================
-- Seed — categorias globais (workspace_id null, visíveis a todo mundo)
-- ============================================================================
insert into "public"."estoque_categories" ("workspace_id", "name", "icon_slug", "color") values
  (null, 'Alimentos', 'fa-apple-alt', '#f59e0b'),
  (null, 'Limpeza', 'fa-spray-can', '#3b82f6'),
  (null, 'Higiene', 'fa-pump-soap', '#10b981'),
  (null, 'Bebidas', 'fa-wine-bottle', '#8b5cf6'),
  (null, 'Outros', 'fa-box', '#71717a');
