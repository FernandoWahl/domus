-- =============================================================================
-- Simulação da sugestão de orçamento (RPC suggest_budgets)
-- =============================================================================
-- Cria categorias __SIM__ num workspace local, lança 6 meses de despesas e
-- confere o que a RPC sugere. Roda dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/suggest_budgets_simulation.sql
--
-- Cenários (m1 = mês mais antigo da janela, m6 = mês passado):
--   Estável   500 todo mês                    → mediana 500, sugere 500, flat
--   Subindo   100,100,100,200,200,200         → trend up, sugere p75 = 200
--   Com zero  300,0,300,0,300,300 + cartão    → 4 meses, sugere 300, cartão listado
--   Sub       filha de Estável, 80 todo mês   → sugere 80; não soma no pai
--   Raro      só 2 meses                      → fora (precisa >= 3)
--   Pequeno   10 todo mês                     → fora (mediana < 30)
--   Mês atual 9999 em Estável                 → ignorado (mês incompleto)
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
-- Dia 5 do mês m1..m6 (m6 = mês passado).
create function pg_temp.month_day(p_m int) returns timestamptz language sql as $$
  select date_trunc('month', now()) - make_interval(months => 7 - p_m) + interval '4 days'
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
  v_acc uuid;
  v_card uuid;
  v_stable uuid; v_up uuid; v_zero uuid; v_sub uuid; v_rare uuid; v_small uuid;
  m int;
begin
  v_acc := public.upsert_account(null, '__SIM__ Conta Orç', 'checking', 0, 0, false, false, null, null, v_ws);
  insert into public.credit_cards (workspace_id, name, closing_day, due_day, limit_amount)
  values (v_ws, '__SIM__ Cartão Orç', 1, 10, 5000) returning id into v_card;
  perform pg_temp.set_ctx('card', v_card);

  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Estável', 'expense') returning id into v_stable;
  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Subindo', 'expense') returning id into v_up;
  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Com zero', 'expense') returning id into v_zero;
  insert into public.categories (workspace_id, name, type, parent_id) values (v_ws, '__SIM__ Sub', 'expense', v_stable) returning id into v_sub;
  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Raro', 'expense') returning id into v_rare;
  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Pequeno', 'expense') returning id into v_small;
  perform pg_temp.set_ctx('stable', v_stable);
  perform pg_temp.set_ctx('up', v_up);
  perform pg_temp.set_ctx('zero', v_zero);
  perform pg_temp.set_ctx('sub', v_sub);
  perform pg_temp.set_ctx('rare', v_rare);
  perform pg_temp.set_ctx('small', v_small);

  for m in 1..6 loop
    insert into public.transactions (workspace_id, account_id, category_id, amount, type, date, merchant_name, done) values
      (v_ws, v_acc, v_stable, 500, 'expense', pg_temp.month_day(m), 'sim estavel', true),
      (v_ws, v_acc, v_up, case when m <= 3 then 100 else 200 end, 'expense', pg_temp.month_day(m), 'sim subindo', true),
      (v_ws, v_acc, v_sub, 80, 'expense', pg_temp.month_day(m), 'sim sub', true),
      (v_ws, v_acc, v_small, 10, 'expense', pg_temp.month_day(m), 'sim pequeno', true);
    if m not in (2, 4) then
      -- m6 no cartão: gasto de cartão entra no histórico e o cartão é listado
      if m = 6 then
        insert into public.transactions (workspace_id, credit_card_id, category_id, amount, type, date, merchant_name, done)
        values (v_ws, v_card, v_zero, 300, 'expense', pg_temp.month_day(m), 'sim zero cartao', true);
      else
        insert into public.transactions (workspace_id, account_id, category_id, amount, type, date, merchant_name, done)
        values (v_ws, v_acc, v_zero, 300, 'expense', pg_temp.month_day(m), 'sim zero', true);
      end if;
    end if;
    if m in (5, 6) then
      insert into public.transactions (workspace_id, account_id, category_id, amount, type, date, merchant_name, done)
      values (v_ws, v_acc, v_rare, 400, 'expense', pg_temp.month_day(m), 'sim raro', true);
    end if;
  end loop;

  -- mês corrente não entra
  insert into public.transactions (workspace_id, account_id, category_id, amount, type, date, merchant_name, done)
  values (v_ws, v_acc, v_stable, 9999, 'expense', date_trunc('month', now()), 'sim mes atual', true);
end $$;

create temp table sim_sugg on commit drop as
  select * from public.suggest_budgets(pg_temp.ctx('ws'), 6);

do $$
declare r record;
begin
  select * into r from sim_sugg where category_id = pg_temp.ctx('stable');
  perform pg_temp.check('Estável', r.median_amount = 500 and r.suggested_limit = 500 and r.trend = 'flat' and r.months_with_spend = 6,
    format('mediana %s, sugere %s, %s, %s meses', r.median_amount, r.suggested_limit, r.trend, r.months_with_spend));

  select * into r from sim_sugg where category_id = pg_temp.ctx('up');
  perform pg_temp.check('Subindo', r.trend = 'up' and r.median_amount = 150 and r.suggested_limit = 200,
    format('mediana %s, p75 %s, sugere %s, %s', r.median_amount, r.p75_amount, r.suggested_limit, r.trend));

  select * into r from sim_sugg where category_id = pg_temp.ctx('zero');
  perform pg_temp.check('Com zero + cartão', r.months_with_spend = 4 and r.suggested_limit = 300 and r.credit_card_ids = array[pg_temp.ctx('card')],
    format('%s meses, sugere %s, cartões %s', r.months_with_spend, r.suggested_limit, r.credit_card_ids));

  select * into r from sim_sugg where category_id = pg_temp.ctx('sub');
  perform pg_temp.check('Subcategoria separada', r.suggested_limit = 80, format('sugere %s', r.suggested_limit));

  perform pg_temp.check('Raro fora', not exists (select 1 from sim_sugg where category_id = pg_temp.ctx('rare')), 'só 2 meses com gasto');
  perform pg_temp.check('Pequeno fora', not exists (select 1 from sim_sugg where category_id = pg_temp.ctx('small')), 'mediana 10');
  perform pg_temp.check('Sem categoria de sistema', not exists (
    select 1 from sim_sugg s join public.categories c on c.id = s.category_id where c.system_key is not null), 'system_key');
  perform pg_temp.check('Motivo em BRL', (select reason_hint from sim_sugg where category_id = pg_temp.ctx('stable')) like 'Mediana de R$ 500,00%', 'formato');

  -- orçamento existente aparece como existing_budget_id
  insert into public.budgets (workspace_id, category_id, period, amount_limit) values (pg_temp.ctx('ws'), pg_temp.ctx('stable'), 'monthly', 450);
  select * into r from public.suggest_budgets(pg_temp.ctx('ws'), 6) s where s.category_id = pg_temp.ctx('stable');
  perform pg_temp.check('Orçamento existente', r.existing_budget_id is not null and r.existing_limit = 450, format('existing %s', r.existing_limit));
end $$;

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Sugestão de orçamento: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
