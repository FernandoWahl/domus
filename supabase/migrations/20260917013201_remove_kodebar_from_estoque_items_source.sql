-- Reverte 20260916184718: Kodebar foi removido do projeto, source volta a
-- aceitar só os valores usados de fato.
alter table "public"."estoque_items" drop constraint "estoque_items_source_check";
alter table "public"."estoque_items"
  add constraint "estoque_items_source_check"
  check (source = any (array['openfoodfacts', 'manual']));
