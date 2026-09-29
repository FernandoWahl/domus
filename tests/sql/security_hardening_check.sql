-- =============================================================================
-- Checagem do endurecimento de segurança (migration 20260927070000)
-- =============================================================================
-- Só leitura de catálogo + chamadas dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/security_hardening_check.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table sim_result (id serial, cenario text, ok boolean, detalhe text) on commit drop;
-- trechos rodam como authenticated/anon e gravam o resultado aqui
grant all on sim_result to public;
grant usage, select on sequence sim_result_id_seq to public;
create function pg_temp.check(p_cenario text, p_ok boolean, p_detalhe text) returns void language sql as $$
  insert into sim_result (cenario, ok, detalhe) values (p_cenario, coalesce(p_ok, false), p_detalhe)
$$;

do $$
declare v_list text; v_n int;
begin
  -- 1. Nenhuma SECURITY DEFINER do public executável sem login
  select count(*), string_agg(p.proname, ', ') into v_n, v_list from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE');
  perform pg_temp.check('Sem SECURITY DEFINER pra anon', v_n = 0, coalesce(v_list, 'nenhuma'));

  -- 1A. Só service_role
  select count(*), string_agg(p.proname, ', ') into v_n, v_list from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('increment_invoice_total', 'get_transactions_without_tags', 'count_transactions_without_tags')
    and (has_function_privilege('authenticated', p.oid, 'EXECUTE') or not has_function_privilege('service_role', p.oid, 'EXECUTE'));
  perform pg_temp.check('Grupo A só service_role', v_n = 0, coalesce(v_list, '3 ok'));

  -- 1B. Trigger functions fora da API
  select count(*), string_agg(p.proname, ', ') into v_n, v_list from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prorettype = 'trigger'::regtype
    and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  perform pg_temp.check('Triggers fora da API', v_n = 0, coalesce(v_list, 'ok'));

  -- 1C. RPCs do app continuam pra authenticated
  select count(*), string_agg(x, ', ') into v_n, v_list
  from unnest(array['upsert_account', 'get_balances_for_month', 'get_balance_before_date', 'get_budget_status_for_date',
                    'get_budget_transactions', 'create_credit_card_complete', 'get_estoque_status', 'is_workspace_member',
                    'upsert_estoque_item_with_lote', 'register_estoque_consumption', 'get_monthly_category_spending',
                    'apply_categorization_rules', 'force_apply_categorization_rule', 'get_daily_expense_minmax']) x
  where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x
                      and has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  perform pg_temp.check('RPCs do app liberadas pra logado', v_n = 0, coalesce('faltando: ' || v_list, '14 ok'));

  -- 3. search_path
  select count(*), string_agg(p.proname, ', ') into v_n, v_list from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('budget_period_start', 'budget_period_end', 'local_today', 'format_brl', 'recurrence_occurrence_date',
                      'calendar_occurrence_day', 'calendar_first_index', 'calendar_money', 'easter_sunday', 'parse_last_4_digits')
    and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%');
  perform pg_temp.check('search_path fixo', v_n = 0, coalesce(v_list, '10 ok'));

  -- funções continuam calculando igual
  perform pg_temp.check('budget_period_start', public.budget_period_start('monthly', '2026-09-27 10:00+00') = '2026-09-01 00:00+00', 'mensal');
  perform pg_temp.check('easter_sunday', public.easter_sunday(2027) = '2027-03-28', '2027-03-28');
  perform pg_temp.check('format_brl', public.format_brl(1234.5) is not null, public.format_brl(1234.5));
  perform pg_temp.check('parse_last_4_digits', public.parse_last_4_digits('1234, 5678') = array['1234', '5678'], coalesce(public.parse_last_4_digits('1234, 5678')::text, 'null'));
  perform pg_temp.check('local_today', public.local_today() is not null, public.local_today()::text);

  -- 4. pg_net
  perform pg_temp.check('pg_net em extensions',
    (select extnamespace::regnamespace::text from pg_extension where extname = 'pg_net') = 'extensions',
    (select extnamespace::regnamespace::text from pg_extension where extname = 'pg_net'));
  perform pg_temp.check('net.http_post existe e service_role executa',
    has_function_privilege('service_role', 'net.http_post(text,jsonb,jsonb,jsonb,integer)', 'EXECUTE')
    and has_function_privilege('postgres', 'net.http_post(text,jsonb,jsonb,jsonb,integer)', 'EXECUTE'), 'ok');

  -- 5. Materialized view
  perform pg_temp.check('monthly_category_spending fora da API',
    not has_table_privilege('anon', 'public.monthly_category_spending', 'SELECT')
    and not has_table_privilege('authenticated', 'public.monthly_category_spending', 'SELECT'), 'anon/authenticated sem SELECT');
end $$;

-- Chamadas reais como usuário logado (membro de um workspace local)
do $$
declare v_ws uuid; v_user uuid; v_n int;
begin
  select workspace_id, user_id into v_ws, v_user from public.workspace_members order by workspace_id limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;

  perform * from public.get_balances_for_month(date_trunc('month', now()), v_ws);
  perform * from public.get_budget_status_for_date(v_ws, now());
  perform * from public.get_monthly_category_spending(v_ws, date_trunc('month', now())::date);
  perform pg_temp.check('RPCs rodam como authenticated', true, 'balances, budget, category spending');

  begin
    perform public.increment_invoice_total(gen_random_uuid(), 1);
    perform pg_temp.check('increment_invoice_total bloqueada pra logado', false, 'executou');
  exception when insufficient_privilege then
    perform pg_temp.check('increment_invoice_total bloqueada pra logado', true, sqlerrm);
  end;

  begin
    select count(*) into v_n from public.monthly_category_spending;
    perform pg_temp.check('matview bloqueada pra logado', false, 'leu');
  exception when insufficient_privilege then
    perform pg_temp.check('matview bloqueada pra logado', true, sqlerrm);
  end;

  reset role;
end $$;

-- anon
do $$
begin
  set local role anon;
  begin
    perform public.get_pluggy_webhook_status();
    perform pg_temp.check('anon bloqueado em RPC', false, 'executou');
  exception when insufficient_privilege then
    perform pg_temp.check('anon bloqueado em RPC', true, sqlerrm);
  end;
  reset role;
end $$;

-- Triggers SECURITY DEFINER continuam disparando pra quem não tem EXECUTE
-- (insert de transação como authenticated dispara os gatilhos de saldo, regras etc.)
do $$
declare v_ws uuid; v_user uuid; v_acc uuid; v_tx uuid;
begin
  select a.workspace_id, m.user_id, a.id into v_ws, v_user, v_acc
  from public.accounts a join public.workspace_members m on m.workspace_id = a.workspace_id
  order by a.workspace_id limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
  values (v_ws, v_acc, 1, 'expense', now(), '__SIM__ trigger check', true) returning id into v_tx;
  reset role;
  perform pg_temp.check('Insert com triggers como authenticated', v_tx is not null, 'ok');
end $$;

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Endurecimento: % checagem(ns) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
