-- =============================================================================
-- Simulação da agenda para o Cato e notificações (20260925070000_calendar_cato)
-- =============================================================================
-- Confere calendar_occurrences (semanal, mensal no dia 31, exceção, vários
-- dias, agenda do Google desligada), acesso (service_role entra, usuário de
-- fora não), lembrete na janela certa sem duplicar e o resumo do dia.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/calendar_cato_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table cc_ctx (k text primary key, v uuid) on commit drop;
create temp table cc_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on cc_ctx, cc_result to authenticated, service_role;
grant usage, select on sequence cc_result_id_seq to authenticated, service_role;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into cc_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from cc_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into cc_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

-- ─── Setup: workspace isolado com uma agenda ─────────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_cal uuid; v_gcal uuid; v_acc uuid; v_gacc uuid;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__CC__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'owner') on conflict do nothing;
  select id into v_cal from public.calendars where workspace_id = v_ws and name = 'Casa';
  insert into public.google_calendar_accounts (workspace_id, google_sub, google_email, secret_id)
    values (v_ws, 'sub-cc', 'cc@example.com', gen_random_uuid()) returning id into v_gacc;
  insert into public.calendars (workspace_id, name, color, source, external_id, enabled, google_account_id)
    values (v_ws, '__CC__ Google off', '#3b82f6', 'google', 'x@google', false, v_gacc) returning id into v_gcal;
  insert into public.accounts (workspace_id, name, type) values (v_ws, '__CC__ Conta', 'checking') returning id into v_acc;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('user', v_user);
  perform pg_temp.set_ctx('cal', v_cal);
  perform pg_temp.set_ctx('gcal', v_gcal);
  perform pg_temp.set_ctx('acc', v_acc);
end $$;

-- ─── calendar_occurrences ────────────────────────────────────────────────────
do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_cal uuid := pg_temp.ctx('cal'); v_days date[];
begin
  -- Semanal às segundas a partir de 05/01/2026, sem 19/01.
  insert into public.calendar_events (workspace_id, calendar_id, title, starts_on, start_time, repeat, excluded_days)
    values (v_ws, v_cal, 'Inglês', '2026-01-05', '18:00', 'weekly', array['2026-01-19'::date]);
  select array_agg(occurrence_day order by occurrence_day) into v_days
    from public.calendar_occurrences(v_ws, '2026-01-01', '2026-01-31') where title = 'Inglês';
  perform pg_temp.check('semanal pula o dia excluído', v_days = array['2026-01-05','2026-01-12','2026-01-26']::date[], v_days::text);

  -- Mensal no dia 31: último dia de cada mês, sem acumular; para no repeat_until.
  insert into public.calendar_events (workspace_id, calendar_id, title, starts_on, repeat, repeat_until)
    values (v_ws, v_cal, 'Aluguel', '2026-01-31', 'monthly', '2026-04-30');
  select array_agg(occurrence_day order by occurrence_day) into v_days
    from public.calendar_occurrences(v_ws, '2026-01-01', '2026-06-30') where title = 'Aluguel';
  perform pg_temp.check('mensal dia 31 e repeat_until', v_days = array['2026-01-31','2026-02-28','2026-03-31','2026-04-30']::date[], v_days::text);

  -- Janela começando no meio da série (índice inicial calculado).
  select array_agg(occurrence_day order by occurrence_day) into v_days
    from public.calendar_occurrences(v_ws, '2026-03-15', '2026-04-15') where title = 'Aluguel';
  perform pg_temp.check('janela no meio da série', v_days = array['2026-03-31']::date[], v_days::text);

  -- Vários dias: uma linha por dia, cortada pela janela.
  insert into public.calendar_events (workspace_id, calendar_id, title, starts_on, ends_on, repeat)
    values (v_ws, v_cal, 'Viagem', '2026-02-27', '2026-03-02', 'none');
  select array_agg(occurrence_day order by occurrence_day) into v_days
    from public.calendar_occurrences(v_ws, '2026-03-01', '2026-03-31') where title = 'Viagem';
  perform pg_temp.check('vários dias cortado pela janela', v_days = array['2026-03-01','2026-03-02']::date[], v_days::text);

  -- Agenda do Google desligada não aparece.
  insert into public.calendar_events (workspace_id, calendar_id, title, starts_on, repeat, external_id)
    values (v_ws, pg_temp.ctx('gcal'), 'Do Google', '2026-01-10', 'none', 'g1');
  perform pg_temp.check('agenda Google desligada fica de fora',
    not exists (select 1 from public.calendar_occurrences(v_ws, '2026-01-01', '2026-01-31') where title = 'Do Google'));

  perform pg_temp.check('janela acima de 400 dias devolve vazio',
    not exists (select 1 from public.calendar_occurrences(v_ws, '2026-01-01', '2027-06-01')));
end $$;

-- ─── Acesso ──────────────────────────────────────────────────────────────────
-- Usuário que não é membro: nada volta e não salva.
do $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
end $$;
set local role authenticated;
select pg_temp.check('fora do workspace não vê ocorrências',
  not exists (select 1 from public.calendar_occurrences(pg_temp.ctx('ws'), '2026-01-01', '2026-01-31')));
do $$
begin
  perform public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Intruso', 'starts_on', '2026-01-10'));
  perform pg_temp.check('fora do workspace não salva evento', false);
exception when others then
  perform pg_temp.check('fora do workspace não salva evento', sqlerrm = 'Access denied', sqlerrm);
end $$;
reset role;

-- service_role (Cato) salva e apaga com custo (sem usuário no token).
do $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
end $$;
set local role service_role;
do $$
declare r jsonb; d jsonb;
begin
  r := public.save_calendar_event(jsonb_build_object('workspace_id', pg_temp.ctx('ws'), 'calendar_id', pg_temp.ctx('cal'),
    'title', 'Dentista', 'starts_on', (current_date + 3)::text, 'start_time', '14:00',
    'cost', jsonb_build_object('amount', 250, 'account_id', pg_temp.ctx('acc'))));
  perform pg_temp.check('service_role cria evento com custo', (r ->> 'transaction_id') is not null, r::text);
  d := public.delete_calendar_event((r ->> 'event_id')::uuid, true);
  perform pg_temp.check('service_role apaga evento e custo', (d ->> 'deleted_cost')::boolean, d::text);
end $$;
reset role;

-- ─── Lembretes ───────────────────────────────────────────────────────────────
do $$
declare
  v_ws uuid := pg_temp.ctx('ws');
  v_now timestamp := now() at time zone 'America/Sao_Paulo';
  v_soon timestamp := v_now + interval '20 minutes';
  v_later timestamp := v_now + interval '3 hours';
  n1 integer; n2 integer; v_title text;
begin
  -- Começa em 20 min com lembrete de 30: entra. Em 3 h com lembrete de 30: não.
  insert into public.calendar_events (workspace_id, calendar_id, title, starts_on, start_time, repeat, reminder_minutes)
    values (v_ws, pg_temp.ctx('cal'), 'Reunião', v_soon::date, v_soon::time, 'none', 30),
           (v_ws, pg_temp.ctx('cal'), 'Mais tarde', v_later::date, v_later::time, 'none', 30);
  n1 := public.generate_event_reminders();
  n2 := public.generate_event_reminders();
  perform pg_temp.check('lembrete na janela é criado uma vez',
    (select count(*) from public.notifications where workspace_id = v_ws and type = 'event_reminder') = 1 and n2 = 0,
    format('n1=%s n2=%s', n1, n2));
  select title into v_title from public.notifications where workspace_id = v_ws and type = 'event_reminder';
  perform pg_temp.check('título do lembrete com hora', v_title = '📅 Reunião às ' || to_char(v_soon, 'HH24:MI'), v_title);
end $$;

-- ─── Resumo do dia ───────────────────────────────────────────────────────────
do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_today date := (now() at time zone 'America/Sao_Paulo')::date; n integer; b text;
begin
  insert into public.transactions (workspace_id, type, amount, date, due_date, done, merchant_name, account_id)
    values (v_ws, 'expense', 120, v_today, v_today, false, 'Conta de luz', pg_temp.ctx('acc'));
  update public.transactions set done = false where workspace_id = v_ws and merchant_name = 'Conta de luz';
  n := public.generate_agenda_daily();
  select body into b from public.notifications where workspace_id = v_ws and type = 'agenda_daily';
  perform pg_temp.check('resumo do dia com agenda e vencimento',
    b like 'Agenda: %Reunião%' and b like '%Vence: Conta de luz R$ 120,00%', b);
  perform pg_temp.check('resumo não repete no mesmo dia', public.generate_agenda_daily() = 0);
end $$;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from cc_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from cc_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação agenda/Cato: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
