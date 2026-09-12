-- Localização/marca ganham cor, pra tela de Cadastros seguir o mesmo padrão
-- visual de Tags.vue (bolinha colorida no card + color picker no modal).
alter table "public"."estoque_locations" add column "color" text default '#6366f1';
alter table "public"."estoque_brands" add column "color" text default '#6366f1';
