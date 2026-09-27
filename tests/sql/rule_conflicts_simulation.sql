-- =============================================================================
-- Simulação: lançamentos que batem com a regra mas estão em outra categoria
-- =============================================================================
-- Confere get_categorization_rule_conflicts e force_apply_categorization_rule.
-- Roda dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/rule_conflicts_simulation.sql
--
-- Regra R (posição 2): descrição contém "sim padaria" → __SIM__ Padaria.
-- Regra X (posição 1, acima): contém "sim padaria doce" → __SIM__ Doces.
--   t_manual  "SIM PADARIA CENTRAL"  em Outros (manual)  → listado
--   t_ai      "SIM PADARIA BOA"      em Outros (IA)      → listado
--   t_x       "SIM PADARIA DOCE"     em Doces (regra X)  → listado, regra efetiva = X
--   t_ok      "SIM PADARIA NOVA"     já em Padaria       → fora
--   t_income  "SIM PADARIA ESTORNO"  receita             → fora (regra é de despesa)
--   t_old     "SIM PADARIA ANTIGA"   há 2 anos           → fora (12 meses)
-- Forçar [t_manual, t_x, t_ok, id inexistente] → 2 trocados, origem 'rule'
-- (inclusive t_x, que já vinha de outra regra), tags da regra, hits + 2.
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
  v_acc uuid;
  v_padaria uuid; v_doces uuid; v_outros uuid; v_receita uuid; v_tag uuid;
  v_rule uuid; v_rule_x uuid;
  v_id uuid;
begin
  v_acc := public.upsert_account(null, '__SIM__ Conta Regras', 'checking', 0, 0, false, false, null, null, v_ws);
  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Padaria', 'expense') returning id into v_padaria;
  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Doces', 'expense') returning id into v_doces;
  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Outros', 'expense') returning id into v_outros;
  insert into public.categories (workspace_id, name, type) values (v_ws, '__SIM__ Estornos', 'income') returning id into v_receita;
  insert into public.tags (workspace_id, name) values (v_ws, '__sim_padaria') returning id into v_tag;

  insert into public.categorization_rules (workspace_id, position, match_type, terms, category_id)
  values (v_ws, -2, 'contains', array['sim padaria doce'], v_doces) returning id into v_rule_x;
  insert into public.categorization_rules (workspace_id, position, match_type, terms, category_id, tag_ids)
  values (v_ws, -1, 'contains', array['sim padaria'], v_padaria, array[v_tag]) returning id into v_rule;
  perform pg_temp.set_ctx('rule', v_rule);
  perform pg_temp.set_ctx('rule_x', v_rule_x);
  perform pg_temp.set_ctx('padaria', v_padaria);

  insert into public.transactions (workspace_id, account_id, category_id, category_source, amount, type, date, merchant_name, done)
  values (v_ws, v_acc, v_outros, 'manual', 12, 'expense', now() - interval '3 days', 'SIM PADARIA CENTRAL', true) returning id into v_id;
  perform pg_temp.set_ctx('t_manual', v_id);
  insert into public.transactions (workspace_id, account_id, category_id, category_source, amount, type, date, merchant_name, done)
  values (v_ws, v_acc, v_outros, 'ai', 15, 'expense', now() - interval '5 days', 'SIM PADARIA BOA', true) returning id into v_id;
  perform pg_temp.set_ctx('t_ai', v_id);
  insert into public.transactions (workspace_id, account_id, category_id, category_source, category_rule_id, amount, type, date, merchant_name, done)
  values (v_ws, v_acc, v_doces, 'rule', v_rule_x, 20, 'expense', now() - interval '7 days', 'SIM PADARIA DOCE', true) returning id into v_id;
  perform pg_temp.set_ctx('t_x', v_id);
  insert into public.transactions (workspace_id, account_id, category_id, category_source, amount, type, date, merchant_name, done)
  values (v_ws, v_acc, v_padaria, 'manual', 9, 'expense', now() - interval '9 days', 'SIM PADARIA NOVA', true) returning id into v_id;
  perform pg_temp.set_ctx('t_ok', v_id);
  insert into public.transactions (workspace_id, account_id, category_id, category_source, amount, type, date, merchant_name, done)
  values (v_ws, v_acc, v_receita, 'manual', 12, 'income', now() - interval '2 days', 'SIM PADARIA ESTORNO', true) returning id into v_id;
  perform pg_temp.set_ctx('t_income', v_id);
  insert into public.transactions (workspace_id, account_id, category_id, category_source, amount, type, date, merchant_name, done)
  values (v_ws, v_acc, v_outros, 'manual', 8, 'expense', now() - interval '2 years', 'SIM PADARIA ANTIGA', true) returning id into v_id;
  perform pg_temp.set_ctx('t_old', v_id);
end $$;

create temp table sim_conf on commit drop as
  select * from public.get_categorization_rule_conflicts(pg_temp.ctx('ws'), pg_temp.ctx('rule'));

do $$
declare
  v_n int; v_hits_before int; v_hits_after int;
  r record;
begin
  perform pg_temp.check('Lista só os divergentes', (select count(*) from sim_conf) = 3,
    format('%s listados: %s', (select count(*) from sim_conf), (select string_agg(merchant_name, ', ' order by merchant_name) from sim_conf)));
  perform pg_temp.check('Origem da categoria atual', (select category_source from sim_conf where transaction_id = pg_temp.ctx('t_ai')) = 'ai', 'ai');
  perform pg_temp.check('Regra acima identificada', (select effective_rule_id from sim_conf where transaction_id = pg_temp.ctx('t_x')) = pg_temp.ctx('rule_x'), 'effective_rule_id = X');
  perform pg_temp.check('Efetiva = a própria regra', (select effective_rule_id from sim_conf where transaction_id = pg_temp.ctx('t_manual')) = pg_temp.ctx('rule'), 'effective_rule_id = R');
  perform pg_temp.check('Fora: já na categoria, receita, antigo', not exists (
    select 1 from sim_conf where transaction_id in (pg_temp.ctx('t_ok'), pg_temp.ctx('t_income'), pg_temp.ctx('t_old'))), '3 fora');

  select hits into v_hits_before from public.categorization_rules where id = pg_temp.ctx('rule');
  v_n := public.force_apply_categorization_rule(pg_temp.ctx('ws'), pg_temp.ctx('rule'),
    array[pg_temp.ctx('t_manual'), pg_temp.ctx('t_x'), pg_temp.ctx('t_ok'), gen_random_uuid()]);
  perform pg_temp.check('Troca só os válidos', v_n = 2, format('%s trocados', v_n));

  select * into r from public.transactions where id = pg_temp.ctx('t_manual');
  perform pg_temp.check('Manual → regra', r.category_id = pg_temp.ctx('padaria') and r.category_source = 'rule' and r.category_rule_id = pg_temp.ctx('rule'),
    format('source %s', r.category_source));
  select * into r from public.transactions where id = pg_temp.ctx('t_x');
  perform pg_temp.check('Outra regra → esta (origem continua regra)', r.category_id = pg_temp.ctx('padaria') and r.category_source = 'rule' and r.category_rule_id = pg_temp.ctx('rule'),
    format('source %s', r.category_source));
  perform pg_temp.check('Não escolhido fica igual', (select category_source from public.transactions where id = pg_temp.ctx('t_ai')) = 'ai', 't_ai intacto');
  perform pg_temp.check('Tags da regra', (select count(*) from public.transaction_tags tt join public.tags tg on tg.id = tt.tag_id
    where tg.name = '__sim_padaria' and tt.transaction_id in (pg_temp.ctx('t_manual'), pg_temp.ctx('t_x'))) = 2, '2 tags');
  select hits into v_hits_after from public.categorization_rules where id = pg_temp.ctx('rule');
  perform pg_temp.check('Hits somados', v_hits_after = v_hits_before + 2, format('%s → %s', v_hits_before, v_hits_after));
  perform pg_temp.check('Some da lista', (select count(*) from public.get_categorization_rule_conflicts(pg_temp.ctx('ws'), pg_temp.ctx('rule'))) = 1, 'resta t_ai');

  begin
    perform public.force_apply_categorization_rule('00000000-0000-0000-0000-000000000000', pg_temp.ctx('rule'), array[pg_temp.ctx('t_ai')]);
    perform pg_temp.check('Outro workspace recusado', false, 'aceitou');
  exception when others then
    perform pg_temp.check('Outro workspace recusado', sqlerrm = 'Access denied', sqlerrm);
  end;
end $$;

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Conflitos de regra: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
