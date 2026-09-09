-- Contexto extra opcional pra IA de categorização/tagueamento usar além do
-- nome (ex: "Uber, 99, combustível, estacionamento" numa categoria
-- "Transporte") — aumenta a taxa de acerto sem depender só do nome exato.
alter table "public"."categories" add column "ai_instructions" text;
alter table "public"."tags" add column "ai_instructions" text;
