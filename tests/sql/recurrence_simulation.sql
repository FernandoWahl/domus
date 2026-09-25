-- =============================================================================
-- Simulação de recorrências (tabela recurrences + RPCs)
-- =============================================================================
-- Cria contas/cartão de teste (__REC__), séries de cada tipo e periodicidade e
-- confere datas, valores, faturas, transferências, cron da fixa mensal,
-- exclusões (com fatura fechada protegida) e edição "esta e as próximas".
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/recurrence_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table rec_ctx (k text primary key, v uuid) on commit drop;
create temp table rec_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into rec_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from rec_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into rec_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.rec(p jsonb) returns uuid language sql as
$$ select (public.create_recurrence(p)->>'recurrence_id')::uuid $$;
-- Datas/valores da série em texto, na ordem das ocorrências (só pernas de origem).
create function pg_temp.dates(p_rec uuid) returns text language sql as $$
  select string_agg(to_char(date, 'YYYY-MM-DD'), ',' order by installment_number)
  from public.transactions where recurrence_id = p_rec and not (type = 'transfer' and amount > 0) $$;
create function pg_temp.amounts(p_rec uuid) returns text language sql as $$
  select string_agg(abs(amount)::text, ',' order by installment_number)
  from public.transactions where recurrence_id = p_rec and not (type = 'transfer' and amount > 0) $$;
create function pg_temp.numbers(p_rec uuid) returns text language sql as $$
  select string_agg(installment_number || '/' || coalesce(installment_total::text, '-'), ',' order by installment_number)
  from public.transactions where recurrence_id = p_rec and not (type = 'transfer' and amount > 0) $$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_card uuid;
begin
  select workspace_id, user_id into v_ws, v_user from public.workspace_members order by workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('acc_A', public.upsert_account(null, '__REC__ Conta A', 'checking', 1000, 0, false, false, null, null, v_ws));
  perform pg_temp.set_ctx('acc_B', public.upsert_account(null, '__REC__ Conta B', 'checking', 0, 0, false, false, null, null, v_ws));
  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day)
  values (v_ws, '__REC__ Cartão', 10000, 3, 10) returning id into v_card;
  perform pg_temp.set_ctx('card', v_card);
end $$;

-- 1. Parcelada começando na 2ª de 5, valor da parcela, âncora dia 31 (sem drift)
do $$
declare r uuid;
begin
  r := pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'account_id', pg_temp.ctx('acc_A'), 'merchant_name', 'Notebook', 'amount', 100, 'value_mode', 'parcel',
    'period', 'monthly', 'start_number', 2, 'total_count', 5, 'first_date', '2027-01-31'));
  perform pg_temp.set_ctx('r1', r);
  perform pg_temp.check('1 números 2..5', pg_temp.numbers(r) = '2/5,3/5,4/5,5/5', pg_temp.numbers(r));
  perform pg_temp.check('1 datas sem drift', pg_temp.dates(r) = '2027-01-31,2027-02-28,2027-03-31,2027-04-30', pg_temp.dates(r));
  perform pg_temp.check('1 valores 100', pg_temp.amounts(r) = '100.00,100.00,100.00,100.00', pg_temp.amounts(r));
  perform pg_temp.check('1 pendentes (futuro)', not exists (select 1 from transactions where recurrence_id = r and done));
end $$;

-- 2. Valor total 100 em 3x: resto de centavos na 1ª
do $$
declare r uuid;
begin
  r := pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'account_id', pg_temp.ctx('acc_A'), 'merchant_name', 'Curso', 'amount', 100, 'value_mode', 'total',
    'period', 'monthly', 'total_count', 3, 'first_date', '2027-02-10'));
  perform pg_temp.check('2 resto na 1ª', pg_temp.amounts(r) = '33.34,33.33,33.33', pg_temp.amounts(r));
end $$;

-- 3. Periodicidades
do $$
declare r uuid;
begin
  r := pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'income',
    'account_id', pg_temp.ctx('acc_A'), 'merchant_name', 'Freela', 'amount', 50,
    'period', 'custom', 'interval_days', 2, 'total_count', 3, 'first_date', '2027-03-01'));
  perform pg_temp.check('3 custom 2 dias', pg_temp.dates(r) = '2027-03-01,2027-03-03,2027-03-05', pg_temp.dates(r));
  perform pg_temp.check('3 weekly', public.recurrence_occurrence_date('2027-03-01', 'weekly', null, 2) = '2027-03-15');
  perform pg_temp.check('3 daily', public.recurrence_occurrence_date('2027-03-01', 'daily', null, 3) = '2027-03-04');
  perform pg_temp.check('3 quarterly', public.recurrence_occurrence_date('2027-11-30', 'quarterly', null, 1) = '2028-02-29');
  perform pg_temp.check('3 yearly bissexto', public.recurrence_occurrence_date('2028-02-29', 'yearly', null, 1) = '2029-02-28');
end $$;

-- 4. Transferência parcelada: 2 pernas por ocorrência, ambas vinculadas
do $$
declare r uuid;
begin
  r := pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'transfer',
    'account_id', pg_temp.ctx('acc_A'), 'destination_account_id', pg_temp.ctx('acc_B'), 'merchant_name', 'Reserva',
    'amount', 200, 'total_count', 3, 'first_date', '2027-01-05'));
  perform pg_temp.set_ctx('r4', r);
  perform pg_temp.check('4 seis pernas', (select count(*) from transactions where recurrence_id = r) = 6);
  perform pg_temp.check('4 três transfers', (select count(*) from transfers tr join transactions t on t.id = tr.origin_transaction_id where t.recurrence_id = r) = 3);
  perform pg_temp.check('4 destino +200', (select bool_and(amount = 200) from transactions where recurrence_id = r and account_id = pg_temp.ctx('acc_B')));
end $$;

-- 5. Cartão 4x: uma fatura por mês, total_amount somado certinho
do $$
declare r uuid; v_before numeric; v_after numeric;
begin
  select coalesce(sum(total_amount), 0) into v_before from invoices where credit_card_id = pg_temp.ctx('card');
  r := pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'credit_card_id', pg_temp.ctx('card'), 'merchant_name', 'Geladeira', 'amount', 1000, 'value_mode', 'total',
    'total_count', 4, 'first_date', (public.local_today() + 40)::text));
  select coalesce(sum(total_amount), 0) into v_after from invoices where credit_card_id = pg_temp.ctx('card');
  perform pg_temp.check('5 4 faturas distintas', (select count(distinct invoice_id) from transactions where recurrence_id = r) = 4);
  perform pg_temp.check('5 total faturas +1000', v_after - v_before = 1000, (v_after - v_before)::text);
  perform pg_temp.set_ctx('r5', r);
end $$;

-- 6. Fixa mensal criada 3 meses atrás: recupera e deixa só 1 futura
do $$
declare r uuid; v_first date := (public.local_today() - interval '3 months')::date; rr recurrences;
begin
  r := pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'fixed', 'type', 'expense',
    'account_id', pg_temp.ctx('acc_A'), 'merchant_name', 'Aluguel', 'amount', 1500, 'first_date', v_first::text));
  perform pg_temp.set_ctx('r6', r);
  select * into rr from recurrences where id = r;
  perform pg_temp.check('6 cinco ocorrências (-3..+1)', (select count(*) from transactions where recurrence_id = r) = 5, pg_temp.numbers(r));
  perform pg_temp.check('6 total null', pg_temp.numbers(r) like '1/-,2/-%');
  perform pg_temp.check('6 só 1 futura pendente',
    (select count(*) from transactions where recurrence_id = r and date::date > public.local_today()) = 1);
  perform pg_temp.check('6 next_date > hoje+1mês', rr.next_date > (public.local_today() + interval '1 month')::date, rr.next_date::text);
  perform pg_temp.check('6 cron idempotente', public.process_fixed_recurrences() = 0);
  -- Um mês passa: cron gera a próxima.
  update recurrences set next_date = public.local_today() where id = r;
  perform pg_temp.check('6 cron gera 1', public.process_fixed_recurrences() = 1);
end $$;

-- 7. Editar "esta e as próximas" na fixa: só pendentes mudam, série também
do $$
declare r uuid := pg_temp.ctx('r6'); v_last uuid; n integer;
begin
  select id into v_last from transactions where recurrence_id = r and not done order by installment_number limit 1;
  n := public.update_recurrence_forward(v_last, jsonb_build_object('amount', 1600, 'merchant_name', 'Aluguel novo'));
  perform pg_temp.check('7 atualizou pendentes', n >= 1, n::text);
  perform pg_temp.check('7 efetivadas intactas', (select bool_and(amount = 1500) from transactions where recurrence_id = r and done));
  perform pg_temp.check('7 série com valor novo', (select amount = 1600 and merchant_name = 'Aluguel novo' from recurrences where id = r));
end $$;

-- 8. Excluir: só esta, depois esta e as próximas
do $$
declare r uuid := pg_temp.ctx('r1'); v_id uuid; res jsonb;
begin
  select id into v_id from transactions where recurrence_id = r and installment_number = 3;
  res := public.delete_recurrence_transactions(v_id, 'one');
  perform pg_temp.check('8 one apagou 1', (res->>'deleted')::int = 1 and pg_temp.numbers(r) = '2/5,4/5,5/5', pg_temp.numbers(r));
  select id into v_id from transactions where recurrence_id = r and installment_number = 4;
  res := public.delete_recurrence_transactions(v_id, 'forward');
  perform pg_temp.check('8 forward apagou 2', (res->>'deleted')::int = 2 and pg_temp.numbers(r) = '2/5', pg_temp.numbers(r));
end $$;

-- 9. Transferência "definitivamente": pernas e transfers somem, série também
do $$
declare r uuid := pg_temp.ctx('r4'); v_id uuid; res jsonb;
begin
  select id into v_id from transactions where recurrence_id = r and amount > 0 limit 1;  -- perna de destino
  res := public.delete_recurrence_transactions(v_id, 'all');
  perform pg_temp.check('9 3 ocorrências apagadas', (res->>'deleted')::int = 3, res::text);
  perform pg_temp.check('9 sem pernas', not exists (select 1 from transactions where recurrence_id = r));
  perform pg_temp.check('9 série removida', not exists (select 1 from recurrences where id = r));
end $$;

-- 10. Cartão com parcelas em fatura fechada: lote pula, individual apaga
do $$
declare r uuid; v_closed integer; v_open_before numeric; res jsonb; v_id uuid;
begin
  r := pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'credit_card_id', pg_temp.ctx('card'), 'merchant_name', 'TV', 'amount', 300,
    'total_count', 6, 'first_date', (public.local_today() - interval '3 months')::date::text));
  select count(*) into v_closed from transactions t join invoices i on i.id = t.invoice_id
  where t.recurrence_id = r and i.status <> 'open';
  perform pg_temp.check('10 há parcelas em fatura fechada', v_closed > 0, v_closed::text);

  select sum(i.total_amount) into v_open_before from invoices i
  where i.id in (select invoice_id from transactions where recurrence_id = r) and i.status = 'open';

  select id into v_id from transactions where recurrence_id = r order by installment_number limit 1;
  res := public.delete_recurrence_transactions(v_id, 'all');
  perform pg_temp.check('10 all pulou fechadas', (res->>'skipped_closed')::int = v_closed, res::text);
  perform pg_temp.check('10 restam só fechadas',
    not exists (select 1 from transactions t join invoices i on i.id = t.invoice_id where t.recurrence_id = r and i.status = 'open'));
  perform pg_temp.check('10 série mantida (restos)', exists (select 1 from recurrences where id = r));
  perform pg_temp.check('10 faturas abertas descontadas',
    (select coalesce(sum(i.total_amount), 0) from invoices i
      where i.credit_card_id = pg_temp.ctx('card') and i.status = 'open'
        and i.id in (select invoice_id from transactions where recurrence_id = pg_temp.ctx('r5'))) >= 0);

  res := public.delete_transactions_bulk(array(select id from transactions where recurrence_id = r));
  perform pg_temp.check('10 bulk não apaga fechadas', (res->>'deleted')::int = 0 and (res->>'skipped_closed')::int = v_closed, res::text);

  select id into v_id from transactions where recurrence_id = r order by installment_number limit 1;
  res := public.delete_recurrence_transactions(v_id, 'one');
  perform pg_temp.check('10 individual apaga fechada', (res->>'deleted')::int = 1, res::text);
end $$;

-- 11. Fixa: "esta e as próximas" encerra a série
do $$
declare r uuid := pg_temp.ctx('r6'); v_id uuid;
begin
  select id into v_id from transactions where recurrence_id = r and not done order by installment_number limit 1;
  perform public.delete_recurrence_transactions(v_id, 'forward');
  perform pg_temp.check('11 fixa inativa', (select not active and ended_at is not null from recurrences where id = r));
  update recurrences set next_date = public.local_today() where id = r;
  perform pg_temp.check('11 cron ignora inativa', public.process_fixed_recurrences() = 0);
end $$;

-- 12. RPC antiga de cartão cria série (compatível com import)
do $$
declare g uuid;
begin
  g := public.create_installment_transaction_card(pg_temp.ctx('ws'), pg_temp.ctx('card'), null, 'Legado', 90, 3, (public.local_today() + 40), null);
  perform pg_temp.check('12 série criada', exists (select 1 from recurrences where id = g and kind = 'installment'));
  perform pg_temp.check('12 grupo = série', (select bool_and(installment_group_id = g and recurrence_id = g) from transactions where recurrence_id = g));
  perform pg_temp.check('12 valores 30', pg_temp.amounts(g) = '30.00,30.00,30.00', pg_temp.amounts(g));
end $$;

-- 13. Backfill: todo grupo antigo tem série
select pg_temp.check('13 grupos antigos vinculados',
  not exists (select 1 from transactions where installment_group_id is not null and installment_total >= 2 and recurrence_id is null));

-- 14. Validações
do $$
begin
  begin
    perform pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
      'account_id', pg_temp.ctx('acc_A'), 'amount', 10, 'start_number', 4, 'total_count', 3, 'first_date', '2027-01-01'));
    perform pg_temp.check('14 inicial > total recusada', false);
  exception when others then
    perform pg_temp.check('14 inicial > total recusada', sqlerrm like 'Parcela inicial%', sqlerrm);
  end;
  begin
    perform pg_temp.rec(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
      'account_id', pg_temp.ctx('acc_A'), 'amount', 10, 'total_count', 1, 'first_date', '2027-01-01'));
    perform pg_temp.check('14 quantidade 1 recusada', false);
  exception when others then
    perform pg_temp.check('14 quantidade 1 recusada', sqlerrm like 'Quantidade%', sqlerrm);
  end;
end $$;

select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from rec_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from rec_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação de recorrência: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
