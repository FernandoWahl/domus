-- =============================================================================
-- Simulação: mover lançamento de conta para o cartão já parcelado
-- =============================================================================
-- convert_transaction_to_card_recurrence: cria as parcelas no cartão (cada uma
-- na sua fatura), leva comprovante e vínculos (notificação do "A conferir")
-- para a 1ª parcela, apaga o original e bloqueia série, saldo inicial,
-- pagamento de fatura, transferência e lançamento que já está no cartão.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/convert_to_card_recurrence_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table cv_ctx (k text primary key, v uuid) on commit drop;
create temp table cv_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into cv_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from cv_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into cv_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

-- Executa um comando que DEVE falhar; devolve a mensagem de erro (null = não falhou).
create function pg_temp.fails(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;

-- Payload de create_recurrence parcelando p_amount em p_n vezes no cartão.
create function pg_temp.payload(p_amount numeric, p_n int) returns jsonb language sql as $$
  select jsonb_build_object(
    'workspace_id', pg_temp.ctx('ws'), 'kind', 'installment', 'type', 'expense',
    'credit_card_id', pg_temp.ctx('card'), 'merchant_name', '__CV__ compra', 'amount', p_amount,
    'value_mode', 'total', 'tag_ids', jsonb_build_array(pg_temp.ctx('tag')), 'period', 'monthly',
    'start_number', 1, 'total_count', p_n, 'first_date', '2026-11-05', 'done', true) $$;

create function pg_temp.account_tx(p_amount numeric, p_type text default 'expense') returns uuid language sql as $$
  insert into public.transactions (workspace_id, account_id, merchant_name, amount, type, date, done, receipt_url)
  values (pg_temp.ctx('ws'), pg_temp.ctx('acc'), '__CV__ compra', p_amount, p_type, '2026-11-05', true, 'ws/tx/recibo.jpg')
  returning id $$;

-- ─── Setup ──────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_id uuid;
begin
  select workspace_id, user_id into v_ws, v_user from public.workspace_members order by workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform pg_temp.set_ctx('ws', v_ws);

  insert into public.accounts (workspace_id, name, type) values (v_ws, '__CV__ Conta', 'checking') returning id into v_id;
  perform pg_temp.set_ctx('acc', v_id);
  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day)
  values (v_ws, '__CV__ Cartão', 5000, 3, 10) returning id into v_id;
  perform pg_temp.set_ctx('card', v_id);
  insert into public.tags (workspace_id, name) values (v_ws, '__cv__') returning id into v_id;
  perform pg_temp.set_ctx('tag', v_id);
  insert into public.calendars (workspace_id, name) values (v_ws, '__CV__ agenda') returning id into v_id;
  perform pg_temp.set_ctx('cal', v_id);
end $$;

-- ─── Caminho feliz: 300 em 3x ───────────────────────────────────────────────
do $$
declare v_tx uuid; v_res jsonb; v_first uuid; v_rec uuid;
begin
  v_tx := pg_temp.account_tx(300);
  insert into public.calendar_events (workspace_id, calendar_id, title, starts_on, transaction_id)
  values (pg_temp.ctx('ws'), pg_temp.ctx('cal'), '__CV__ evento', '2026-11-05', v_tx);

  v_res := public.convert_transaction_to_card_recurrence(v_tx, pg_temp.payload(300, 3));
  v_first := (v_res->'transaction_ids'->>0)::uuid;
  v_rec := (v_res->>'recurrence_id')::uuid;

  perform pg_temp.check('3 parcelas criadas', (select count(*) from transactions where recurrence_id = v_rec) = 3);
  perform pg_temp.check('parcelas somam 300', (select sum(amount) from transactions where recurrence_id = v_rec) = 300);
  perform pg_temp.check('cada parcela numa fatura diferente',
    (select count(distinct invoice_id) from transactions where recurrence_id = v_rec) = 3);
  perform pg_temp.check('faturas do cartão somam 300',
    (select sum(total_amount) from invoices where credit_card_id = pg_temp.ctx('card')) = 300);
  perform pg_temp.check('parcelas no cartão, sem conta',
    not exists (select 1 from transactions where recurrence_id = v_rec and (account_id is not null or credit_card_id is null)));
  perform pg_temp.check('original apagado', not exists (select 1 from transactions where id = v_tx));
  perform pg_temp.check('conta sem o lançamento',
    not exists (select 1 from transactions where account_id = pg_temp.ctx('acc')));
  perform pg_temp.check('comprovante foi pra parcela 1',
    (select receipt_url from transactions where id = v_first) = 'ws/tx/recibo.jpg');
  perform pg_temp.check('tag na parcela 1',
    exists (select 1 from transaction_tags where transaction_id = v_first and tag_id = pg_temp.ctx('tag')));
  perform pg_temp.check('evento da agenda aponta pra parcela 1',
    (select transaction_id from calendar_events where title = '__CV__ evento') = v_first);
  perform pg_temp.check('devolve o id removido', (v_res->>'removed_transaction_id')::uuid = v_tx);
end $$;

-- ─── Bloqueios ──────────────────────────────────────────────────────────────
do $$
declare v_tx uuid; v_err text;
begin
  -- parcela já no cartão
  v_err := pg_temp.fails(format('select public.convert_transaction_to_card_recurrence(%L, %L)',
    (select id from transactions where credit_card_id = pg_temp.ctx('card') limit 1), pg_temp.payload(100, 2)));
  perform pg_temp.check('bloqueia lançamento que já está no cartão', v_err is not null, v_err);

  -- transferência
  v_tx := pg_temp.account_tx(-50, 'transfer');
  v_err := pg_temp.fails(format('select public.convert_transaction_to_card_recurrence(%L, %L)', v_tx, pg_temp.payload(50, 2)));
  perform pg_temp.check('bloqueia transferência', v_err is not null, v_err);

  -- pagamento de fatura
  v_tx := pg_temp.account_tx(80);
  update transactions set category_id = (select id from categories where name = 'Pagamento Cartão' limit 1) where id = v_tx;
  v_err := pg_temp.fails(format('select public.convert_transaction_to_card_recurrence(%L, %L)', v_tx, pg_temp.payload(80, 2)));
  perform pg_temp.check('bloqueia pagamento de fatura', v_err is not null, v_err);

  -- saldo inicial
  v_tx := pg_temp.account_tx(10, 'income');
  update accounts set initial_balance_transaction_id = v_tx where id = pg_temp.ctx('acc');
  v_err := pg_temp.fails(format('select public.convert_transaction_to_card_recurrence(%L, %L)', v_tx, pg_temp.payload(10, 2)));
  perform pg_temp.check('bloqueia saldo inicial', v_err is not null, v_err);

  -- sem cartão no payload: nada muda
  v_tx := pg_temp.account_tx(90);
  v_err := pg_temp.fails(format('select public.convert_transaction_to_card_recurrence(%L, %L)', v_tx,
    pg_temp.payload(90, 2) - 'credit_card_id'));
  perform pg_temp.check('exige cartão de destino', v_err is not null, v_err);
  perform pg_temp.check('falha não apaga o original', exists (select 1 from transactions where id = v_tx));
end $$;

select id, case when ok then 'ok' else 'FALHOU' end as resultado, caso, detalhe from cv_result order by id;
select count(*) filter (where ok) as ok, count(*) filter (where not ok) as falhas from cv_result;

rollback;
