-- =============================================================================
-- Simulação das notificações da 20260930060000_notification_review_alerts
-- =============================================================================
-- calendar_sync_error (1x por episódio de erro), receivable_overdue (parcela
-- vencida não coberta, sem repetir), bank_feed_review (novos/alterados nas
-- últimas 24h, 1x/dia) e account_low_balance só com valor mínimo > 0.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/notification_review_alerts_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table nr_ctx (k text primary key, v uuid) on commit drop;
create temp table nr_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into nr_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from nr_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into nr_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.count_notif(p_type text) returns integer language sql as
$$ select count(*)::int from public.notifications where workspace_id = pg_temp.ctx('ws') and type = p_type $$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_acc uuid;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__NR__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'owner') on conflict do nothing;
  insert into public.accounts (workspace_id, name, type) values (v_ws, '__NR__ Conta', 'checking') returning id into v_acc;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('user', v_user);
  perform pg_temp.set_ctx('acc', v_acc);
end $$;

-- ─── calendar_sync_error ─────────────────────────────────────────────────────
do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_gacc uuid;
begin
  insert into public.google_calendar_accounts (workspace_id, google_sub, google_email, secret_id)
    values (v_ws, 'sub-nr', 'nr@example.com', gen_random_uuid()) returning id into v_gacc;

  update public.google_calendar_accounts set last_synced_at = now() where id = v_gacc;
  perform pg_temp.check('google: conta ativa não avisa', pg_temp.count_notif('calendar_sync_error') = 0);

  update public.google_calendar_accounts set status = 'error', last_error = 'revogado' where id = v_gacc;
  perform pg_temp.check('google: active → error avisa', pg_temp.count_notif('calendar_sync_error') = 1);

  update public.google_calendar_accounts set status = 'error', last_error = 'de novo' where id = v_gacc;
  perform pg_temp.check('google: continuar em error não repete', pg_temp.count_notif('calendar_sync_error') = 1);

  update public.google_calendar_accounts set status = 'active', last_error = null where id = v_gacc;
  perform pg_sleep(1.1); -- milestone usa o segundo; novo episódio precisa de outro instante
  update public.google_calendar_accounts set status = 'error' where id = v_gacc;
  perform pg_temp.check('google: novo episódio de erro avisa de novo', pg_temp.count_notif('calendar_sync_error') = 2);

  insert into public.notification_settings (user_id, workspace_id, type, enabled)
    values (pg_temp.ctx('user'), v_ws, 'calendar_sync_error', false);
  update public.google_calendar_accounts set status = 'active' where id = v_gacc;
  perform pg_sleep(1.1);
  update public.google_calendar_accounts set status = 'error' where id = v_gacc;
  perform pg_temp.check('google: tipo desligado não avisa', pg_temp.count_notif('calendar_sync_error') = 2);
end $$;

-- ─── receivable_overdue ──────────────────────────────────────────────────────
do $$
declare
  v_ws uuid := pg_temp.ctx('ws'); v_acc uuid := pg_temp.ctx('acc');
  v_rec uuid; v_rv uuid; v_body text; v_today date := public.local_today();
  k integer;
begin
  insert into public.recurrences (workspace_id, kind, type, amount, anchor_date)
    values (v_ws, 'installment', 'expense', 100, v_today - 70) returning id into v_rec;
  -- 4 parcelas de 100: vencem hoje-60, hoje-30, hoje+5, hoje+35.
  for k in 1..4 loop
    insert into public.transactions (workspace_id, account_id, amount, type, date, due_date, merchant_name, done,
                                     recurrence_id, installment_number, installment_total)
      values (v_ws, v_acc, 100, 'expense', (v_today + (k - 3) * 30 + 5)::timestamptz, v_today + (k - 3) * 30 + 5,
              '__NR__ Celular', true, v_rec, k, 4);
  end loop;
  insert into public.receivables (workspace_id, person, description, recurrence_id, total_amount)
    values (v_ws, 'Gabriela', 'Celular', v_rec, 400) returning id into v_rv;

  -- Sem nenhum recebimento: parcelas 1 e 2 vencidas → 1 aviso (da parcela 2).
  perform public.generate_review_alerts();
  select body into v_body from public.notifications where workspace_id = v_ws and type = 'receivable_overdue';
  perform pg_temp.check('a receber: 2 vencidas geram 1 aviso', pg_temp.count_notif('receivable_overdue') = 1);
  perform pg_temp.check('a receber: aviso fala do total em aberto', v_body like 'R$ 200,00 em aberto%', v_body);
  perform pg_temp.check('a receber: título com as 2 parcelas',
    exists (select 1 from public.notifications where workspace_id = v_ws and type = 'receivable_overdue'
            and title = 'Gabriela — 2 parcelas vencidas' and milestone_key = 'overdue_inst_2'));

  perform public.generate_review_alerts();
  perform pg_temp.check('a receber: rodar de novo não repete', pg_temp.count_notif('receivable_overdue') = 1);

  -- Recebeu 200: nada vencido em aberto, nada novo.
  insert into public.receivable_payments (workspace_id, receivable_id, amount, received_at) values (v_ws, v_rv, 200, v_today);
  delete from public.notifications where workspace_id = v_ws and type = 'receivable_overdue';
  perform public.generate_review_alerts();
  perform pg_temp.check('a receber: parcelas cobertas não avisam', pg_temp.count_notif('receivable_overdue') = 0);

  -- Fechado não avisa, mesmo com parcela vencida.
  delete from public.receivable_payments where receivable_id = v_rv;
  update public.receivables set closed_at = now() where id = v_rv;
  perform public.generate_review_alerts();
  perform pg_temp.check('a receber: fechado não avisa', pg_temp.count_notif('receivable_overdue') = 0);
end $$;

-- ─── bank_feed_review ────────────────────────────────────────────────────────
do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_item uuid; v_pa uuid; v_n integer;
begin
  insert into public.pluggy_items (workspace_id, user_id, pluggy_item_id, connector_name, status)
    values (v_ws, pg_temp.ctx('user'), '__nr_item_' || gen_random_uuid(), '__NR__ Banco', 'UPDATED') returning id into v_item;
  insert into public.pluggy_accounts (workspace_id, pluggy_item_id, pluggy_account_id, kind, name, enabled)
    values (v_ws, v_item, '__nr_acc_' || gen_random_uuid(), 'bank', 'Conta corrente', true) returning id into v_pa;

  -- Só pendente antigo (recebido há 3 dias): não avisa.
  insert into public.bank_feed_entries (workspace_id, pluggy_account_row_id, pluggy_transaction_id, date, amount, direction, description, received_at)
    values (v_ws, v_pa, '__nr_old_' || gen_random_uuid(), now() - interval '3 days', 10, 'out', 'Antigo', now() - interval '3 days');
  perform public.generate_review_alerts();
  perform pg_temp.check('extrato: só pendente antigo não avisa', pg_temp.count_notif('bank_feed_review') = 0);

  -- 2 novos nas últimas 24h: avisa com o total pendente (3).
  insert into public.bank_feed_entries (workspace_id, pluggy_account_row_id, pluggy_transaction_id, date, amount, direction, description)
    values (v_ws, v_pa, '__nr_a_' || gen_random_uuid(), now(), 20, 'out', 'Novo A'),
           (v_ws, v_pa, '__nr_b_' || gen_random_uuid(), now(), 30, 'in', 'Novo B');
  perform public.generate_review_alerts();
  perform pg_temp.check('extrato: novos avisam',
    exists (select 1 from public.notifications where workspace_id = v_ws and type = 'bank_feed_review'
            and title = '3 lançamentos do banco para revisar' and body = '2 novos desde ontem'));

  perform public.generate_review_alerts();
  select pg_temp.count_notif('bank_feed_review') into v_n;
  perform pg_temp.check('extrato: 1 aviso por dia', v_n = 1, v_n::text);
end $$;

-- ─── account_low_balance ─────────────────────────────────────────────────────
do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_acc uuid := pg_temp.ctx('acc');
begin
  -- Conta negativa (saldo −50).
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
    values (v_ws, v_acc, 50, 'expense', now() - interval '1 day', '__NR__ Gasto', true);

  perform public.generate_notifications();
  perform pg_temp.check('saldo baixo: padrão (0) não avisa conta negativa', pg_temp.count_notif('account_low_balance') = 0);

  insert into public.notification_settings (user_id, workspace_id, type, enabled, config)
    values (pg_temp.ctx('user'), v_ws, 'account_low_balance', true, '{"threshold_amount": 100}');
  perform public.generate_notifications();
  perform pg_temp.check('saldo baixo: com mínimo 100 avisa', pg_temp.count_notif('account_low_balance') = 1);
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from nr_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from nr_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação notificações de revisão: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
