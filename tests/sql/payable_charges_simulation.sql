-- =============================================================================
-- Simulação de multa e juros do A pagar (20260930080000_payable_charges)
-- =============================================================================
-- Regra gravada/limpa pelo save_payable, validação de percentuais, pagamento
-- com multa + juros numa despesa só (amount = principal, fees = encargos),
-- divisão guardada em payable_payments e saldo da conta descontando tudo.
-- Caso real: boleto IPTU SP 334,68 + multa 66,93 + juros 22,06 = 423,67.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/payable_charges_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table pc_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on pc_result to authenticated;
grant usage, select on sequence pc_result_id_seq to authenticated;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into pc_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

do $$
declare
  v_ws uuid; v_user uuid; v_acc uuid; v_pay uuid; v_item uuid; v_tx uuid;
  t record; pp record; pb record; v_balance numeric;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__PC__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'owner') on conflict do nothing;
  insert into public.accounts (workspace_id, name, type) values (v_ws, '__PC__ Conta', 'checking') returning id into v_acc;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);

  -- Regra IPTU SP gravada.
  v_pay := public.save_payable(jsonb_build_object(
    'workspace_id', v_ws, 'creditor', 'Prefeitura', 'description', 'IPTU 2026',
    'fine_mode', 'daily', 'fine_pct', 0.33, 'fine_cap_pct', 20, 'interest_monthly_pct', 1,
    'items', jsonb_build_array(jsonb_build_object('description', 'Prest. 02', 'amount', 334.68, 'due_date', '2026-03-14'))));
  select * into pb from public.payables where id = v_pay;
  perform pg_temp.check('grava regra diária com teto',
    pb.fine_mode = 'daily' and pb.fine_pct = 0.33 and pb.fine_cap_pct = 20 and pb.interest_monthly_pct = 1, row_to_json(pb)::text);

  -- Multa fixa descarta o teto; sem multa zera percentual.
  select id into v_item from public.payable_items where payable_id = v_pay;
  perform public.save_payable(jsonb_build_object('id', v_pay, 'creditor', 'Prefeitura',
    'fine_mode', 'fixed', 'fine_pct', 2, 'fine_cap_pct', 20, 'interest_monthly_pct', 1,
    'items', jsonb_build_array(jsonb_build_object('id', v_item, 'description', 'Prest. 02', 'amount', 334.68, 'due_date', '2026-03-14'))));
  select * into pb from public.payables where id = v_pay;
  perform pg_temp.check('multa fixa não guarda teto', pb.fine_mode = 'fixed' and pb.fine_cap_pct is null);

  perform public.save_payable(jsonb_build_object('id', v_pay, 'creditor', 'Prefeitura',
    'fine_mode', 'none', 'fine_pct', 5, 'interest_monthly_pct', 0,
    'items', jsonb_build_array(jsonb_build_object('id', v_item, 'description', 'Prest. 02', 'amount', 334.68, 'due_date', '2026-03-14'))));
  select * into pb from public.payables where id = v_pay;
  perform pg_temp.check('sem multa zera o percentual', pb.fine_mode = 'none' and pb.fine_pct = 0);

  begin
    perform public.save_payable(jsonb_build_object('id', v_pay, 'creditor', 'Prefeitura', 'fine_mode', 'daily', 'fine_pct', 150,
      'items', jsonb_build_array(jsonb_build_object('id', v_item, 'amount', 334.68, 'due_date', '2026-03-14'))));
    perform pg_temp.check('recusa percentual acima de 100', false);
  exception when others then
    perform pg_temp.check('recusa percentual acima de 100', sqlerrm like 'Percentuais%', sqlerrm);
  end;

  begin
    perform public.save_payable(jsonb_build_object('id', v_pay, 'creditor', 'Prefeitura', 'fine_mode', 'mensal',
      'items', jsonb_build_array(jsonb_build_object('id', v_item, 'amount', 334.68, 'due_date', '2026-03-14'))));
    perform pg_temp.check('recusa tipo de multa inválido', false);
  exception when others then
    perform pg_temp.check('recusa tipo de multa inválido', sqlerrm = 'Tipo de multa inválido', sqlerrm);
  end;

  -- Pagamento do boleto real.
  v_tx := public.register_payable_payment(v_item, v_acc, 334.68, '2026-09-30', null, 66.93, 22.06);
  select amount, fees, type, done into t from public.transactions where id = v_tx;
  perform pg_temp.check('despesa: principal em amount, encargos em fees',
    t.amount = 334.68 and t.fees = 88.99 and t.type = 'expense' and t.done, row_to_json(t)::text);

  select amount, fine_amount, interest_amount into pp from public.payable_payments where transaction_id = v_tx;
  perform pg_temp.check('pagamento guarda multa e juros separados',
    pp.amount = 334.68 and pp.fine_amount = 66.93 and pp.interest_amount = 22.06, row_to_json(pp)::text);

  select coalesce(sum(public.transaction_balance_effect(type, amount, fees)), 0) into v_balance
    from public.transactions where account_id = v_acc and done;
  perform pg_temp.check('saldo desconta o total do boleto (423,67)', v_balance = -423.67, v_balance::text);

  perform pg_temp.check('item quitado só pelo principal',
    (select sum(amount) from public.payable_payments where payable_item_id = v_item) = 334.68);

  -- Sem encargos: fees fica nulo (não 0).
  insert into public.payable_items (workspace_id, payable_id, description, amount, due_date) values (v_ws, v_pay, 'Outra', 50, '2026-10-10')
    returning id into v_item;
  v_tx := public.register_payable_payment(v_item, v_acc, 50, '2026-10-01');
  perform pg_temp.check('sem encargos: fees nulo', (select fees from public.transactions where id = v_tx) is null);

  begin
    perform public.register_payable_payment(v_item, v_acc, 0.01, '2026-10-01', null, -1, 0);
    perform pg_temp.check('recusa encargo negativo', false);
  exception when others then
    perform pg_temp.check('recusa encargo negativo', sqlerrm = 'Multa e juros não podem ser negativos', sqlerrm);
  end;
end $$;

select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from pc_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from pc_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação multa/juros do A pagar: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
