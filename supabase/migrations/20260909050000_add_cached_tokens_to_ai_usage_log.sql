-- Cached tokens (prompt caching) da OpenRouter — usado na tela de Usage
-- (KPI "Cached Tokens", padrão 9Router). Nullable: modelos/providers sem
-- suporte a prompt caching não retornam esse campo.
alter table "public"."ai_usage_log" add column "cached_tokens" integer;
