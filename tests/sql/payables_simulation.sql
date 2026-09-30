-- =============================================================================
-- Simulação do A pagar (20260930070000_payables)
-- =============================================================================
-- save_payable (criar, editar, não remove/reduz item pago), pagamento vira
-- despesa efetivada com a categoria, valor acima do restante recusado, apagar
-- a despesa reabre o item, acesso (fora do espaço e leitor), aviso payable_due
-- (D-3, D-1, vencido, sem repetir, encerrado não avisa) e item em aberto fora
-- da projeção de saldo.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/payables_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table pv_ctx (k text primary key, v uuid) on commit drop;
create temp table pv_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on pv_ctx, pv_result to authenticated;
grant usage, select on sequence pv_result_id_seq to authenticated;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into pv_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from pv_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into pv_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.as_user(p_user uuid) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_acc uuid; v_cat uuid;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__PV__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'owner') on conflict do nothing;
  insert into public.accounts (workspace_id, name, type) values (v_ws, '__PV__ Conta', 'checking') returning id into v_acc;
  insert into public.categories (workspace_id, name, type) values (v_ws, '__PV__ Impostos', 'expense') returning id into v_cat;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('user', v_user);
  perform pg_temp.set_ctx('acc', v_acc);
  perform pg_temp.set_ctx('cat', v_cat);
end $$;

-- ─── save_payable + pagamento (como o dono) ─────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('user'));
set local role authenticated;

do $$
declare
  v_ws uuid := pg_temp.ctx('ws'); v_today date := public.local_today();
  v_pay uuid; v_i1 uuid; v_i2 uuid; v_i3 uuid; v_tx uuid; v_n integer; v_proj_before jsonb; v_proj_after jsonb;
  t record;
begin
  v_proj_before := public.get_cashflow_projection(v_ws, 45);

  v_pay := public.save_payable(jsonb_build_object(
    'workspace_id', v_ws, 'creditor', 'Prefeitura', 'description', 'IPTU 2026', 'category_id', pg_temp.ctx('cat'),
    'items', jsonb_build_array(
      jsonb_build_object('description', 'Cota 1', 'amount', 150, 'due_date', v_today - 10),
      jsonb_build_object('description', 'Cota 2', 'amount', 150, 'due_date', v_today + 3),
      jsonb_build_object('description', 'Cota 3', 'amount', 150, 'due_date', v_today + 1))));
  select count(*) into v_n from public.payable_items where payable_id = v_pay;
  perform pg_temp.check('cria a pagar com 3 itens', v_n = 3, v_n::text);
  perform pg_temp.set_ctx('pay', v_pay);

  select id into v_i1 from public.payable_items where payable_id = v_pay and description = 'Cota 1';
  select id into v_i2 from public.payable_items where payable_id = v_pay and description = 'Cota 2';
  select id into v_i3 from public.payable_items where payable_id = v_pay and description = 'Cota 3';
  perform pg_temp.set_ctx('i1', v_i1);
  perform pg_temp.set_ctx('i2', v_i2);
  perform pg_temp.set_ctx('i3', v_i3);

  v_proj_after := public.get_cashflow_projection(v_ws, 45);
  perform pg_temp.check('item em aberto não entra na projeção', v_proj_before = v_proj_after);

  -- Pagamento parcial da cota 1.
  v_tx := public.register_payable_payment(v_i1, pg_temp.ctx('acc'), 100, v_today, null);
  select type, done, amount, category_id, merchant_name, account_id into t from public.transactions where id = v_tx;
  perform pg_temp.check('pagamento vira despesa efetivada',
    t.type = 'expense' and t.done and t.amount = 100 and t.account_id = pg_temp.ctx('acc'), row_to_json(t)::text);
  perform pg_temp.check('despesa leva a categoria do a pagar', t.category_id = pg_temp.ctx('cat'));
  perform pg_temp.check('descrição credor · item', t.merchant_name = 'Prefeitura · Cota 1', t.merchant_name);
  perform pg_temp.set_ctx('tx1', v_tx);

  begin
    perform public.register_payable_payment(v_i1, pg_temp.ctx('acc'), 60, v_today, null);
    perform pg_temp.check('recusa valor acima do restante', false);
  exception when others then
    perform pg_temp.check('recusa valor acima do restante', sqlerrm like 'Valor maior que o que falta%', sqlerrm);
  end;

  -- Edita: tira a cota 1 (tem pagamento) → recusa.
  begin
    perform public.save_payable(jsonb_build_object('id', v_pay, 'creditor', 'Prefeitura', 'items', jsonb_build_array(
      jsonb_build_object('id', v_i2, 'description', 'Cota 2', 'amount', 150, 'due_date', v_today + 3),
      jsonb_build_object('id', v_i3, 'description', 'Cota 3', 'amount', 150, 'due_date', v_today + 1))));
    perform pg_temp.check('não remove item pago', false);
  exception when others then
    perform pg_temp.check('não remove item pago', sqlerrm like '%já tem pagamento%', sqlerrm);
  end;

  -- Reduzir a cota 1 abaixo do pago → recusa.
  begin
    perform public.save_payable(jsonb_build_object('id', v_pay, 'creditor', 'Prefeitura', 'items', jsonb_build_array(
      jsonb_build_object('id', v_i1, 'amount', 50, 'due_date', v_today - 10),
      jsonb_build_object('id', v_i2, 'amount', 150, 'due_date', v_today + 3),
      jsonb_build_object('id', v_i3, 'amount', 150, 'due_date', v_today + 1))));
    perform pg_temp.check('não reduz item abaixo do pago', false);
  exception when others then
    perform pg_temp.check('não reduz item abaixo do pago', sqlerrm like '%não pode ficar menor%', sqlerrm);
  end;

  -- Edição válida: remove a cota 3 (sem pagamento), muda a 2 e adiciona uma nova.
  perform public.save_payable(jsonb_build_object('id', v_pay, 'creditor', 'Prefeitura ', 'description', 'IPTU 2026',
    'category_id', pg_temp.ctx('cat'), 'items', jsonb_build_array(
      jsonb_build_object('id', v_i1, 'description', 'Cota 1', 'amount', 150, 'due_date', v_today - 10),
      jsonb_build_object('id', v_i2, 'description', 'Cota 2', 'amount', 175.5, 'due_date', v_today + 3),
      jsonb_build_object('description', 'Taxa de lixo', 'amount', 80, 'due_date', v_today + 30))));
  select count(*) into v_n from public.payable_items where payable_id = v_pay;
  perform pg_temp.check('edição: remove, altera e adiciona itens', v_n = 3
    and not exists (select 1 from public.payable_items where id = v_i3)
    and exists (select 1 from public.payable_items where id = v_i2 and amount = 175.5)
    and exists (select 1 from public.payable_items where payable_id = v_pay and description = 'Taxa de lixo' and position = 3), v_n::text);
  perform pg_temp.check('edição: credor sem espaço sobrando',
    exists (select 1 from public.payables where id = v_pay and creditor = 'Prefeitura'));

  begin
    perform public.save_payable(jsonb_build_object('workspace_id', v_ws, 'creditor', 'X', 'items', '[]'::jsonb));
    perform pg_temp.check('recusa a pagar sem itens', false);
  exception when others then
    perform pg_temp.check('recusa a pagar sem itens', sqlerrm = 'Adicione pelo menos um item', sqlerrm);
  end;
end $$;
reset role;

-- ─── Apagar a despesa reabre o item ─────────────────────────────────────────
do $$
begin
  delete from public.transactions where id = pg_temp.ctx('tx1');
  perform pg_temp.check('apagar a despesa apaga o pagamento',
    not exists (select 1 from public.payable_payments where payable_item_id = pg_temp.ctx('i1')));
end $$;

-- ─── Acesso ──────────────────────────────────────────────────────────────────
select pg_temp.as_user(gen_random_uuid());
set local role authenticated;
do $$
begin
  begin
    perform public.save_payable(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'creditor', 'Intruso',
      'items', jsonb_build_array(jsonb_build_object('amount', 10, 'due_date', current_date))));
    perform pg_temp.check('fora do espaço não cria', false);
  exception when others then
    perform pg_temp.check('fora do espaço não cria', sqlerrm = 'Access denied', sqlerrm);
  end;
  begin
    perform public.register_payable_payment(pg_temp.ctx('i2'), pg_temp.ctx('acc'), 10, current_date, null);
    perform pg_temp.check('fora do espaço não paga', false);
  exception when others then
    perform pg_temp.check('fora do espaço não paga', sqlerrm = 'Access denied', sqlerrm);
  end;
  perform pg_temp.check('fora do espaço não vê', not exists (select 1 from public.payables where id = pg_temp.ctx('pay')));
end $$;
reset role;

-- ─── payable_due ─────────────────────────────────────────────────────────────
do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_keys text;
begin
  perform public.generate_review_alerts();
  select string_agg(milestone_key, ',' order by milestone_key) into v_keys
    from public.notifications where workspace_id = v_ws and type = 'payable_due';
  -- Cota 1 vencida (−10), Cota 2 em D-3, taxa de lixo em D+30 (fora do lead).
  perform pg_temp.check('avisa vencido e D-3', v_keys = 'due_minus_3,overdue', v_keys);
  perform pg_temp.check('título do vencido',
    exists (select 1 from public.notifications where workspace_id = v_ws and type = 'payable_due'
            and related_entity_id = pg_temp.ctx('i1') and title = 'Prefeitura · Cota 1 — venceu'
            and body like 'R$ 150,00 em aberto%'));

  perform public.generate_review_alerts();
  perform pg_temp.check('não repete no mesmo marco',
    (select count(*) from public.notifications where workspace_id = v_ws and type = 'payable_due') = 2);

  -- Item quitado não avisa; encerrado não avisa.
  delete from public.notifications where workspace_id = v_ws and type = 'payable_due';
  insert into public.payable_payments (workspace_id, payable_item_id, amount, paid_at)
    values (v_ws, pg_temp.ctx('i1'), 150, current_date);
  perform public.generate_review_alerts();
  perform pg_temp.check('item quitado não avisa',
    not exists (select 1 from public.notifications where workspace_id = v_ws and type = 'payable_due' and related_entity_id = pg_temp.ctx('i1')));

  delete from public.notifications where workspace_id = v_ws and type = 'payable_due';
  update public.payables set closed_at = now() where id = pg_temp.ctx('pay');
  perform public.generate_review_alerts();
  perform pg_temp.check('encerrado não avisa',
    not exists (select 1 from public.notifications where workspace_id = v_ws and type = 'payable_due'));

  begin
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.ctx('user'), 'role', 'authenticated')::text, true);
    perform public.register_payable_payment(pg_temp.ctx('i2'), pg_temp.ctx('acc'), 10, current_date, null);
    perform pg_temp.check('encerrado não recebe pagamento', false);
  exception when others then
    perform pg_temp.check('encerrado não recebe pagamento', sqlerrm = 'Esse a pagar está encerrado', sqlerrm);
  end;
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from pv_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from pv_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação A pagar: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
