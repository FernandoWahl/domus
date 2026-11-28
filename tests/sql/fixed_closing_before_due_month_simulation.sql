-- =============================================================================
-- Simulação: fechamento fixo no mês anterior ao vencimento (20261128200000)
-- =============================================================================
-- Cartão Mercado Pago real: fecha 29, vence 4 do mês seguinte. Confere o
-- período calculado por compute_invoice_period_for_card (antes ia sempre um
-- mês atrasado), o dia do fechamento indo pra próxima, fevereiro sem dia 29,
-- get_or_create_invoice_for_card com o vencimento certo, a data do helper
-- compute_fixed_invoice_closing_date e que fecha 1/vence 10 (C6) e o modo
-- dinâmico continuam iguais.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/fixed_closing_before_due_month_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table fc_ctx (k text primary key, v uuid) on commit drop;
create temp table fc_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into fc_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from fc_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into fc_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

-- "M/AAAA" da fatura de uma data.
create function pg_temp.period(p_card uuid, p_date date) returns text language sql as $$
  select p.out_month || '/' || p.out_year from public.compute_invoice_period_for_card(p_card, p_date) p
$$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_mp uuid; v_c6 uuid; v_dyn uuid;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__FC__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'owner') on conflict do nothing;

  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day, is_closing_date_dynamic, adjust_due_date_to_business_day)
  values (v_ws, '__FC__ MP fecha 29 vence 4', 5000, 29, 4, false, true) returning id into v_mp;
  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day, is_closing_date_dynamic)
  values (v_ws, '__FC__ C6 fecha 1 vence 10', 5000, 1, 10, false) returning id into v_c6;
  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day, is_closing_date_dynamic, closing_days_buffer)
  values (v_ws, '__FC__ dinâmico 6d vence 4', 5000, 1, 4, true, 6) returning id into v_dyn;

  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('mp', v_mp);
  perform pg_temp.set_ctx('c6', v_c6);
  perform pg_temp.set_ctx('dyn', v_dyn);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
end $$;

-- ─── Caso 1: fecha 29 / vence 4 ──────────────────────────────────────────────
do $$
declare
  v_card uuid := pg_temp.ctx('mp');
  r record;
begin
  for r in select * from (values
    ('2026-11-15'::date, '12/2026', 'compra no meio do ciclo → fatura que vence 04/12'),
    ('2026-11-28'::date, '12/2026', 'véspera do fechamento → mesma fatura'),
    ('2026-11-29'::date, '1/2027',  'dia do fechamento → próxima fatura'),
    ('2026-12-01'::date, '1/2027',  'início de dezembro → vence 04/01'),
    ('2026-12-29'::date, '2/2027',  'fechamento de dezembro → virada de ano'),
    ('2027-02-27'::date, '3/2027',  'fevereiro antes do último dia'),
    ('2027-02-28'::date, '4/2027',  'fevereiro sem dia 29 fecha no dia 28'),
    ('2028-02-28'::date, '3/2028',  'bissexto: 28/02 ainda antes do fechamento'),
    ('2028-02-29'::date, '4/2028',  'bissexto: fecha 29/02')
  ) as t(d, esperado, caso)
  loop
    perform pg_temp.check('MP ' || r.caso, pg_temp.period(v_card, r.d) = r.esperado,
      format('%s → %s (esperado %s)', r.d, pg_temp.period(v_card, r.d), r.esperado));
  end loop;
end $$;

-- ─── Caso 2: get_or_create cria a fatura certa, com o vencimento certo ───────
do $$
declare v_inv uuid; v_inv_row record;
begin
  v_inv := public.get_or_create_invoice_for_card(pg_temp.ctx('mp'), '2026-11-15');
  select month, year, due_date into v_inv_row from public.invoices where id = v_inv;
  perform pg_temp.check('MP get_or_create: compra 15/11 → fatura 12/2026 vence 04/12',
    (v_inv_row.month, v_inv_row.year, v_inv_row.due_date) = (12, 2026, '2026-12-04'::date),
    format('%s/%s vence %s', v_inv_row.month, v_inv_row.year, v_inv_row.due_date));
end $$;

-- ─── Caso 3: helper de data de fechamento ────────────────────────────────────
do $$
begin
  perform pg_temp.check('helper: fatura 12/2026 (fecha 29, vence 4) fecha 29/11',
    public.compute_fixed_invoice_closing_date(29, 4, 12, 2026) = '2026-11-29');
  perform pg_temp.check('helper: fatura 1/2027 fecha 29/12/2026',
    public.compute_fixed_invoice_closing_date(29, 4, 1, 2027) = '2026-12-29');
  perform pg_temp.check('helper: fatura 3/2027 fecha 28/02 (sem dia 29)',
    public.compute_fixed_invoice_closing_date(29, 4, 3, 2027) = '2027-02-28');
  perform pg_temp.check('helper: fecha 1/vence 10 continua no mês da fatura',
    public.compute_fixed_invoice_closing_date(1, 10, 12, 2026) = '2026-12-01');
end $$;

-- ─── Caso 4: regressão — fecha 1 / vence 10 e dinâmico ───────────────────────
do $$
declare v_c6 uuid := pg_temp.ctx('c6'); v_dyn uuid := pg_temp.ctx('dyn');
begin
  perform pg_temp.check('C6: 01/11 → 12/2026', pg_temp.period(v_c6, '2026-11-01') = '12/2026', pg_temp.period(v_c6, '2026-11-01'));
  perform pg_temp.check('C6: 30/11 → 12/2026', pg_temp.period(v_c6, '2026-11-30') = '12/2026', pg_temp.period(v_c6, '2026-11-30'));
  perform pg_temp.check('dinâmico 6d: 28/11 → 12/2026', pg_temp.period(v_dyn, '2026-11-28') = '12/2026', pg_temp.period(v_dyn, '2026-11-28'));
  perform pg_temp.check('dinâmico 6d: 29/11 → 1/2027', pg_temp.period(v_dyn, '2026-11-29') = '1/2027', pg_temp.period(v_dyn, '2026-11-29'));
end $$;

-- ─── Caso 5: notificação usa o helper ────────────────────────────────────────
do $$
declare def text := pg_get_functiondef('public.generate_notifications()'::regprocedure);
begin
  perform pg_temp.check('generate_notifications usa compute_fixed_invoice_closing_date',
    position('compute_fixed_invoice_closing_date(inv.closing_day, inv.card_due_day' in def) > 0
    and position('c.due_day as card_due_day' in def) > 0);
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from fc_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from fc_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação fechamento fixo: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
