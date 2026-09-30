-- =============================================================================
-- Simulação: fatura fatura-a-fatura, não por data (20260930130000)
-- =============================================================================
-- Reproduz o bug real de hoje (parcela 1/3 e 2/3 na mesma fatura, pulando a
-- seguinte) num cartão com fechamento dinâmico (due_day=5, closing_days_buffer=6
-- — mesma config do Cartão Mercado Pago real) e âncora dia 30. Prova que, após
-- a correção, cada parcela cai exatamente 1 fatura depois da anterior — nunca
-- mais colide nem pula — tanto via create_recurrence (installment e fixed)
-- quanto via create_installment_transaction_card (import). Também confere que
-- âncora segura (dia 15) e período custom (dias, não mês) não mudam.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/recurrence_invoice_period_walk_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table rw_ctx (k text primary key, v uuid) on commit drop;
create temp table rw_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into rw_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from rw_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into rw_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

-- Soma n meses a (mês, ano), 1-indexado.
create function pg_temp.add_months(p_month integer, p_year integer, p_n integer, out out_month integer, out out_year integer)
language sql as $$
  select ((p_month - 1 + p_n) % 12) + 1, p_year + ((p_month - 1 + p_n) / 12)
$$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_card uuid;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__RW__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'owner') on conflict do nothing;
  -- mesma config do Cartão Mercado Pago real que gerou o bug.
  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day, is_closing_date_dynamic, closing_days_buffer)
  values (v_ws, '__RW__ Cartão', 5000, 30, 5, true, 6)
  returning id into v_card;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('user', v_user);
  perform pg_temp.set_ctx('card', v_card);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
end $$;

-- ─── Caso 1: create_recurrence (installment), âncora dia 30 — caso real ──────
do $$
declare
  v_result jsonb; v_rec uuid;
  v_m1 integer; v_y1 integer; v_m2 integer; v_y2 integer; v_m3 integer; v_y3 integer;
  v_exp2 record; v_exp3 record;
  v_inv1 uuid; v_inv2 uuid; v_inv3 uuid;
begin
  v_result := public.create_recurrence(jsonb_build_object(
    'workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'credit_card_id', pg_temp.ctx('card'), 'merchant_name', 'PET LOVE',
    'amount', 108.49, 'value_mode', 'total', 'period', 'monthly',
    'start_number', 1, 'total_count', 3, 'first_date', '2026-09-30'
  ));
  v_rec := (v_result ->> 'recurrence_id')::uuid;

  select t.invoice_id, i.month, i.year into v_inv1, v_m1, v_y1
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 1;
  select t.invoice_id, i.month, i.year into v_inv2, v_m2, v_y2
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 2;
  select t.invoice_id, i.month, i.year into v_inv3, v_m3, v_y3
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 3;

  select * into v_exp2 from pg_temp.add_months(v_m1, v_y1, 1);
  select * into v_exp3 from pg_temp.add_months(v_m1, v_y1, 2);

  perform pg_temp.check('installment: parcela 2 é exatamente 1 fatura depois da 1',
    (v_m2, v_y2) = (v_exp2.out_month, v_exp2.out_year),
    format('parcela1=%s/%s parcela2=%s/%s esperado=%s/%s', v_m1, v_y1, v_m2, v_y2, v_exp2.out_month, v_exp2.out_year));
  perform pg_temp.check('installment: parcela 3 é exatamente 2 faturas depois da 1',
    (v_m3, v_y3) = (v_exp3.out_month, v_exp3.out_year),
    format('parcela1=%s/%s parcela3=%s/%s esperado=%s/%s', v_m1, v_y1, v_m3, v_y3, v_exp3.out_month, v_exp3.out_year));
  perform pg_temp.check('installment: 3 faturas distintas (não colide)',
    v_inv1 <> v_inv2 and v_inv2 <> v_inv3 and v_inv1 <> v_inv3);
end $$;

-- ─── Caso 2: create_installment_transaction_card (import), mesmo cenário ────
do $$
declare
  v_group uuid;
  v_m1 integer; v_y1 integer; v_m2 integer; v_y2 integer; v_m3 integer; v_y3 integer;
  v_exp2 record; v_exp3 record;
  v_inv1 uuid; v_inv2 uuid; v_inv3 uuid;
begin
  v_group := public.create_installment_transaction_card(
    pg_temp.ctx('ws'), pg_temp.ctx('card'), null, 'AMAZON', 300.00, 3, '2026-09-30', 'AMAZON'
  );

  select t.invoice_id, i.month, i.year into v_inv1, v_m1, v_y1
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.installment_group_id = v_group and t.installment_number = 1;
  select t.invoice_id, i.month, i.year into v_inv2, v_m2, v_y2
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.installment_group_id = v_group and t.installment_number = 2;
  select t.invoice_id, i.month, i.year into v_inv3, v_m3, v_y3
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.installment_group_id = v_group and t.installment_number = 3;

  select * into v_exp2 from pg_temp.add_months(v_m1, v_y1, 1);
  select * into v_exp3 from pg_temp.add_months(v_m1, v_y1, 2);

  perform pg_temp.check('import: parcela 2 é exatamente 1 fatura depois da 1',
    (v_m2, v_y2) = (v_exp2.out_month, v_exp2.out_year),
    format('parcela1=%s/%s parcela2=%s/%s esperado=%s/%s', v_m1, v_y1, v_m2, v_y2, v_exp2.out_month, v_exp2.out_year));
  perform pg_temp.check('import: parcela 3 é exatamente 2 faturas depois da 1',
    (v_m3, v_y3) = (v_exp3.out_month, v_exp3.out_year),
    format('parcela1=%s/%s parcela3=%s/%s esperado=%s/%s', v_m1, v_y1, v_m3, v_y3, v_exp3.out_month, v_exp3.out_year));
  perform pg_temp.check('import: 3 faturas distintas (não colide)',
    v_inv1 <> v_inv2 and v_inv2 <> v_inv3 and v_inv1 <> v_inv3);
end $$;

-- ─── Caso 3: fixed (assinatura mensal no cartão), 3 "meses" via cron ────────
do $$
declare
  v_fixed uuid;
  v_m1 integer; v_y1 integer; v_m2 integer; v_y2 integer; v_m3 integer; v_y3 integer;
  v_exp2 record; v_exp3 record;
begin
  insert into public.recurrences (
    workspace_id, kind, origin, type, credit_card_id, merchant_name, amount,
    period, anchor_date, start_number, day_of_month, next_number, next_date, created_by
  ) values (
    pg_temp.ctx('ws'), 'fixed', 'manual', 'expense', pg_temp.ctx('card'), '__RW__ Assinatura', 50,
    'monthly', '2026-09-30', 1, 30, 1, '2026-09-30', pg_temp.ctx('user')
  ) returning id into v_fixed;

  perform public.recurrence_insert_occurrence(v_fixed, 1, '2026-09-30', 50, false, 'manual');
  perform public.recurrence_insert_occurrence(v_fixed, 2, '2026-10-30', 50, false, 'manual');
  perform public.recurrence_insert_occurrence(v_fixed, 3, '2026-11-30', 50, false, 'manual');

  select i.month, i.year into v_m1, v_y1
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_fixed and t.installment_number = 1;
  select i.month, i.year into v_m2, v_y2
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_fixed and t.installment_number = 2;
  select i.month, i.year into v_m3, v_y3
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_fixed and t.installment_number = 3;

  select * into v_exp2 from pg_temp.add_months(v_m1, v_y1, 1);
  select * into v_exp3 from pg_temp.add_months(v_m1, v_y1, 2);

  perform pg_temp.check('fixed: mês 2 é exatamente 1 fatura depois do 1 (chamadas separadas, simula cron)',
    (v_m2, v_y2) = (v_exp2.out_month, v_exp2.out_year),
    format('mes1=%s/%s mes2=%s/%s esperado=%s/%s', v_m1, v_y1, v_m2, v_y2, v_exp2.out_month, v_exp2.out_year));
  perform pg_temp.check('fixed: mês 3 é exatamente 2 faturas depois do 1',
    (v_m3, v_y3) = (v_exp3.out_month, v_exp3.out_year),
    format('mes1=%s/%s mes3=%s/%s esperado=%s/%s', v_m1, v_y1, v_m3, v_y3, v_exp3.out_month, v_exp3.out_year));
end $$;

-- ─── Caso 4 (regressão): âncora segura, dia 15 — já funcionava, continua ────
do $$
declare
  v_result jsonb; v_rec uuid;
  v_m1 integer; v_y1 integer; v_m2 integer; v_y2 integer; v_m3 integer; v_y3 integer;
  v_exp2 record; v_exp3 record;
begin
  v_result := public.create_recurrence(jsonb_build_object(
    'workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'credit_card_id', pg_temp.ctx('card'), 'merchant_name', 'MERCADO',
    'amount', 300, 'value_mode', 'total', 'period', 'monthly',
    'start_number', 1, 'total_count', 3, 'first_date', '2026-01-15'
  ));
  v_rec := (v_result ->> 'recurrence_id')::uuid;

  select i.month, i.year into v_m1, v_y1
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 1;
  select i.month, i.year into v_m2, v_y2
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 2;
  select i.month, i.year into v_m3, v_y3
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 3;

  select * into v_exp2 from pg_temp.add_months(v_m1, v_y1, 1);
  select * into v_exp3 from pg_temp.add_months(v_m1, v_y1, 2);

  perform pg_temp.check('regressão: âncora segura (dia 15) continua sequência corrida',
    (v_m2, v_y2) = (v_exp2.out_month, v_exp2.out_year) and (v_m3, v_y3) = (v_exp3.out_month, v_exp3.out_year),
    format('%s/%s · %s/%s · %s/%s', v_m1, v_y1, v_m2, v_y2, v_m3, v_y3));
end $$;

-- ─── Caso 5.1: first_invoice_month/year força a fatura da 1ª parcela ───────
do $$
declare
  v_result jsonb; v_rec uuid;
  v_m1 integer; v_y1 integer; v_m2 integer; v_y2 integer; v_m3 integer; v_y3 integer;
  v_exp2 record; v_exp3 record;
begin
  -- data cairia em nov/2026 por padrão (mesmo card/âncora do caso 1) — força dez/2026.
  v_result := public.create_recurrence(jsonb_build_object(
    'workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'credit_card_id', pg_temp.ctx('card'), 'merchant_name', 'PET LOVE (fatura escolhida)',
    'amount', 90, 'value_mode', 'total', 'period', 'monthly',
    'start_number', 1, 'total_count', 3, 'first_date', '2026-09-30',
    'first_invoice_month', 12, 'first_invoice_year', 2026
  ));
  v_rec := (v_result ->> 'recurrence_id')::uuid;

  select i.month, i.year into v_m1, v_y1
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 1;
  select i.month, i.year into v_m2, v_y2
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 2;
  select i.month, i.year into v_m3, v_y3
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 3;

  select * into v_exp2 from pg_temp.add_months(v_m1, v_y1, 1);
  select * into v_exp3 from pg_temp.add_months(v_m1, v_y1, 2);

  perform pg_temp.check('override: 1ª parcela respeita first_invoice_month/year (não a data)',
    (v_m1, v_y1) = (12, 2026), format('%s/%s', v_m1, v_y1));
  perform pg_temp.check('override: 2ª e 3ª continuam andando fatura-a-fatura a partir da escolhida',
    (v_m2, v_y2) = (v_exp2.out_month, v_exp2.out_year) and (v_m3, v_y3) = (v_exp3.out_month, v_exp3.out_year),
    format('%s/%s · %s/%s · %s/%s', v_m1, v_y1, v_m2, v_y2, v_m3, v_y3));
end $$;

-- ─── Caso 5 (regressão): period='custom' não entra no branch novo ───────────
do $$
declare
  v_result jsonb; v_rec uuid;
  v_date1 date; v_date2 date;
  v_m1 integer; v_y1 integer; v_m2 integer; v_y2 integer;
  v_exp1_m integer; v_exp1_y integer; v_exp2_m integer; v_exp2_y integer;
begin
  v_result := public.create_recurrence(jsonb_build_object(
    'workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'credit_card_id', pg_temp.ctx('card'), 'merchant_name', 'PARCELA CUSTOM',
    'amount', 200, 'value_mode', 'total', 'period', 'custom', 'interval_days', 15,
    'start_number', 1, 'total_count', 2, 'first_date', '2026-09-30'
  ));
  v_rec := (v_result ->> 'recurrence_id')::uuid;

  v_date1 := public.recurrence_occurrence_date('2026-09-30', 'custom', 15, 0);
  v_date2 := public.recurrence_occurrence_date('2026-09-30', 'custom', 15, 1);
  select out_month, out_year into v_exp1_m, v_exp1_y from public.compute_invoice_period_for_card(pg_temp.ctx('card'), v_date1);
  select out_month, out_year into v_exp2_m, v_exp2_y from public.compute_invoice_period_for_card(pg_temp.ctx('card'), v_date2);

  select i.month, i.year into v_m1, v_y1
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 1;
  select i.month, i.year into v_m2, v_y2
  from public.transactions t join public.invoices i on i.id = t.invoice_id
  where t.recurrence_id = v_rec and t.installment_number = 2;

  perform pg_temp.check('regressão: period=custom continua 100% por data (sem walk)',
    (v_m1, v_y1) = (v_exp1_m, v_exp1_y) and (v_m2, v_y2) = (v_exp2_m, v_exp2_y),
    format('p1=%s/%s(esp %s/%s) p2=%s/%s(esp %s/%s)', v_m1, v_y1, v_exp1_m, v_exp1_y, v_m2, v_y2, v_exp2_m, v_exp2_y));
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from rw_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from rw_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação fatura-a-fatura: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
