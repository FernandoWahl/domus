-- Descrição pra IA em localizações e marcas de estoque — mesmo papel de
-- tags.ai_instructions/categories.ai_instructions
-- (20260909060000_add_ai_instructions_to_categories_and_tags.sql): dica que
-- vai no prompt quando a IA escolhe o local de um item
-- (suggest-estoque-item-location) ou categoriza/etiqueta itens da marca.
alter table "public"."estoque_locations" add column "ai_instructions" text;
alter table "public"."estoque_brands" add column "ai_instructions" text;
