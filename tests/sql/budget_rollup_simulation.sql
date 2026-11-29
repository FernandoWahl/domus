-- =============================================================================
-- Simulação do gasto de orçamento (migration 20261128220000)
-- =============================================================================
-- Qualquer conta/cartão entra; categoria-pai soma as filhas sem orçamento
-- próprio. Roda dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/budget_rollup_simulation.sql
--
-- Cenário (mês corrente):
--   Pai (orçado 1000)   100 na conta + 20 num cartão SEM vínculo
--   Filha A (sem orç.)  50 no cartão                 → soma no Pai
--   Filha B (orç. 200)  30 no cartão                 → só na Filha B
--   Pai, mês passado    999                          → fora do período
--   Pai, receita        777 (type income)            → fora (tipo errado)
--   Tag (orçada 100)    40 no cartão com a tag       → conta na tag
-- Esperado: Pai = 170, Filha B = 30, Tag = 40.
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table sim_ctx (k text primary key, v uuid) on commit drop;
create temp table sim_result (id serial, cenario text, ok boolean, detalhe text) on commit drop;

create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from sim_ctx where k = p_k $$;
create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as $$
  insert into sim_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create function pg_temp.check(p_cenario text, p_ok boolean, p_detalhe text) returns void language sql as $$
  insert into sim_result (cenario, ok, detalhe) values (p_cenario, coalesce(p_ok, false), p_detalhe)
$$;

do $$
declare v_ws uuid; v_user uuid;
begin
  select workspace_id, user_id into v_ws, v_user from public.workspace_members order by workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro — crie um usuário no app local primeiro.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform pg_temp.set_ctx('ws', v_ws);
end $$;

do $$
declare
  v_ws uuid := pg_temp.ctx('ws');
  v_acc uuid; v_card uuid; v_parent uuid; v_a uuid; v_b uuid; v_tag uuid; v_tx uuid;
  v_day timestamptz := date_trunc('month', now()) + interval '2 days';
begin
  v_acc := public.upsert_account(null, '__SIM__ Conta Rollup', 'checking', 0, 0, false, false, null, null, v_ws);
  insert into public.credit_cards (workspace_id, name, closing_day, due_day, limit_amount)
  values (v_ws, '__SIM__ Cartão Rollup', 1, 10, 5000) returning id into v_card;

  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Pai', 'expense') returning id into v_parent;
  insert into public.categories (workspace_id, name, type, parent_id) values (v_ws, '__SIM__ Filha A', 'expense', v_parent) returning id into v_a;
  insert into public.categories (workspace_id, name, type, parent_id) values (v_ws, '__SIM__ Filha B', 'expense', v_parent) returning id into v_b;
  insert into public.tags (workspace_id, name) values (v_ws, '__sim_rollup__') returning id into v_tag;

  -- nenhum vínculo em budget_credit_cards: cartão tem que contar mesmo assim
  insert into public.budgets (workspace_id, category_id, period, amount_limit) values (v_ws, v_parent, 'monthly', 1000) returning id into v_tx;
  perform pg_temp.set_ctx('b_parent', v_tx);
  insert into public.budgets (workspace_id, category_id, period, amount_limit) values (v_ws, v_b, 'monthly', 200) returning id into v_tx;
  perform pg_temp.set_ctx('b_child', v_tx);
  insert into public.budgets (workspace_id, tag_id, period, amount_limit) values (v_ws, v_tag, 'monthly', 100) returning id into v_tx;
  perform pg_temp.set_ctx('b_tag', v_tx);

  insert into public.transactions (workspace_id, account_id, category_id, amount, type, date, merchant_name, done) values
    (v_ws, v_acc, v_parent, 100, 'expense', v_day, 'sim pai conta', true),
    (v_ws, v_acc, v_parent, 999, 'expense', v_day - interval '1 month', 'sim pai mes passado', true),
    (v_ws, v_acc, v_parent, 777, 'income', v_day, 'sim pai receita', true);
  insert into public.transactions (workspace_id, credit_card_id, category_id, amount, type, date, merchant_name, done) values
    (v_ws, v_card, v_parent, 20, 'expense', v_day, 'sim pai cartao', true),
    (v_ws, v_card, v_a, 50, 'expense', v_day, 'sim filha a', true),
    (v_ws, v_card, v_b, 30, 'expense', v_day, 'sim filha b', true);
  insert into public.transactions (workspace_id, credit_card_id, category_id, amount, type, date, merchant_name, done)
  values (v_ws, v_card, null, 40, 'expense', v_day, 'sim tag', true) returning id into v_tx;
  insert into public.transaction_tags (transaction_id, tag_id) values (v_tx, v_tag);
end $$;

do $$
declare v numeric; n int;
begin
  v := public.budget_current_spent(pg_temp.ctx('b_parent'));
  perform pg_temp.check('Pai: conta + cartão + Filha A', v = 170, format('gasto %s (esperado 170)', v));

  v := public.budget_current_spent(pg_temp.ctx('b_child'));
  perform pg_temp.check('Filha B só no orçamento dela', v = 30, format('gasto %s (esperado 30)', v));

  v := public.budget_current_spent(pg_temp.ctx('b_tag'));
  perform pg_temp.check('Tag conta cartão sem vínculo', v = 40, format('gasto %s (esperado 40)', v));

  select count(*), sum(amount) into n, v from public.get_budget_transactions(pg_temp.ctx('b_parent'));
  perform pg_temp.check('Lista do Pai bate com o gasto', n = 3 and v = 170, format('%s linhas, soma %s', n, v));

  select count(*) into n from public.budget_category_ids(pg_temp.ctx('b_parent'));
  perform pg_temp.check('budget_category_ids: Pai + Filha A', n = 2, format('%s categorias', n));

  -- Filha A ganha orçamento → sai do Pai
  insert into public.budgets (workspace_id, category_id, period, amount_limit)
  select b.workspace_id, c.id, 'monthly', 80
  from public.budgets b join public.categories c on c.parent_id = b.category_id and c.name = '__SIM__ Filha A'
  where b.id = pg_temp.ctx('b_parent');
  v := public.budget_current_spent(pg_temp.ctx('b_parent'));
  perform pg_temp.check('Filha com orçamento novo sai do Pai', v = 120, format('gasto %s (esperado 120)', v));
end $$;

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Gasto de orçamento: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
