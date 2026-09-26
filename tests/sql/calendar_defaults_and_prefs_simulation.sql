-- =============================================================================
-- Simulação de agenda padrão e cores compartilhadas (20260925080000)
-- =============================================================================
-- Confere set_default_calendar (troca atômica, só uma por workspace, nega
-- acesso de fora) e workspace_calendar_prefs (membro lê/grava, fora nega).
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/calendar_defaults_and_prefs_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table cd_ctx (k text primary key, v uuid) on commit drop;
create temp table cd_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on cd_ctx, cd_result to authenticated;
grant usage, select on sequence cd_result_id_seq to authenticated;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into cd_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from cd_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into cd_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;

-- ─── Setup: workspace isolado com duas agendas ──────────────────────────────
do $$
declare v_ws uuid; v_user uuid; v_cal1 uuid; v_cal2 uuid;
begin
  select user_id into v_user from public.workspace_members limit 1;
  if v_user is null then raise exception 'Nenhum usuário local.'; end if;
  insert into public.workspaces (name, owner_id) values ('__CD__ Workspace', v_user) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, v_user, 'member') on conflict do nothing;
  select id into v_cal1 from public.calendars where workspace_id = v_ws and name = 'Casa';
  insert into public.calendars (workspace_id, name, color, source) values (v_ws, '__CD__ Trabalho', '#3b82f6', 'local') returning id into v_cal2;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('user', v_user);
  perform pg_temp.set_ctx('cal1', v_cal1);
  perform pg_temp.set_ctx('cal2', v_cal2);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
end $$;
set local role authenticated;

-- ─── set_default_calendar ────────────────────────────────────────────────────
select public.set_default_calendar(pg_temp.ctx('cal1'));
select pg_temp.check('1ª chamada marca a agenda como padrão',
  (select is_default from public.calendars where id = pg_temp.ctx('cal1')));

select public.set_default_calendar(pg_temp.ctx('cal2'));
select pg_temp.check('trocar padrão desmarca a anterior',
  not (select is_default from public.calendars where id = pg_temp.ctx('cal1'))
  and (select is_default from public.calendars where id = pg_temp.ctx('cal2')));

select pg_temp.check('só uma agenda padrão por workspace',
  (select count(*) from public.calendars where workspace_id = pg_temp.ctx('ws') and is_default) = 1);

do $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
end $$;
do $$
begin
  perform public.set_default_calendar((select v from cd_ctx where k = 'cal1'));
  perform pg_temp.check('fora do workspace não troca a padrão', false);
exception when others then
  -- RLS de calendars já esconde a linha de quem não é membro (mensagem
  -- "não encontrada"); is_workspace_member cobriria quem consegue vê-la mas
  -- não é do workspace ("Access denied"). Os dois contam como negado.
  perform pg_temp.check('fora do workspace não troca a padrão', sqlerrm in ('Agenda não encontrada', 'Access denied'), sqlerrm);
end $$;

-- Volta pro dono do workspace pros testes de prefs.
do $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from cd_ctx where k = 'user'), 'role', 'authenticated')::text, true);
end $$;

-- ─── workspace_calendar_prefs ────────────────────────────────────────────────
insert into public.workspace_calendar_prefs (workspace_id, layer_colors)
values (pg_temp.ctx('ws'), '{"conta": "#10b981", "cartao": "#8b5cf6", "fatura": "#ec4899"}'::jsonb);
select pg_temp.check('membro grava as cores',
  (select layer_colors ->> 'conta' from public.workspace_calendar_prefs where workspace_id = pg_temp.ctx('ws')) = '#10b981');

update public.workspace_calendar_prefs set layer_colors = '{"conta": "#ef4444"}'::jsonb where workspace_id = pg_temp.ctx('ws');
select pg_temp.check('membro atualiza as cores',
  (select layer_colors ->> 'conta' from public.workspace_calendar_prefs where workspace_id = pg_temp.ctx('ws')) = '#ef4444');

do $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
end $$;
select pg_temp.check('fora do workspace não vê as cores',
  not exists (select 1 from public.workspace_calendar_prefs where workspace_id = pg_temp.ctx('ws')));
do $$
begin
  insert into public.workspace_calendar_prefs (workspace_id, layer_colors) values ((select v from cd_ctx where k = 'ws'), '{}'::jsonb)
    on conflict (workspace_id) do update set layer_colors = excluded.layer_colors;
  perform pg_temp.check('fora do workspace não grava cores', false);
exception when others then
  perform pg_temp.check('fora do workspace não grava cores', true, sqlerrm);
end $$;

reset role;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from cd_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from cd_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação agenda padrão/cores: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
