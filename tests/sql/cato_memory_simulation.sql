-- =============================================================================
-- Simulação: memória do Cato sem vetor (migration 20260929010000)
-- =============================================================================
-- Roda dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/cato_memory_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table sim_ctx (k text primary key, v text) on commit drop;
create temp table sim_result (id serial, cenario text, ok boolean, detalhe text) on commit drop;
grant all on sim_ctx, sim_result to public;
grant usage, select on sequence sim_result_id_seq to public;

create function pg_temp.ctx(p_k text) returns text language sql as $$ select v from sim_ctx where k = p_k $$;
create function pg_temp.set_ctx(p_k text, p_v text) returns void language sql as $$
  insert into sim_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create function pg_temp.check(p_cenario text, p_ok boolean, p_detalhe text) returns void language sql as $$
  insert into sim_result (cenario, ok, detalhe) values (p_cenario, coalesce(p_ok, false), p_detalhe)
$$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true)
$$;

do $$
declare v_ws uuid; v_user uuid;
begin
  select m.workspace_id, m.user_id into v_ws, v_user from public.workspace_members m order by m.workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro.'; end if;
  perform pg_temp.set_ctx('ws', v_ws::text);
  perform pg_temp.set_ctx('user', v_user::text);
  perform pg_temp.set_ctx('stranger', gen_random_uuid()::text);
end $$;

-- 1. Pipeline de embeddings removido
select pg_temp.check('Sem coluna embedding',
  not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name in ('transactions', 'memories') and column_name = 'embedding'),
  'transactions/memories');
select pg_temp.check('Sem gatilhos/funções de embedding',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname in ('trigger_embed_data', 'search_memories', 'search_transactions'))
  and not exists (select 1 from pg_trigger where tgname in ('embed_transactions', 'embed_memories')),
  'trigger_embed_data, search_*');

-- 2. Membro cria pela tela: origem manual, created_by = auth.uid()
do $$
declare v_id uuid;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  insert into public.memories (workspace_id, content, importance, source)
  values (pg_temp.ctx('ws')::uuid, '__SIM__ A família é vegetariana.', 4, 'manual') returning id into v_id;
  reset role;
  perform pg_temp.set_ctx('mem', v_id::text);
  perform pg_temp.check('Membro cria memória', (select created_by::text = pg_temp.ctx('user') and source = 'manual' from public.memories where id = v_id), 'created_by');
end $$;

-- 3. Duplicata (sem diferenciar maiúsculas/espaços) é recusada
do $$
begin
  insert into public.memories (workspace_id, content) values (pg_temp.ctx('ws')::uuid, '  __sim__ a família é VEGETARIANA.  ');
  perform pg_temp.check('Duplicata recusada', false, 'inseriu');
exception when unique_violation then
  perform pg_temp.check('Duplicata recusada', true, 'unique_violation');
end $$;

-- 4. Texto vazio e longo recusados; origem inválida recusada
do $$
begin
  begin
    insert into public.memories (workspace_id, content) values (pg_temp.ctx('ws')::uuid, '   ');
    perform pg_temp.check('Vazio recusado', false, 'inseriu');
  exception when check_violation then perform pg_temp.check('Vazio recusado', true, 'check'); end;
  begin
    insert into public.memories (workspace_id, content) values (pg_temp.ctx('ws')::uuid, repeat('x', 501));
    perform pg_temp.check('Longo recusado', false, 'inseriu');
  exception when check_violation then perform pg_temp.check('Longo recusado', true, 'check'); end;
  begin
    insert into public.memories (workspace_id, content, source) values (pg_temp.ctx('ws')::uuid, '__SIM__ origem', 'telegram');
    perform pg_temp.check('Origem inválida recusada', false, 'inseriu');
  exception when check_violation then perform pg_temp.check('Origem inválida recusada', true, 'check'); end;
end $$;

-- 5. Edição atualiza updated_at
do $$
declare v_before timestamptz;
begin
  -- Data antiga sem passar pelo gatilho (senão ele já grava now()).
  set local session_replication_role = replica;
  update public.memories set updated_at = now() - interval '1 day' where id = pg_temp.ctx('mem')::uuid;
  set local session_replication_role = origin;
  select updated_at into v_before from public.memories where id = pg_temp.ctx('mem')::uuid;
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  update public.memories set importance = 5 where id = pg_temp.ctx('mem')::uuid;
  reset role;
  perform pg_temp.check('Edição atualiza updated_at', (select updated_at > v_before and importance = 5 from public.memories where id = pg_temp.ctx('mem')::uuid), 'trigger');
end $$;

-- 6. Não-membro não vê, não edita, não apaga, não cria
do $$
declare v_seen int; v_changed int; v_created boolean := false;
begin
  perform pg_temp.as_user(pg_temp.ctx('stranger'));
  set local role authenticated;
  select count(*) into v_seen from public.memories where id = pg_temp.ctx('mem')::uuid;
  update public.memories set content = '__SIM__ invadido' where id = pg_temp.ctx('mem')::uuid;
  get diagnostics v_changed = row_count;
  delete from public.memories where id = pg_temp.ctx('mem')::uuid;
  begin
    insert into public.memories (workspace_id, content) values (pg_temp.ctx('ws')::uuid, '__SIM__ intruso');
    v_created := true;
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform pg_temp.check('Não-membro isolado',
    v_seen = 0 and v_changed = 0 and not v_created and exists (select 1 from public.memories where id = pg_temp.ctx('mem')::uuid and content like '__SIM__ A família%'),
    format('viu=%s alterou=%s criou=%s', v_seen, v_changed, v_created));
end $$;

-- 7. anon não lê
do $$
declare v_seen int;
begin
  set local role anon;
  select count(*) into v_seen from public.memories;
  reset role;
  perform pg_temp.check('anon não lê', v_seen = 0, v_seen::text);
exception when insufficient_privilege then
  reset role;
  perform pg_temp.check('anon não lê', true, 'sem permissão');
end $$;

-- 8. Apagar o espaço apaga as memórias (FK em cascata)
select pg_temp.check('FK em cascata',
  (select confdeltype = 'c' from pg_constraint where conname = 'memories_workspace_id_fkey'),
  'on delete cascade');

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Memória do Cato: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
