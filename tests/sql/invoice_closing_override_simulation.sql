-- =============================================================================
-- Simulação: fechamento por fatura + pagar fatura (20261128210000)
-- =============================================================================
-- Cartão fixo "fecha 29, vence 4" (Cartão Mercado Pago real). Fatura 06/2030
-- (padrão: compras até 28/05/2030). Confere: prévia (dry_run) sem gravar,
-- antecipar e adiar movendo só lançamentos avulsos que estavam onde a data
-- mandava (fatura escolhida à mão e pagamento ligado ficam), totais das
-- faturas, voltar ao padrão, limites entre faturas vizinhas, "fechar agora"
-- fechando e voltar ao padrão reabrindo, fatura paga bloqueada e pay_invoice
-- (pernas ligadas, saldo rolado, status paga, source).
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/invoice_closing_override_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table co_ctx (k text primary key, v uuid) on commit drop;
create temp table co_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into co_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from co_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into co_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

create function pg_temp.fails(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;

-- "M/AAAA" da fatura de uma data.
create function pg_temp.period(p_date date) returns text language sql as $$
  select p.out_month || '/' || p.out_year from public.compute_invoice_period_for_card(pg_temp.ctx('card'), p_date) p
$$;
-- "M/AAAA" da fatura em que um lançamento está.
create function pg_temp.inv_of(p_tx uuid) returns text language sql as $$
  select i.month || '/' || i.year from public.transactions t join public.invoices i on i.id = t.invoice_id where t.id = p_tx
$$;
create function pg_temp.inv(p_month int, p_year int) returns uuid language sql as $$
  select id from public.invoices where credit_card_id = pg_temp.ctx('card') and month = p_month and year = p_year
$$;
create function pg_temp.total(p_month int, p_year int) returns numeric language sql as $$
  select total_amount from public.invoices where id = pg_temp.inv(p_month, p_year)
$$;
-- Despesa no cartão pela data (como a tela), somando no total da fatura.
create function pg_temp.expense(p_date date, p_amount numeric, p_name text, p_month int default null, p_year int default null)
returns uuid language plpgsql as $$
declare v_inv uuid; v_id uuid;
begin
  v_inv := case when p_month is null
    then public.get_or_create_invoice_for_card(pg_temp.ctx('card'), p_date)
    else public.get_or_create_invoice_for_card_period(pg_temp.ctx('card'), p_month, p_year) end;
  insert into public.transactions (workspace_id, credit_card_id, invoice_id, merchant_name, amount, type, date, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('card'), v_inv, p_name, p_amount, 'expense', p_date, true)
  returning id into v_id;
  update public.invoices set total_amount = total_amount + p_amount where id = v_inv;
  return v_id;
end $$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_card uuid; v_acc uuid;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__CO__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'owner') on conflict do nothing;
  insert into public.accounts (workspace_id, name, type) values (v_ws, '__CO__ Conta', 'checking') returning id into v_acc;
  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day, is_closing_date_dynamic, default_payment_account_id)
  values (v_ws, '__CO__ Cartão fecha 29 vence 4', 10000, 29, 4, false, v_acc) returning id into v_card;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('user', v_user);
  perform pg_temp.set_ctx('card', v_card);
  perform pg_temp.set_ctx('acc', v_acc);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);

  perform pg_temp.set_ctx('e1', pg_temp.expense('2030-05-20', 100, 'E1 dia 20'));
  perform pg_temp.set_ctx('e2', pg_temp.expense('2030-05-27', 200, 'E2 dia 27'));
  perform pg_temp.set_ctx('e3', pg_temp.expense('2030-05-29', 300, 'E3 dia 29'));
  perform pg_temp.set_ctx('e4', pg_temp.expense('2030-06-02', 400, 'E4 dia 02/06'));
  -- Escolhida à mão: data de 25/05 (padrão 6/2030) mas posta na 7/2030.
  perform pg_temp.set_ctx('e5', pg_temp.expense('2030-05-25', 50, 'E5 manual', 7, 2030));
end $$;

-- Pagamento ligado (transfers) dentro da 6/2030: nunca pode mudar de fatura.
do $$
declare v_acc_tx uuid; v_card_tx uuid;
begin
  insert into public.transactions (workspace_id, account_id, merchant_name, amount, type, date, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc'), 'Adiantamento de Fatura', 10, 'expense', '2030-05-27', true) returning id into v_acc_tx;
  insert into public.transactions (workspace_id, credit_card_id, invoice_id, merchant_name, amount, type, date, done)
  values (pg_temp.ctx('ws'), pg_temp.ctx('card'), pg_temp.inv(6, 2030), 'Adiantamento de Fatura', 10, 'income', '2030-05-27', true) returning id into v_card_tx;
  insert into public.transfers (workspace_id, origin_transaction_id, destination_transaction_id, description)
  values (pg_temp.ctx('ws'), v_acc_tx, v_card_tx, 'Adiantamento de Fatura');
  update public.invoices set total_amount = total_amount - 10 where id = pg_temp.inv(6, 2030);
  perform pg_temp.set_ctx('pay', v_card_tx);
end $$;

-- ─── Caso 1: padrão ──────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.check('padrão: último dia de compras da 6/2030 = 28/05',
    public.compute_invoice_default_last_day(pg_temp.ctx('card'), 6, 2030) = '2030-05-28');
  perform pg_temp.check('padrão: lançamentos nas faturas certas',
    (pg_temp.inv_of(pg_temp.ctx('e1')), pg_temp.inv_of(pg_temp.ctx('e2')), pg_temp.inv_of(pg_temp.ctx('e3')), pg_temp.inv_of(pg_temp.ctx('e4')))
      = ('6/2030', '6/2030', '7/2030', '7/2030'));
  perform pg_temp.check('padrão: totais 6/2030 = 290 e 7/2030 = 750',
    (pg_temp.total(6, 2030), pg_temp.total(7, 2030)) = (290, 750),
    format('6=%s 7=%s', pg_temp.total(6, 2030), pg_temp.total(7, 2030)));
end $$;

-- ─── Caso 2: prévia não grava ────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.set_invoice_closing(pg_temp.inv(6, 2030), '2030-05-25', true, true);
  perform pg_temp.check('prévia: antecipar pra 25/05 move só E2 (R$ 200)',
    (r->>'moved_count')::int = 1 and (r->>'moved_out_amount')::numeric = 200 and r->'moved'->0->>'merchant_name' = 'E2 dia 27',
    r::text);
  perform pg_temp.check('prévia: nada gravado',
    (select closing_date from public.invoices where id = pg_temp.inv(6, 2030)) is null
    and pg_temp.inv_of(pg_temp.ctx('e2')) = '6/2030' and pg_temp.total(6, 2030) = 290);
end $$;

-- ─── Caso 3: antecipar ───────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.set_invoice_closing(pg_temp.inv(6, 2030), '2030-05-25');
  perform pg_temp.check('antecipar: E2 vai pra 7/2030; E1, E5 manual e pagamento ficam',
    (pg_temp.inv_of(pg_temp.ctx('e1')), pg_temp.inv_of(pg_temp.ctx('e2')), pg_temp.inv_of(pg_temp.ctx('e5')), pg_temp.inv_of(pg_temp.ctx('pay')))
      = ('6/2030', '7/2030', '7/2030', '6/2030'));
  perform pg_temp.check('antecipar: totais 6/2030 = 90 e 7/2030 = 950',
    (pg_temp.total(6, 2030), pg_temp.total(7, 2030)) = (90, 950),
    format('6=%s 7=%s', pg_temp.total(6, 2030), pg_temp.total(7, 2030)));
  perform pg_temp.check('antecipar: 25/05 ainda é da 6/2030, 26/05 já é da 7/2030',
    (pg_temp.period('2030-05-25'), pg_temp.period('2030-05-26')) = ('6/2030', '7/2030'));
  perform pg_temp.check('antecipar: fatura futura continua aberta', r->>'status' = 'open', r->>'status');
end $$;

-- ─── Caso 4: adiar ───────────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.set_invoice_closing(pg_temp.inv(6, 2030), '2030-05-30');
  perform pg_temp.check('adiar pra 30/05: E2 e E3 voltam/vão pra 6/2030, E4 fica na 7/2030',
    (pg_temp.inv_of(pg_temp.ctx('e2')), pg_temp.inv_of(pg_temp.ctx('e3')), pg_temp.inv_of(pg_temp.ctx('e4')))
      = ('6/2030', '6/2030', '7/2030') and (r->>'moved_count')::int = 2, r::text);
  perform pg_temp.check('adiar: totais 6/2030 = 590 e 7/2030 = 450',
    (pg_temp.total(6, 2030), pg_temp.total(7, 2030)) = (590, 450),
    format('6=%s 7=%s', pg_temp.total(6, 2030), pg_temp.total(7, 2030)));
  perform pg_temp.check('adiar: 30/05 é da 6/2030, 31/05 é da 7/2030',
    (pg_temp.period('2030-05-30'), pg_temp.period('2030-05-31')) = ('6/2030', '7/2030'));
end $$;

-- ─── Caso 5: voltar ao padrão ────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.set_invoice_closing(pg_temp.inv(6, 2030), null);
  perform pg_temp.check('padrão de novo: E3 volta pra 7/2030, totais 290 / 750',
    pg_temp.inv_of(pg_temp.ctx('e3')) = '7/2030' and (pg_temp.total(6, 2030), pg_temp.total(7, 2030)) = (290, 750)
    and (select closing_date from public.invoices where id = pg_temp.inv(6, 2030)) is null,
    format('6=%s 7=%s', pg_temp.total(6, 2030), pg_temp.total(7, 2030)));
end $$;

-- ─── Caso 6: limites entre faturas vizinhas ──────────────────────────────────
do $$
declare v_err text;
begin
  v_err := pg_temp.fails(format('select public.set_invoice_closing(%L, %L)', pg_temp.inv(6, 2030), '2030-04-28'));
  perform pg_temp.check('limite: não pode fechar no fechamento da anterior (28/04)', v_err like 'O fechamento precisa ficar entre%', v_err);
  v_err := pg_temp.fails(format('select public.set_invoice_closing(%L, %L)', pg_temp.inv(6, 2030), '2030-06-28'));
  perform pg_temp.check('limite: não pode alcançar o fechamento da próxima (28/06)', v_err like 'O fechamento precisa ficar entre%', v_err);
  perform pg_temp.check('limite: 29/04 e 27/06 aceitos (prévia)',
    pg_temp.fails(format('select public.set_invoice_closing(%L, %L, true, true)', pg_temp.inv(6, 2030), '2030-04-29')) is null
    and pg_temp.fails(format('select public.set_invoice_closing(%L, %L, true, true)', pg_temp.inv(6, 2030), '2030-06-27')) is null);
end $$;

-- ─── Caso 7: fechar agora e reabrir ──────────────────────────────────────────
do $$
declare v_inv uuid; r jsonb; v_today date := public.local_today();
begin
  v_inv := public.get_or_create_invoice_for_card(pg_temp.ctx('card'), v_today);
  r := public.set_invoice_closing(v_inv, v_today);
  perform pg_temp.check('fechar agora: fatura atual fica fechada',
    (select status from public.invoices where id = v_inv) = 'closed', r::text);
  perform pg_temp.check('fechar agora: compra de hoje ainda entra nela, de amanhã vai pra próxima',
    public.get_or_create_invoice_for_card(pg_temp.ctx('card'), v_today) = v_inv
    and public.get_or_create_invoice_for_card(pg_temp.ctx('card'), v_today + 1) <> v_inv);
  perform public.set_invoice_closing(v_inv, null);
  perform pg_temp.check('voltar ao padrão: fatura atual reabre',
    (select status from public.invoices where id = v_inv) = 'open');
end $$;

-- ─── Caso 8: pay_invoice ─────────────────────────────────────────────────────
do $$
declare r jsonb; v_inv uuid := pg_temp.inv(6, 2030); v_err text;
begin
  -- 6/2030 deve 290: paga 200 e rola o resto (90) pra 7/2030.
  r := public.pay_invoice(jsonb_build_object('invoice_id', v_inv, 'amount', 200, 'date', '2030-06-04', 'roll_remainder', true, 'origin', 'mcp', 'fees', 1.5));
  perform pg_temp.check('pay_invoice: quitou com saldo rolado → paga',
    r->>'status' = 'paid' and (r->>'rolled')::numeric = 90 and pg_temp.total(6, 2030) = 0, r::text);
  perform pg_temp.check('pay_invoice: 7/2030 recebeu o saldo rolado (750 + 90)', pg_temp.total(7, 2030) = 840, pg_temp.total(7, 2030)::text);
  perform pg_temp.check('pay_invoice: pernas ligadas em transfers, conta padrão do cartão, source mcp, juros',
    exists (select 1 from public.transfers tr
      join public.transactions a on a.id = tr.origin_transaction_id
      join public.transactions c on c.id = tr.destination_transaction_id
      where a.id = (r->>'account_transaction_id')::uuid and c.id = (r->>'card_transaction_id')::uuid
        and a.account_id = pg_temp.ctx('acc') and a.type = 'expense' and a.amount = 200 and a.fees = 1.5 and a.source = 'mcp'
        and c.invoice_id = v_inv and c.type = 'income' and c.merchant_name = a.merchant_name and a.merchant_name = 'Adiantamento de Fatura'));
  v_err := pg_temp.fails(format('select public.pay_invoice(%L)', jsonb_build_object('invoice_id', v_inv)));
  perform pg_temp.check('pay_invoice: fatura paga recusa novo pagamento', v_err = 'Fatura já está paga', v_err);
  v_err := pg_temp.fails(format('select public.set_invoice_closing(%L, %L)', v_inv, '2030-05-25'));
  perform pg_temp.check('set_invoice_closing: fatura paga não muda', v_err = 'Fatura paga não muda de fechamento', v_err);
end $$;

-- ─── Caso 9: notificação ─────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.check('generate_notifications usa invoices.closing_date',
    position('v_closing_date := inv.closing_date' in pg_get_functiondef('public.generate_notifications()'::regprocedure)) > 0);
  -- Roda como o cron (sem usuário logado).
  perform set_config('request.jwt.claims', '', true);
  perform public.generate_notifications();
  perform pg_temp.check('generate_notifications roda sem erro', true);
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, left(detalhe, 120) as detalhe from co_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from co_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação fechamento por fatura: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
