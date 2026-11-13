-- =============================================================================
-- Simulação do pedido de reembolso ligado ao A pagar
-- (20261113200000_receivable_payable_link)
-- =============================================================================
-- create_reimbursement_request (por item e em lote, valor menor que a soma),
-- recusas (sem item, item de outra dívida, item já pedido, valor zero, sem
-- pagador, leitor, dívida de outro espaço), ligação manual com item de outra
-- dívida, payable_id de outro espaço, apagar pedido libera itens, apagar
-- dívida mantém o pedido, recebimento continua funcionando e service_role
-- (Cato/MCP) passa.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/reimbursement_request_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table rr_ctx (k text primary key, v uuid) on commit drop;
create temp table rr_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on rr_ctx, rr_result to authenticated, service_role;
grant usage, select on sequence rr_result_id_seq to authenticated, service_role;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into rr_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from rr_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into rr_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.as_user(p_user uuid) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
-- Espera erro com a mensagem exata.
create function pg_temp.expect_error(p_caso text, p_sql text, p_msg text) returns void language plpgsql as $$
begin
  execute p_sql;
  perform pg_temp.check(p_caso, false, 'não deu erro');
exception when others then
  perform pg_temp.check(p_caso, sqlerrm = p_msg, sqlerrm);
end $$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_other uuid; r text; v_id uuid; v_acc uuid;
begin
  foreach r in array array['owner', 'viewer', 'outsider'] loop
    v_id := gen_random_uuid();
    perform pg_temp.set_ctx(r, v_id);
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (v_id, format('__rr_%s_%s@example.test', r, left(v_id::text, 8)), 'authenticated', 'authenticated', jsonb_build_object('full_name', '__RR ' || r));
  end loop;

  insert into public.workspaces (name, owner_id) values ('__RR__ Espaço', pg_temp.ctx('owner')) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('owner'), 'owner') on conflict do nothing;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('viewer'), 'viewer') on conflict do nothing;
  insert into public.workspaces (name, owner_id) values ('__RR__ Outro', pg_temp.ctx('outsider')) returning id into v_other;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_other, pg_temp.ctx('outsider'), 'owner') on conflict do nothing;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('ws_other', v_other);

  insert into public.accounts (workspace_id, name, type) values (v_ws, '__RR__ Conta', 'checking') returning id into v_acc;
  perform pg_temp.set_ctx('acc', v_acc);

  insert into public.payables (workspace_id, creditor, kind) values (v_ws, '__RR__ Psicóloga', 'service') returning id into v_id;
  perform pg_temp.set_ctx('pay', v_id);
  insert into public.payable_items (workspace_id, payable_id, description, amount, due_date, position) values (v_ws, pg_temp.ctx('pay'), 'Sessão 1', 300, current_date, 0) returning id into v_id;
  perform pg_temp.set_ctx('s1', v_id);
  insert into public.payable_items (workspace_id, payable_id, description, amount, due_date, position) values (v_ws, pg_temp.ctx('pay'), 'Sessão 2', 300, current_date, 1) returning id into v_id;
  perform pg_temp.set_ctx('s2', v_id);
  insert into public.payable_items (workspace_id, payable_id, description, amount, due_date, position) values (v_ws, pg_temp.ctx('pay'), 'Sessão 3', 300, current_date, 2) returning id into v_id;
  perform pg_temp.set_ctx('s3', v_id);

  insert into public.payables (workspace_id, creditor, kind) values (v_ws, '__RR__ Outra', 'other') returning id into v_id;
  perform pg_temp.set_ctx('pay2', v_id);
  insert into public.payable_items (workspace_id, payable_id, amount, due_date) values (v_ws, pg_temp.ctx('pay2'), 50, current_date) returning id into v_id;
  perform pg_temp.set_ctx('o1', v_id);

  insert into public.payables (workspace_id, creditor, kind) values (v_other, '__RR__ Alheia', 'other') returning id into v_id;
  perform pg_temp.set_ctx('pay_other', v_id);
end $$;

-- ─── Dono ────────────────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('owner'));
set local role authenticated;

do $$
declare v_rv uuid; v_n integer; v_total numeric; v_pay uuid; v_desc text;
begin
  -- Por sessão: 1 item, valor igual.
  v_rv := public.create_reimbursement_request(pg_temp.ctx('pay'), array[pg_temp.ctx('s1')], ' Unimed ', 300, 'Reembolso sessão 1');
  perform pg_temp.set_ctx('rv1', v_rv);
  select total_amount, payable_id, person into v_total, v_pay, v_desc from public.receivables where id = v_rv;
  perform pg_temp.check('pedido por sessão cria a receber ligado', v_total = 300 and v_pay = pg_temp.ctx('pay') and v_desc = 'Unimed', v_total || ' ' || v_desc);
  select count(*) into v_n from public.receivable_payable_items where receivable_id = v_rv;
  perform pg_temp.check('pedido por sessão liga 1 item', v_n = 1, v_n::text);

  -- Lote: 2 itens (com id repetido), valor menor que a soma (teto do plano).
  v_rv := public.create_reimbursement_request(pg_temp.ctx('pay'), array[pg_temp.ctx('s2'), pg_temp.ctx('s3'), pg_temp.ctx('s3')], 'Unimed', 450);
  perform pg_temp.set_ctx('rv2', v_rv);
  select count(*) into v_n from public.receivable_payable_items where receivable_id = v_rv;
  perform pg_temp.check('lote liga 2 itens (repetido ignorado)', v_n = 2, v_n::text);
  select total_amount into v_total from public.receivables where id = v_rv;
  perform pg_temp.check('lote aceita valor menor que a soma', v_total = 450, v_total::text);
end $$;

select pg_temp.expect_error('item já pedido é recusado',
  format('select public.create_reimbursement_request(%L, array[%L]::uuid[], %L, 100)', pg_temp.ctx('pay'), pg_temp.ctx('s1'), 'Unimed'),
  'Algum item já tem reembolso pedido');
select pg_temp.expect_error('sem item é recusado',
  format('select public.create_reimbursement_request(%L, array[]::uuid[], %L, 100)', pg_temp.ctx('pay'), 'Unimed'),
  'Escolha ao menos um item');
select pg_temp.expect_error('item de outra dívida é recusado',
  format('select public.create_reimbursement_request(%L, array[%L]::uuid[], %L, 100)', pg_temp.ctx('pay'), pg_temp.ctx('o1'), 'Unimed'),
  'Item não pertence a esta dívida');
select pg_temp.expect_error('valor zero é recusado',
  format('select public.create_reimbursement_request(%L, array[%L]::uuid[], %L, 0)', pg_temp.ctx('pay2'), pg_temp.ctx('o1'), 'Unimed'),
  'Informe um valor maior que zero');
select pg_temp.expect_error('sem pagador é recusado',
  format('select public.create_reimbursement_request(%L, array[%L]::uuid[], %L, 10)', pg_temp.ctx('pay2'), pg_temp.ctx('o1'), '  '),
  'Informe quem vai reembolsar');
select pg_temp.expect_error('dívida de outro espaço é recusada',
  format('select public.create_reimbursement_request(%L, array[]::uuid[], %L, 10)', pg_temp.ctx('pay_other'), 'Unimed'),
  'Access denied');
select pg_temp.expect_error('ligação manual com item de outra dívida é recusada',
  format('insert into public.receivable_payable_items (receivable_id, payable_item_id, workspace_id) values (%L, %L, %L)', pg_temp.ctx('rv1'), pg_temp.ctx('o1'), pg_temp.ctx('ws')),
  'Item não pertence à dívida deste reembolso');
select pg_temp.expect_error('a receber apontando dívida de outro espaço é recusado',
  format('update public.receivables set payable_id = %L where id = %L', pg_temp.ctx('pay_other'), pg_temp.ctx('rv1')),
  'Dívida não pertence a este espaço');

do $$
declare v_n integer; v_tx uuid; v_rv uuid;
begin
  -- Apagar o pedido libera os itens pra um novo pedido.
  delete from public.receivables where id = pg_temp.ctx('rv1');
  v_rv := public.create_reimbursement_request(pg_temp.ctx('pay'), array[pg_temp.ctx('s1')], 'Unimed', 280);
  perform pg_temp.set_ctx('rv1', v_rv);
  perform pg_temp.check('apagar pedido libera o item', v_rv is not null);

  -- Recebimento do plano continua pelo fluxo de sempre.
  v_tx := public.register_receivable_payment(pg_temp.ctx('rv2'), pg_temp.ctx('acc'), 300, current_date);
  perform pg_temp.check('recebimento no pedido ligado', v_tx is not null);

  -- Apagar a dívida mantém os pedidos (o plano ainda deve), sem ligações.
  delete from public.payables where id = pg_temp.ctx('pay');
  select count(*) into v_n from public.receivables where id in (pg_temp.ctx('rv1'), pg_temp.ctx('rv2')) and payable_id is null;
  perform pg_temp.check('apagar dívida mantém os pedidos', v_n = 2, v_n::text);
  select count(*) into v_n from public.receivable_payable_items where receivable_id in (pg_temp.ctx('rv1'), pg_temp.ctx('rv2'));
  perform pg_temp.check('apagar dívida remove as ligações', v_n = 0, v_n::text);
end $$;
reset role;

-- ─── Leitor e de fora ───────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('viewer'));
set local role authenticated;
select pg_temp.expect_error('leitor não pede reembolso',
  format('select public.create_reimbursement_request(%L, array[%L]::uuid[], %L, 10)', pg_temp.ctx('pay2'), pg_temp.ctx('o1'), 'Unimed'),
  'Access denied');
reset role;

select pg_temp.as_user(pg_temp.ctx('outsider'));
set local role authenticated;
do $$
declare v_n integer;
begin
  select count(*) into v_n from public.receivable_payable_items where workspace_id = pg_temp.ctx('ws');
  perform pg_temp.check('de fora não vê ligações', v_n = 0, v_n::text);
end $$;
reset role;

-- ─── service_role (Cato/MCP): passa sem auth.uid() ──────────────────────────
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true) is not null as service_role_claims;
set local role service_role;
do $$
declare v_rv uuid;
begin
  v_rv := public.create_reimbursement_request(pg_temp.ctx('pay2'), array[pg_temp.ctx('o1')], 'Unimed', 50);
  perform pg_temp.check('service_role cria pedido (Cato/MCP)', v_rv is not null);
  perform pg_temp.check('service_role encerra', public.close_receivable(v_rv) = 'written_off');
end $$;
reset role;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from rr_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from rr_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação reembolso: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
