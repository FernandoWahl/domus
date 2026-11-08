-- Receitas: ajustes do linter de segurança após 20261108224456_recipes.
-- 1) search_path fixo na função auxiliar.
alter function public.recipe_jsonb_text_array(jsonb) set search_path to 'public';
-- 2) Funções de gatilho não precisam ser chamadas via /rest/v1/rpc
--    (o gatilho roda mesmo sem EXECUTE pro papel que grava).
revoke all on function public.recipe_guard() from public, anon, authenticated;
revoke all on function public.recipe_child_guard() from public, anon, authenticated;
