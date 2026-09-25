-- =============================================================================
-- Simulação de eventos do calendário (calendars, calendar_events + RPCs)
-- =============================================================================
-- Confere agendas padrão, evento com custo em conta e em cartão (fatura),
-- edição que recria a despesa pendente, custo travado depois de pago,
-- exclusão com e sem a despesa, e regras (repetição sem custo, agenda de
-- outro workspace).
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/calendar_events_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table ev_ctx (k text primary key, v uuid) on commit drop;
create temp table ev_result (id serial, caso text, ok boolean, detalhe text) on commit drop;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into ev_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from ev_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into ev_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

-- ─── Setup ───────────────────────────────────────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_card uuid;
begin
  select workspace_id, user_id into v_ws, v_user from public.workspace_members order by workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('acc', public.upsert_account(null, '__EV__ Conta', 'checking', 1000, 0, false, false, null, null, v_ws));
  insert into public.credit_cards (workspace_id, name, limit_amount, closing_day, due_day)
  values (v_ws, '__EV__ Cartão', 10000, 3, 10) returning id into v_card;
  perform pg_temp.set_ctx('card', v_card);
  perform pg_temp.set_ctx('cal', (select id from public.calendars where workspace_id = v_ws and name = 'Casa' limit 1));
end $$;

-- 1. Agendas padrão existem em todo workspace
select pg_temp.check('agendas padrão Casa e Família',
  not exists (select 1 from public.workspaces w where (select count(*) from public.calendars c where c.workspace_id = w.id and c.name in ('Casa', 'Família')) < 2));

-- 2. Evento sem custo
do $$
declare r jsonb;
begin
  r := public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Feira', 'starts_on', (current_date + 10)::text, 'start_time', '10:00', 'end_time', '11:00'));
  perform pg_temp.check('evento sem custo não cria despesa', (r ->> 'transaction_id') is null, r::text);
  perform pg_temp.set_ctx('ev_plain', (r ->> 'event_id')::uuid);
end $$;

-- 3. Evento com custo em conta: despesa pendente no dia
do $$
declare r jsonb; t record;
begin
  r := public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Dentista', 'starts_on', (current_date + 10)::text,
    'cost', jsonb_build_object('amount', 200, 'account_id', pg_temp.ctx('acc'))));
  select * into t from public.transactions where id = (r ->> 'transaction_id')::uuid;
  perform pg_temp.check('custo em conta: despesa pendente de 200 no dia',
    t.type = 'expense' and t.amount = 200 and not t.done and t.date::date = current_date + 10 and t.merchant_name = 'Dentista', row_to_json(t)::text);
  perform pg_temp.set_ctx('ev_cost', (r ->> 'event_id')::uuid);
  perform pg_temp.set_ctx('tx_cost', (r ->> 'transaction_id')::uuid);
end $$;

-- 4. Editar evento com custo: recria a despesa com valor/data novos
do $$
declare r jsonb; t record;
begin
  r := public.save_calendar_event(jsonb_build_object('id', pg_temp.ctx('ev_cost'), 'workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Dentista (retorno)', 'starts_on', (current_date + 12)::text,
    'cost', jsonb_build_object('amount', 150, 'account_id', pg_temp.ctx('acc'))));
  select * into t from public.transactions where id = (r ->> 'transaction_id')::uuid;
  perform pg_temp.check('edição recria despesa com 150 no novo dia',
    t.amount = 150 and t.date::date = current_date + 12 and t.merchant_name = 'Dentista (retorno)'
    and not exists (select 1 from public.transactions where id = pg_temp.ctx('tx_cost')), r::text);
  perform pg_temp.set_ctx('tx_cost', (r ->> 'transaction_id')::uuid);
end $$;

-- 5. Custo pago fica travado: edição não mexe no lançamento
do $$
declare r jsonb; t record;
begin
  update public.transactions set done = true where id = pg_temp.ctx('tx_cost');
  r := public.save_calendar_event(jsonb_build_object('id', pg_temp.ctx('ev_cost'), 'workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Dentista', 'starts_on', (current_date + 12)::text,
    'cost', jsonb_build_object('amount', 999, 'account_id', pg_temp.ctx('acc'))));
  select * into t from public.transactions where id = pg_temp.ctx('tx_cost');
  perform pg_temp.check('custo pago não muda e volta cost_locked',
    (r ->> 'cost_locked')::boolean and t.amount = 150 and (r ->> 'transaction_id')::uuid = t.id, r::text);
end $$;

-- 6. Excluir evento com custo pago: despesa fica
do $$
declare r jsonb;
begin
  r := public.delete_calendar_event(pg_temp.ctx('ev_cost'), true);
  perform pg_temp.check('excluir com custo pago mantém a despesa',
    (r ->> 'kept_cost')::boolean and exists (select 1 from public.transactions where id = pg_temp.ctx('tx_cost')), r::text);
end $$;

-- 7. Custo no cartão soma na fatura; excluir com custo tira da fatura
do $$
declare r jsonb; v_inv uuid; v_before numeric; v_after numeric;
begin
  r := public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Jantar', 'starts_on', (current_date + 5)::text,
    'cost', jsonb_build_object('amount', 180, 'credit_card_id', pg_temp.ctx('card'))));
  select invoice_id into v_inv from public.transactions where id = (r ->> 'transaction_id')::uuid;
  select total_amount into v_before from public.invoices where id = v_inv;
  perform pg_temp.check('custo no cartão entra na fatura', v_inv is not null and v_before = 180, coalesce(v_before::text, 'sem fatura'));
  perform public.delete_calendar_event((r ->> 'event_id')::uuid, true);
  select total_amount into v_after from public.invoices where id = v_inv;
  perform pg_temp.check('excluir com custo tira da fatura', v_after = 0
    and not exists (select 1 from public.transactions where id = (r ->> 'transaction_id')::uuid), coalesce(v_after::text, '?'));
end $$;

-- 8. Tirar o custo na edição apaga a despesa pendente
do $$
declare r jsonb; v_tx uuid;
begin
  r := public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Oficina', 'starts_on', (current_date + 3)::text,
    'cost', jsonb_build_object('amount', 620, 'account_id', pg_temp.ctx('acc'))));
  v_tx := (r ->> 'transaction_id')::uuid;
  r := public.save_calendar_event(jsonb_build_object('id', r ->> 'event_id', 'workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Oficina', 'starts_on', (current_date + 3)::text));
  perform pg_temp.check('sem custo na edição apaga despesa pendente',
    (r ->> 'transaction_id') is null and not exists (select 1 from public.transactions where id = v_tx), r::text);
end $$;

-- 9. Repetição com custo é recusada
do $$
begin
  begin
    perform public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
      'title', 'Aula', 'starts_on', current_date::text, 'repeat', 'weekly',
      'cost', jsonb_build_object('amount', 50, 'account_id', pg_temp.ctx('acc'))));
    perform pg_temp.check('repetição com custo recusada', false, 'passou');
  exception when others then
    perform pg_temp.check('repetição com custo recusada', sqlerrm like '%repete%', sqlerrm);
  end;
end $$;

-- 10. Agenda de outro workspace é recusada
do $$
declare v_other uuid;
begin
  select id into v_other from public.calendars where workspace_id <> pg_temp.ctx('ws') limit 1;
  if v_other is null then
    perform pg_temp.check('agenda de outro workspace recusada', true, 'sem outro workspace local, pulado');
    return;
  end if;
  begin
    perform public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', v_other,
      'title', 'Invasão', 'starts_on', current_date::text));
    perform pg_temp.check('agenda de outro workspace recusada', false, 'passou');
  exception when others then
    perform pg_temp.check('agenda de outro workspace recusada', true, sqlerrm);
  end;
end $$;

-- 11. Hora de fim antes do início é recusada
do $$
begin
  begin
    perform public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
      'title', 'Errado', 'starts_on', current_date::text, 'start_time', '15:00', 'end_time', '14:00'));
    perform pg_temp.check('fim antes do início recusado', false, 'passou');
  exception when check_violation then
    perform pg_temp.check('fim antes do início recusado', true);
  end;
end $$;

-- 15-20. Série do Domus: editar/excluir só uma, desta em diante, todas
do $$
declare r jsonb; v_series uuid; v_child uuid; v_new uuid; e record; v_start date := current_date + 7;
begin
  r := public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Inglês', 'starts_on', v_start::text, 'start_time', '18:00', 'repeat', 'weekly'));
  v_series := (r ->> 'event_id')::uuid;

  -- Só esta: vira evento próprio e o dia sai da série.
  r := public.save_calendar_event(jsonb_build_object('id', v_series, 'workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Inglês (reposição)', 'starts_on', (v_start + 8)::text, 'start_time', '19:00', 'repeat', 'none',
    'scope', 'one', 'occurrence_day', (v_start + 7)::text));
  v_child := (r ->> 'event_id')::uuid;
  select * into e from public.calendar_events where id = v_child;
  perform pg_temp.check('só esta: vira evento próprio ligado à série',
    e.repeat = 'none' and e.parent_event_id = v_series and e.parent_occurrence_day = v_start + 7 and e.starts_on = v_start + 8 and e.title = 'Inglês (reposição)');
  select * into e from public.calendar_events where id = v_series;
  perform pg_temp.check('só esta: dia sai da série e o resto fica', e.excluded_days = array[v_start + 7] and e.title = 'Inglês' and e.repeat = 'weekly');

  -- Excluir só uma.
  perform public.delete_calendar_event(v_series, false, 'one', v_start + 14);
  select * into e from public.calendar_events where id = v_series;
  perform pg_temp.check('excluir só uma: dia entra nos excluídos', e.excluded_days = array[v_start + 7, v_start + 14]);

  -- Desta em diante: série antiga termina na véspera, nova começa no dia.
  r := public.save_calendar_event(jsonb_build_object('id', v_series, 'workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Inglês avançado', 'starts_on', (v_start + 21)::text, 'start_time', '20:00', 'repeat', 'weekly',
    'scope', 'forward', 'occurrence_day', (v_start + 21)::text));
  v_new := (r ->> 'event_id')::uuid;
  select * into e from public.calendar_events where id = v_series;
  perform pg_temp.check('desta em diante: antiga termina na véspera', e.repeat_until = v_start + 20 and e.title = 'Inglês');
  select * into e from public.calendar_events where id = v_new;
  perform pg_temp.check('desta em diante: nova série a partir do dia', e.starts_on = v_start + 21 and e.title = 'Inglês avançado' and e.repeat = 'weekly');

  -- Excluir todas: a filha editada à parte sai junto.
  perform public.delete_calendar_event(v_series, false, 'all', null);
  perform pg_temp.check('excluir todas leva a ocorrência editada junto',
    not exists (select 1 from public.calendar_events where id in (v_series, v_child)));
end $$;

-- 12-14. Agenda do Google: membro lê, mas não edita evento nem apaga a agenda
do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_user uuid; v_acc uuid; v_cal uuid; v_ev uuid; v_n integer; v_title text;
begin
  select user_id into v_user from public.workspace_members where workspace_id = v_ws limit 1;

  -- Como a edge function (service_role) grava.
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  set local role service_role;
  insert into public.google_calendar_accounts (workspace_id, google_sub, google_email, secret_id)
  values (v_ws, 'sub-teste', 'teste@gmail.com', gen_random_uuid()) returning id into v_acc;
  insert into public.calendars (workspace_id, name, color, source, external_id, google_account_id)
  values (v_ws, 'Google Pessoal', '#3b82f6', 'google', 'primary', v_acc) returning id into v_cal;
  insert into public.calendar_events (workspace_id, calendar_id, title, starts_on, external_id)
  values (v_ws, v_cal, 'Reunião', current_date, 'ext-1') returning id into v_ev;
  reset role;

  -- Como o membro (RLS vale).
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.calendar_events where id = v_ev;
  update public.calendar_events set title = 'Hackeado' where id = v_ev;
  delete from public.calendars where id = v_cal;
  update public.calendars set color = '#ef4444' where id = v_cal;
  reset role;

  select title into v_title from public.calendar_events where id = v_ev;
  perform pg_temp.check('membro vê evento do Google', v_n = 1);
  perform pg_temp.check('evento do Google não muda pelo membro', v_title = 'Reunião', v_title);
  perform pg_temp.check('agenda do Google não é apagada pelo membro, mas troca de cor',
    exists (select 1 from public.calendars where id = v_cal and color = '#ef4444'));
end $$;

select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from ev_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from ev_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação de eventos: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
