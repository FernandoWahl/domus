-- =============================================================================
-- Simulação de tipos de dívida e financiamento (20260930090000)
-- =============================================================================
-- Dados reais do contrato habitacional (CAIXA, Price, 8,16% a.a., saldo
-- 163.213,67 em 10/09/2026, 144 parcelas, seguro 113,15 + taxa 25).
-- Cobre: geração das parcelas, pagamento com valor real (regenera futuras),
-- vínculo de lançamento existente, FGTS, amortização extra (prazo/parcela),
-- resumo anual, item sem vencimento, fluxo de caixa ligado/morto.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/payable_financing_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table pf_ctx (k text primary key, v uuid) on commit drop;
create temp table pf_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into pf_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from pf_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into pf_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

-- Índices controlados pelo teste (sem depender do que veio do Banco Central).
delete from public.index_rates;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_acc uuid; v_ws2 uuid; v_acc2 uuid;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__PF__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'owner') on conflict do nothing;
  insert into public.accounts (workspace_id, name, type) values (v_ws, '__PF__ Conta', 'checking') returning id into v_acc;
  insert into public.workspaces (name, owner_id) values ('__PF__ Outro', v_user) returning id into v_ws2;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws2, v_user, 'owner') on conflict do nothing;
  insert into public.accounts (workspace_id, name, type) values (v_ws2, '__PF__ Conta 2', 'checking') returning id into v_acc2;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('user', v_user);
  perform pg_temp.set_ctx('acc', v_acc);
  perform pg_temp.set_ctx('acc2', v_acc2);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
end $$;

-- ─── Geração ─────────────────────────────────────────────────────────────────
do $$
declare v_pay uuid; r record; v_n integer; v_sum numeric;
begin
  v_pay := public.save_payable(jsonb_build_object(
    'workspace_id', pg_temp.ctx('ws'), 'creditor', 'CAIXA', 'description', 'Apartamento', 'kind', 'financing',
    'in_cashflow', true, 'payment_account_id', pg_temp.ctx('acc'),
    'financing', jsonb_build_object('bank', 'CAIXA', 'system', 'price', 'annual_rate', 8.16, 'indexer', 'tr',
      'reference_balance', 163213.67, 'reference_date', '2026-09-10', 'remaining_months', 144, 'due_day', 10,
      'insurance_monthly', 113.15, 'admin_fee_monthly', 25)));
  perform pg_temp.set_ctx('fin', v_pay);

  select count(*), sum(amortization) into v_n, v_sum from public.payable_items where payable_id = v_pay;
  perform pg_temp.check('gera 144 parcelas', v_n = 144, v_n::text);
  perform pg_temp.check('amortizações somam o saldo', v_sum = 163213.67, v_sum::text);

  select * into r from public.payable_items where payable_id = v_pay order by due_date limit 1;
  perform pg_temp.check('1ª parcela 10/10/2026 = Price 1.781,06 + seguro + taxa',
    r.due_date = '2026-10-10' and r.amortization = 671.21 and r.interest = 1109.85 and r.amount = 1919.21 and r.installment_number = 1,
    row_to_json(r)::text);
  perform pg_temp.set_ctx('p1', r.id);

  perform pg_temp.check('última parcela em 10/09/2038',
    (select max(due_date) from public.payable_items where payable_id = v_pay) = '2038-09-10');
  perform pg_temp.check('saldo devedor inicial', public.payable_financing_balance(v_pay) = 163213.67);

  begin
    perform public.save_payable(jsonb_build_object('id', v_pay, 'creditor', 'CAIXA', 'kind', 'loan',
      'items', jsonb_build_array(jsonb_build_object('amount', 1, 'due_date', '2026-10-10'))));
    perform pg_temp.check('financiamento não vira outro tipo', false);
  exception when others then
    perform pg_temp.check('financiamento não vira outro tipo', sqlerrm like 'Financiamento não pode virar%', sqlerrm);
  end;
end $$;

-- ─── Fluxo de caixa: financiamento (ligado) entra; dívida morta não ─────────
do $$
declare v_proj jsonb; v_dead uuid;
begin
  v_dead := public.save_payable(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'creditor', 'Prefeitura', 'kind', 'tax',
    'items', jsonb_build_array(jsonb_build_object('description', 'IPTU', 'amount', 500, 'due_date', public.local_today() + 5))));
  v_proj := public.get_cashflow_projection(pg_temp.ctx('ws'), 45);
  perform pg_temp.check('parcela do financiamento entra na projeção',
    exists (select 1 from jsonb_array_elements(v_proj -> 'events') e
            where e ->> 'kind' = 'payable' and (e ->> 'amount')::numeric = -1919.21 and e ->> 'account' = '__PF__ Conta'),
    (v_proj -> 'events')::text);
  perform pg_temp.check('dívida morta não entra na projeção',
    not exists (select 1 from jsonb_array_elements(v_proj -> 'events') e where e ->> 'name' like 'Prefeitura%'));

  begin
    perform public.save_payable(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'creditor', 'X', 'kind', 'tax', 'in_cashflow', true,
      'items', jsonb_build_array(jsonb_build_object('amount', 1, 'due_date', '2026-10-10'))));
    perform pg_temp.check('fluxo exige conta', false);
  exception when others then
    perform pg_temp.check('fluxo exige conta', sqlerrm like 'Escolha a conta%', sqlerrm);
  end;
end $$;

-- ─── Item sem vencimento ─────────────────────────────────────────────────────
do $$
declare v_p uuid;
begin
  v_p := public.save_payable(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'creditor', 'Tio João', 'kind', 'personal',
    'items', jsonb_build_array(jsonb_build_object('description', 'Empréstimo', 'amount', 2000))));
  perform pg_temp.check('pessoa aceita item sem vencimento',
    exists (select 1 from public.payable_items where payable_id = v_p and due_date is null));
  -- Desde a 20260930100000 qualquer tipo aceita (dívida ativa esperando negociação).
  v_p := public.save_payable(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'creditor', 'Prefeitura', 'kind', 'tax',
    'in_cashflow', true, 'payment_account_id', pg_temp.ctx('acc'),
    'items', jsonb_build_array(jsonb_build_object('description', 'Dívida ativa', 'amount', 4733.46))));
  perform pg_temp.check('imposto aceita item sem vencimento',
    exists (select 1 from public.payable_items where payable_id = v_p and due_date is null));
  perform pg_temp.check('item sem vencimento fica fora da projeção mesmo no fluxo',
    not exists (select 1 from jsonb_array_elements(public.get_cashflow_projection(pg_temp.ctx('ws'), 45) -> 'events') e
                where (e ->> 'amount')::numeric = -4733.46));
  perform public.generate_review_alerts();
  perform pg_temp.check('item sem vencimento não gera aviso',
    not exists (select 1 from public.notifications n join public.payable_items i on i.id = n.related_entity_id
                where i.payable_id = v_p));
end $$;

-- ─── Pagamento com valor real do demonstrativo ──────────────────────────────
do $$
declare v_pay uuid := pg_temp.ctx('fin'); v_tx uuid; t record; r record;
begin
  -- 10/10/2026 real: 1.784,06 (amort. 672,34 + juros 1.111,72) + seguro 113,15 + taxa 25 = 1.922,21
  v_tx := public.register_payable_payment(pg_temp.ctx('p1'), pg_temp.ctx('acc'), null, '2026-10-10', null, 0, 0, 'account', null,
    jsonb_build_object('amortization', 672.34, 'interest', 1111.72, 'insurance', 113.15, 'admin_fee', 25));
  select amount, fees into t from public.transactions where id = v_tx;
  perform pg_temp.check('despesa com o valor real da parcela', t.amount = 1922.21 and t.fees is null, row_to_json(t)::text);
  perform pg_temp.check('parcela vira o valor real',
    exists (select 1 from public.payable_items where id = pg_temp.ctx('p1') and amount = 1922.21 and amortization = 672.34));
  perform pg_temp.check('saldo abate a amortização real', public.payable_financing_balance(v_pay) = 162541.33,
    public.payable_financing_balance(v_pay)::text);

  select count(*) as n, min(installment_number) as first_open into r from public.payable_items i
    where i.payable_id = v_pay and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id);
  perform pg_temp.check('futuras regeneradas: 143 a partir da nº 2', r.n = 143 and r.first_open = 2, row_to_json(r)::text);

  begin
    perform public.register_payable_payment(pg_temp.ctx('p1'), pg_temp.ctx('acc'), null, '2026-10-10');
    perform pg_temp.check('não paga a mesma parcela 2x', false);
  exception when others then
    perform pg_temp.check('não paga a mesma parcela 2x', sqlerrm = 'Essa parcela já foi paga', sqlerrm);
  end;
end $$;

-- ─── Vincular lançamento existente (débito automático) ──────────────────────
do $$
declare v_pay uuid := pg_temp.ctx('fin'); v_item uuid; v_tx uuid; v_other uuid; v_income uuid; v_n integer;
begin
  select id into v_item from public.payable_items i where i.payable_id = v_pay
    and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id) order by due_date limit 1;
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
    values (pg_temp.ctx('ws'), pg_temp.ctx('acc'), 1925.40, 'expense', '2026-11-10', 'DEB AUTOM CAIXA HAB', true) returning id into v_tx;
  select count(*) into v_n from public.transactions where workspace_id = pg_temp.ctx('ws');

  perform public.register_payable_payment(v_item, null, null, '2026-11-10', null, 0, 0, 'linked', v_tx, null);
  perform pg_temp.check('vínculo não cria lançamento novo',
    (select count(*) from public.transactions where workspace_id = pg_temp.ctx('ws')) = v_n);
  perform pg_temp.check('vínculo registra pagamento com origem linked',
    exists (select 1 from public.payable_payments where transaction_id = v_tx and source = 'linked'));

  select id into v_item from public.payable_items i where i.payable_id = v_pay
    and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id) order by due_date limit 1;
  begin
    perform public.register_payable_payment(v_item, null, null, '2026-12-10', null, 0, 0, 'linked', v_tx, null);
    perform pg_temp.check('recusa lançamento já vinculado', false);
  exception when others then
    perform pg_temp.check('recusa lançamento já vinculado', sqlerrm like 'Esse lançamento já está vinculado%', sqlerrm);
  end;

  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
    values ((select workspace_id from public.accounts where id = pg_temp.ctx('acc2')), pg_temp.ctx('acc2'), 10, 'expense', '2026-12-10', 'X', true)
    returning id into v_other;
  begin
    perform public.register_payable_payment(v_item, null, null, '2026-12-10', null, 0, 0, 'linked', v_other, null);
    perform pg_temp.check('recusa lançamento de outro espaço', false);
  exception when others then
    perform pg_temp.check('recusa lançamento de outro espaço', sqlerrm = 'Lançamento não encontrado', sqlerrm);
  end;

  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
    values (pg_temp.ctx('ws'), pg_temp.ctx('acc'), 10, 'income', '2026-12-10', 'Y', true) returning id into v_income;
  begin
    perform public.register_payable_payment(v_item, null, null, '2026-12-10', null, 0, 0, 'linked', v_income, null);
    perform pg_temp.check('recusa vincular receita', false);
  exception when others then
    perform pg_temp.check('recusa vincular receita', sqlerrm = 'Só dá para vincular uma despesa', sqlerrm);
  end;
end $$;

-- ─── Amortização extra com FGTS reduzindo prazo ─────────────────────────────
do $$
declare v_pay uuid := pg_temp.ctx('fin'); v_before integer; v_after integer; v_next_before numeric; v_next_after numeric;
  v_n integer; v_saldo numeric;
begin
  select count(*) into v_before from public.payable_items where payable_id = v_pay;
  select amortization + interest into v_next_before from public.payable_items i where i.payable_id = v_pay
    and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id) order by due_date limit 1;
  select count(*) into v_n from public.transactions where workspace_id = pg_temp.ctx('ws');
  v_saldo := public.payable_financing_balance(v_pay);

  perform public.register_extra_amortization(v_pay, '2026-11-20', 50000, 'reduce_term', 'fgts');
  perform pg_temp.check('FGTS não cria lançamento', (select count(*) from public.transactions where workspace_id = pg_temp.ctx('ws')) = v_n);
  perform pg_temp.check('saldo cai 50 mil', public.payable_financing_balance(v_pay) = v_saldo - 50000);

  select count(*) into v_after from public.payable_items where payable_id = v_pay;
  select amortization + interest into v_next_after from public.payable_items i where i.payable_id = v_pay
    and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id) order by due_date limit 1;
  perform pg_temp.check('reduzir prazo: menos parcelas', v_after < v_before, v_before || ' → ' || v_after);
  perform pg_temp.check('reduzir prazo: parcela praticamente igual', abs(v_next_after - v_next_before) < 15,
    v_next_before || ' → ' || v_next_after);
  perform pg_temp.check('reduzir prazo: amortizações fecham o saldo',
    (select sum(amortization) from public.payable_items i where i.payable_id = v_pay
       and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)) = public.payable_financing_balance(v_pay));
  perform pg_temp.set_ctx('dummy', null);
  perform set_config('pf.count_after_term', v_after::text, true);
end $$;

-- ─── Amortização extra pela conta reduzindo parcela ─────────────────────────
do $$
declare v_pay uuid := pg_temp.ctx('fin'); v_before integer; v_after integer; v_next_before numeric; v_next_after numeric; t record;
begin
  select count(*) into v_before from public.payable_items where payable_id = v_pay;
  select amount into v_next_before from public.payable_items i where i.payable_id = v_pay
    and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id) order by due_date limit 1;

  perform public.register_extra_amortization(v_pay, '2026-11-25', 10000, 'reduce_payment', 'account', pg_temp.ctx('acc'));
  select amount, merchant_name into t from public.transactions where merchant_name = 'CAIXA · Amortização extra';
  perform pg_temp.check('amortização pela conta cria despesa', t.amount = 10000, row_to_json(t)::text);

  select count(*) into v_after from public.payable_items where payable_id = v_pay;
  select amount into v_next_after from public.payable_items i where i.payable_id = v_pay
    and not exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id) order by due_date limit 1;
  perform pg_temp.check('reduzir parcela: mesmo prazo', v_after = v_before, v_before || ' → ' || v_after);
  perform pg_temp.check('reduzir parcela: parcela menor', v_next_after < v_next_before, v_next_before || ' → ' || v_next_after);

  begin
    perform public.register_extra_amortization(v_pay, '2026-11-25', 99999999, 'reduce_term', 'fgts');
    perform pg_temp.check('recusa amortização acima do saldo', false);
  exception when others then
    perform pg_temp.check('recusa amortização acima do saldo', sqlerrm like 'Valor precisa ser maior que zero e até o saldo%', sqlerrm);
  end;
end $$;

-- ─── Pago fora do Domus (20260930110000) ─────────────────────────────────────
do $$
declare v_p uuid; v_item uuid; v_n integer; v_saldo numeric;
begin
  v_p := public.save_payable(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'creditor', 'Prefeitura', 'kind', 'tax',
    'items', jsonb_build_array(jsonb_build_object('description', 'Parcela 1', 'amount', 334.68, 'due_date', '2026-02-14'))));
  select id into v_item from public.payable_items where payable_id = v_p;
  select count(*) into v_n from public.transactions where workspace_id = pg_temp.ctx('ws');
  perform public.register_payable_payment(v_item, null, 334.68, '2026-02-14', null, 0, 0, 'external');
  perform pg_temp.check('externo: parcela quitada sem lançamento',
    (select count(*) from public.transactions where workspace_id = pg_temp.ctx('ws')) = v_n
    and exists (select 1 from public.payable_payments where payable_item_id = v_item and source = 'external' and transaction_id is null and amount = 334.68));

  v_saldo := public.payable_financing_balance(pg_temp.ctx('fin'));
  perform public.register_extra_amortization(pg_temp.ctx('fin'), '2026-11-26', 1000, 'reduce_payment', 'external');
  perform pg_temp.check('externo: amortização extra abate saldo sem lançamento',
    public.payable_financing_balance(pg_temp.ctx('fin')) = v_saldo - 1000
    and (select count(*) from public.transactions where workspace_id = pg_temp.ctx('ws')) = v_n);
end $$;

-- ─── Correção pela TR (20260930120000) ──────────────────────────────────────
-- Contrato real: saldo 163.213,67 em 10/09/2026; 10/10 usa a TR de 10/08
-- (0,1709%) → demonstrativo: amortização 672,34 + juros 1.111,72.
do $$
declare v_p uuid; r record; v_saldo numeric;
begin
  insert into public.index_rates (index, ref_date, value) values
    ('tr', '2026-08-10', 0.1709), ('tr', '2026-09-10', 0.1707),
    ('tr', '2025-10-01', 0.2), ('tr', '2026-09-01', 0.1);  -- média do dia 1 = 0,15
  v_p := public.save_payable(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'creditor', 'CAIXA TR', 'kind', 'financing',
    'financing', jsonb_build_object('system', 'price', 'annual_rate', 8.16, 'indexer', 'tr',
      'reference_balance', 163213.67, 'reference_date', '2026-09-10', 'remaining_months', 144, 'due_day', 10,
      'insurance_monthly', 113.15, 'admin_fee_monthly', 25)));

  select * into r from public.payable_items where payable_id = v_p order by due_date limit 1;
  perform pg_temp.check('TR: 10/10 bate com o demonstrativo (±5 centavos)',
    abs(r.amortization - 672.34) <= 0.05 and abs(r.interest - 1111.72) <= 0.05 and r.correction = 278.93,
    row_to_json(r)::text);

  -- Dezembro ainda sem TR publicada (período de 10/10): média do dia 1 = 0,15%.
  select * into r from public.payable_items where payable_id = v_p and installment_number = 3;
  perform pg_temp.check('TR: mês sem índice usa a média (0,15%)',
    r.correction = round((163213.67 + 278.93 - 672.35 + (select correction from public.payable_items where payable_id = v_p and installment_number = 2)
                          - (select amortization from public.payable_items where payable_id = v_p and installment_number = 2)) * 0.0015, 2),
    row_to_json(r)::text);

  -- TR de 10/10 publicada: recalcula e dezembro passa a usar 0,5%.
  insert into public.index_rates (index, ref_date, value) values ('tr', '2026-10-10', 0.5);
  perform public.refresh_indexed_financings();
  select * into r from public.payable_items where payable_id = v_p and installment_number = 3;
  perform pg_temp.check('TR: índice novo recalcula as parcelas em aberto',
    r.correction = round((163213.67 + 278.93 - 672.35 + (select correction from public.payable_items where payable_id = v_p and installment_number = 2)
                          - (select amortization from public.payable_items where payable_id = v_p and installment_number = 2)) * 0.005, 2),
    row_to_json(r)::text);

  -- Pagar outubro com o valor real: saldo soma a correção e desconta a amortização real.
  select * into r from public.payable_items where payable_id = v_p and installment_number = 1;
  perform public.register_payable_payment(r.id, null, null, '2026-10-10', null, 0, 0, 'external', null,
    jsonb_build_object('amortization', 672.34, 'interest', 1111.72, 'insurance', 113.15, 'admin_fee', 25));
  v_saldo := public.payable_financing_balance(v_p);
  perform pg_temp.check('TR: saldo = referência + correção paga − amortização paga', v_saldo = 162820.26, v_saldo::text);

  -- Parcela paga antes de existir correção (caso real em produção): o
  -- refresh preenche a correção retroativa e o saldo passa a considerá-la.
  update public.payable_items set correction = null where payable_id = v_p and installment_number = 1;
  perform public.refresh_indexed_financings();
  perform pg_temp.check('TR: correção retroativa da parcela paga',
    (select correction from public.payable_items where payable_id = v_p and installment_number = 1) = 278.93
    and public.payable_financing_balance(v_p) = 162820.26);

  -- Sem indexação: nenhuma correção.
  v_p := public.save_payable(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'creditor', 'Sem índice', 'kind', 'financing',
    'financing', jsonb_build_object('system', 'price', 'annual_rate', 12, 'indexer', 'none',
      'reference_balance', 1000, 'reference_date', '2026-09-10', 'remaining_months', 10, 'due_day', 10)));
  perform pg_temp.check('sem índice: nenhuma correção',
    not exists (select 1 from public.payable_items where payable_id = v_p and correction is not null));
end $$;

-- ─── Resumo anual ────────────────────────────────────────────────────────────
do $$
declare s jsonb;
begin
  s := public.get_payable_annual_summary(pg_temp.ctx('fin'), 2026);
  -- 2 parcelas pagas (10/10 real + 11/10 vinculada com a divisão estimada) + 61 mil extras (50 FGTS + 10 conta + 1 externo).
  perform pg_temp.check('resumo: 2 pagamentos e 61 mil extras',
    (s ->> 'payments')::int = 2 and (s ->> 'extra_amortization')::numeric = 61000, s::text);
  perform pg_temp.check('resumo: juros inclui a parcela de outubro', (s ->> 'interest')::numeric > 1111.72, s::text);
  perform pg_temp.check('resumo: saldo em 31/12 = saldo atual',
    (s ->> 'balance_end')::numeric = public.payable_financing_balance(pg_temp.ctx('fin')), s::text);
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from pf_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from pf_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação financiamento: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
