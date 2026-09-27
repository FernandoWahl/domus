-- CORREÇÃO DE SEGURANÇA: a migration 20260926050000_category_overrides
-- recriou a view budget_status com "create or replace view" SEM
-- "with (security_invoker = true)" — o Postgres zera as opções da view, que
-- passou a rodar como o dono (ignorando RLS). Como anon/authenticated têm
-- SELECT nela, dava pra ler orçamentos de outros workspaces pela API.
-- Todas as definições anteriores (initial_schema, 20260907*) eram
-- security_invoker.
alter view "public"."budget_status" set (security_invoker = true);

-- Reforços apontados pelo linter do Supabase nas funções novas das regras:
-- 1) search_path fixo nas funções SQL imutáveis (sem dependência de schema
--    do chamador);
alter function "public"."normalize_rule_text"(text) set search_path to 'public';
alter function "public"."rule_filters_match"(text, numeric, numeric, uuid, uuid, text, numeric, uuid, uuid) set search_path to 'public';

-- 2) funções SECURITY DEFINER das regras/categorias fora do alcance do anon
--    (elas já recusam quem não é membro do workspace, mas não há motivo pra
--    anon chamá-las). Funções de trigger não são chamadas por ninguém.
revoke execute on function "public"."match_categorization_rule"(uuid, text, numeric, text, uuid, uuid) from anon, public;
revoke execute on function "public"."match_categorization_rules_batch"(uuid, jsonb) from anon, public;
revoke execute on function "public"."apply_categorization_rules"(uuid, uuid, uuid[], integer) from anon, public;
revoke execute on function "public"."reorder_categorization_rules"(uuid, uuid[]) from anon, public;
revoke execute on function "public"."preview_categorization_rule"(uuid, text, text[], text, numeric, numeric, uuid, uuid, uuid, uuid, integer) from anon, public;
revoke execute on function "public"."get_categorization_rules_health"(uuid) from anon, public;
revoke execute on function "public"."get_categorization_rules_coverage"(uuid, integer) from anon, public;
revoke execute on function "public"."get_categorization_rule_candidates"(uuid, integer) from anon, public;
revoke execute on function "public"."apply_categorization_rule_on_insert"() from anon, authenticated, public;
revoke execute on function "public"."record_categorization_rule_hit"() from anon, authenticated, public;
revoke execute on function "public"."validate_categorization_rule"() from anon, authenticated, public;
revoke execute on function "public"."validate_category_override"() from anon, authenticated, public;

grant execute on function "public"."match_categorization_rule"(uuid, text, numeric, text, uuid, uuid) to authenticated, service_role;
grant execute on function "public"."match_categorization_rules_batch"(uuid, jsonb) to authenticated, service_role;
grant execute on function "public"."apply_categorization_rules"(uuid, uuid, uuid[], integer) to authenticated, service_role;
grant execute on function "public"."reorder_categorization_rules"(uuid, uuid[]) to authenticated, service_role;
grant execute on function "public"."preview_categorization_rule"(uuid, text, text[], text, numeric, numeric, uuid, uuid, uuid, uuid, integer) to authenticated, service_role;
grant execute on function "public"."get_categorization_rules_health"(uuid) to authenticated, service_role;
grant execute on function "public"."get_categorization_rules_coverage"(uuid, integer) to authenticated, service_role;
grant execute on function "public"."get_categorization_rule_candidates"(uuid, integer) to authenticated, service_role;
