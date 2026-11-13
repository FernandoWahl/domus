-- =============================================================================
-- Simulação do encerramento do A receber (20261113210000_receivable_close)
-- =============================================================================
-- Recebimento que cobre o total fecha sozinho (full); "encerrar o resto" no
-- recebimento (partial + glosa); close_receivable sem recebimento
-- (written_off), com recebimento parcial (partial), cancelado (sem glosa) e
-- já coberto (full); encerrado recusa recebimento e novo encerramento;
-- reabrir; apagar a receita reabre full/partial e não mexe em cancelado;
-- leitor não encerra nem reabre.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/receivable_close_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table rc_ctx (k text primary key, v uuid) on commit drop;
create temp table rc_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on rc_ctx, rc_result to authenticated;
grant usage, select on sequence rc_result_id_seq to authenticated;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into rc_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from rc_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into rc_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.as_user(p_user uuid) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
create function pg_temp.expect_error(p_caso text, p_sql text, p_msg text) returns void language plpgsql as $$
begin
  execute p_sql;
  perform pg_temp.check(p_caso, false, 'não deu erro');
exception when others then
  perform pg_temp.check(p_caso, sqlerrm = p_msg, sqlerrm);
end $$;
-- Estado do a receber: "motivo glosa aberto?"
create function pg_temp.state(p_id uuid) returns text language sql as
$$ select coalesce(close_reason, 'aberto') || ' ' || written_off_amount::text from public.receivables where id = p_id $$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; r text; v_id uuid;
begin
  foreach r in array array['owner', 'viewer'] loop
    v_id := gen_random_uuid();
    perform pg_temp.set_ctx(r, v_id);
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (v_id, format('__rc_%s_%s@example.test', r, left(v_id::text, 8)), 'authenticated', 'authenticated', jsonb_build_object('full_name', '__RC ' || r));
  end loop;
  insert into public.workspaces (name, owner_id) values ('__RC__ Espaço', pg_temp.ctx('owner')) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('owner'), 'owner') on conflict do nothing;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('viewer'), 'viewer') on conflict do nothing;
  perform pg_temp.set_ctx('ws', v_ws);
  insert into public.accounts (workspace_id, name, type) values (v_ws, '__RC__ Conta', 'checking') returning id into v_id;
  perform pg_temp.set_ctx('acc', v_id);
  foreach r in array array['a', 'b', 'c', 'd', 'e', 'f'] loop
    insert into public.receivables (workspace_id, person, description, total_amount) values (v_ws, 'Unimed', 'Pedido ' || r, 300) returning id into v_id;
    perform pg_temp.set_ctx(r, v_id);
  end loop;
end $$;

select pg_temp.as_user(pg_temp.ctx('owner'));
set local role authenticated;

do $$
declare v_tx uuid; v_reason text;
begin
  -- a: dois recebimentos que somam o total → fecha sozinho.
  perform public.register_receivable_payment(pg_temp.ctx('a'), pg_temp.ctx('acc'), 100, current_date);
  perform pg_temp.check('recebimento parcial não fecha', pg_temp.state(pg_temp.ctx('a')) = 'aberto 0.00', pg_temp.state(pg_temp.ctx('a')));
  v_tx := public.register_receivable_payment(pg_temp.ctx('a'), pg_temp.ctx('acc'), 200, current_date);
  perform pg_temp.set_ctx('a_tx', v_tx);
  perform pg_temp.check('cobrir o total fecha como full', pg_temp.state(pg_temp.ctx('a')) = 'full 0.00', pg_temp.state(pg_temp.ctx('a')));

  -- b: recebe 210 e encerra o resto (glosa 90).
  v_tx := public.register_receivable_payment(pg_temp.ctx('b'), pg_temp.ctx('acc'), 210, current_date, null, true);
  perform pg_temp.set_ctx('b_tx', v_tx);
  perform pg_temp.check('encerrar o resto no recebimento = partial com glosa', pg_temp.state(pg_temp.ctx('b')) = 'partial 90.00', pg_temp.state(pg_temp.ctx('b')));

  -- c: plano negou tudo.
  v_reason := public.close_receivable(pg_temp.ctx('c'), false, 'Negado: sem cobertura');
  perform pg_temp.check('encerrar sem recebimento = written_off, glosa total', v_reason = 'written_off' and pg_temp.state(pg_temp.ctx('c')) = 'written_off 300.00', pg_temp.state(pg_temp.ctx('c')));

  -- d: recebeu 120 e encerra pelo botão.
  perform public.register_receivable_payment(pg_temp.ctx('d'), pg_temp.ctx('acc'), 120, current_date);
  v_reason := public.close_receivable(pg_temp.ctx('d'));
  perform pg_temp.check('encerrar com parte recebida = partial', v_reason = 'partial' and pg_temp.state(pg_temp.ctx('d')) = 'partial 180.00', pg_temp.state(pg_temp.ctx('d')));

  -- e: cancelado não conta glosa.
  perform public.register_receivable_payment(pg_temp.ctx('e'), pg_temp.ctx('acc'), 50, current_date);
  v_reason := public.close_receivable(pg_temp.ctx('e'), true);
  perform pg_temp.check('cancelar não conta glosa', v_reason = 'cancelled' and pg_temp.state(pg_temp.ctx('e')) = 'cancelled 0.00', pg_temp.state(pg_temp.ctx('e')));
end $$;

select pg_temp.expect_error('encerrado recusa recebimento',
  format('select public.register_receivable_payment(%L, %L, 10, current_date)', pg_temp.ctx('c'), pg_temp.ctx('acc')),
  'Esse a receber está encerrado');
select pg_temp.expect_error('encerrado recusa novo encerramento',
  format('select public.close_receivable(%L)', pg_temp.ctx('c')),
  'Esse a receber já está encerrado');

do $$
begin
  -- Reabrir o negado e receber depois do recurso.
  perform public.reopen_receivable(pg_temp.ctx('c'));
  perform pg_temp.check('reabrir limpa motivo e glosa', pg_temp.state(pg_temp.ctx('c')) = 'aberto 0.00', pg_temp.state(pg_temp.ctx('c')));
  perform public.register_receivable_payment(pg_temp.ctx('c'), pg_temp.ctx('acc'), 300, current_date);
  perform pg_temp.check('reaberto recebe e fecha full', pg_temp.state(pg_temp.ctx('c')) = 'full 0.00', pg_temp.state(pg_temp.ctx('c')));

  -- Apagar a receita reabre full e partial.
  delete from public.transactions where id = pg_temp.ctx('a_tx');
  perform pg_temp.check('apagar receita reabre full', pg_temp.state(pg_temp.ctx('a')) = 'aberto 0.00', pg_temp.state(pg_temp.ctx('a')));
  delete from public.transactions where id = pg_temp.ctx('b_tx');
  perform pg_temp.check('apagar receita reabre partial', pg_temp.state(pg_temp.ctx('b')) = 'aberto 0.00', pg_temp.state(pg_temp.ctx('b')));

  -- Cancelado continua cancelado.
  delete from public.transactions where id in (select transaction_id from public.receivable_payments where receivable_id = pg_temp.ctx('e'));
  perform pg_temp.check('apagar receita não reabre cancelado', pg_temp.state(pg_temp.ctx('e')) = 'cancelled 0.00', pg_temp.state(pg_temp.ctx('e')));
end $$;
reset role;

select pg_temp.as_user(pg_temp.ctx('viewer'));
set local role authenticated;
select pg_temp.expect_error('leitor não encerra', format('select public.close_receivable(%L)', pg_temp.ctx('f')), 'Access denied');
select pg_temp.expect_error('leitor não reabre', format('select public.reopen_receivable(%L)', pg_temp.ctx('d')), 'Access denied');
reset role;

-- CHECK de consistência: encerrado sem motivo é recusado.
do $$
begin
  update public.receivables set closed_at = now() where id = pg_temp.ctx('f');
  perform pg_temp.check('encerrado sem motivo é recusado', false);
exception when check_violation then
  perform pg_temp.check('encerrado sem motivo é recusado', true);
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from rc_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from rc_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação encerramento: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
