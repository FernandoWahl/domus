-- Dados nutricionais/rótulos do Open Food Facts (nutriscore, nova, tabela
-- nutricional, ingredientes, alérgenos, selos) pra aba de detalhes do item.
-- Guardado no próprio item (não em product_catalog) porque product_catalog
-- é cache global sem policy de UPDATE pro client (ver comentário em
-- 20260911010000_add_estoque_module.sql — evita um usuário sobrescrever o
-- cache de outro); estoque_items já tem RLS por workspace_id, então o
-- "buscar/sobrescrever" fica seguro sendo por item.
alter table "public"."estoque_items"
  add column "off_nutrition" jsonb,
  add column "off_nutrition_fetched_at" timestamptz;
