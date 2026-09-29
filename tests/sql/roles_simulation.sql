-- =============================================================================
-- Simulação: papéis do espaço (migration 20260929040000, docs/13)
-- =============================================================================
-- Cria um espaço com proprietário, admin, membro e visualizador e testa cada
-- faixa: finanças (Membro+), casa (todos), configuração (Admin+) e
-- proprietário (Open Finance, excluir, transferir). BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/roles_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table sim_ctx (k text primary key, v text) on commit drop;
create temp table sim_result (id serial, cenario text, papel text, esperado text, obtido text, ok boolean) on commit drop;
grant all on sim_ctx, sim_result to public;
grant usage, select on sequence sim_result_id_seq to public;

create function pg_temp.ctx(p_k text) returns text language sql as $$ select v from sim_ctx where k = p_k $$;
create function pg_temp.set_ctx(p_k text, p_v text) returns void language sql as $$
  insert into sim_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create function pg_temp.as_user(p_role text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.ctx(p_role), 'role', 'authenticated')::text, true)
$$;

-- Roda p_sql como o papel dado (usuário autenticado) e registra se passou ou foi barrado.
create function pg_temp.try(p_cenario text, p_papel text, p_espera_ok boolean, p_sql text) returns void language plpgsql as $$
declare v_ok boolean; v_rows int := null; v_err text := null;
begin
  perform pg_temp.as_user(p_papel);
  begin
    set local role authenticated;
    execute p_sql;
    get diagnostics v_rows = row_count;
    reset role;
    -- UPDATE/DELETE barrados pela RLS não dão erro: afetam 0 linhas.
    v_ok := v_rows is null or v_rows > 0 or p_sql !~* '^\s*(update|delete)';
  exception when others then
    reset role;
    v_ok := false;
    v_err := sqlerrm;
  end;
  insert into sim_result (cenario, papel, esperado, obtido, ok)
  values (p_cenario, p_papel, case when p_espera_ok then 'pode' else 'barrado' end,
          case when v_ok then 'pode' else 'barrado' || coalesce(' (' || left(v_err, 60) || ')', '') end, v_ok = p_espera_ok);
end $$;

-- Setup: 4 usuários, espaço criado pelo proprietário
do $$
declare v_ws uuid; r text;
begin
  foreach r in array array['owner', 'admin', 'member', 'viewer'] loop
    perform pg_temp.set_ctx(r, gen_random_uuid()::text);
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (pg_temp.ctx(r)::uuid, format('__sim_%s_%s@example.test', r, left(pg_temp.ctx(r), 8)), 'authenticated', 'authenticated', jsonb_build_object('full_name', '__SIM ' || r));
  end loop;

  perform pg_temp.as_user('owner');
  set local role authenticated;
  insert into public.workspaces (name) values ('__SIM Papéis');
  reset role;
  select id into v_ws from public.workspaces where name = '__SIM Papéis' and owner_id = pg_temp.ctx('owner')::uuid;
  perform pg_temp.set_ctx('ws', v_ws::text);
  insert into public.workspace_members (workspace_id, user_id, role) values
    (v_ws, pg_temp.ctx('admin')::uuid, 'admin'),
    (v_ws, pg_temp.ctx('member')::uuid, 'member'),
    (v_ws, pg_temp.ctx('viewer')::uuid, 'viewer');

  -- Dados base (como proprietário)
  perform pg_temp.as_user('owner');
  set local role authenticated;
  perform pg_temp.set_ctx('acc', public.upsert_account(null, '__SIM Conta', 'checking', 100, 0, true, false, null, null, v_ws)::text);
  insert into public.tags (workspace_id, name) values (v_ws, '__SIM Tag') returning id::text into r;
  perform pg_temp.set_ctx('tag', r);
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
  values (v_ws, pg_temp.ctx('acc')::uuid, 5, 'expense', now(), '__SIM base', true);
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- Finanças: Membro+ grava, visualizador só lê
-- ---------------------------------------------------------------------------
do $$
declare p text; ok boolean;
begin
  foreach p in array array['owner', 'admin', 'member', 'viewer'] loop
    ok := p <> 'viewer';
    perform pg_temp.try('Lê lançamentos', p, true,
      format('select 1 from public.transactions where workspace_id = %L', pg_temp.ctx('ws')));
    perform pg_temp.try('Cria lançamento', p, ok,
      format($q$insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done)
                values (%L, %L, 10, 'expense', now(), '__SIM %s', true)$q$, pg_temp.ctx('ws'), pg_temp.ctx('acc'), p));
    perform pg_temp.try('Edita lançamento de outra pessoa', p, ok,
      format($q$update public.transactions set notes = 'editado por %s' where workspace_id = %L and merchant_name = '__SIM base'$q$, p, pg_temp.ctx('ws')));
    perform pg_temp.try('Cria conta (RPC)', p, ok,
      format($q$select public.upsert_account(null, '__SIM Conta %s', 'checking', 0, 0, false, false, null, null, %L)$q$, p, pg_temp.ctx('ws')));
    perform pg_temp.try('Cria objetivo', p, ok,
      format($q$insert into public.goals (workspace_id, name, target_amount) values (%L, '__SIM Objetivo %s', 1000)$q$, pg_temp.ctx('ws'), p));
    perform pg_temp.try('Cria categoria de despesa', p, ok,
      format($q$insert into public.categories (workspace_id, name, type) values (%L, '__SIM Cat %s', 'expense')$q$, pg_temp.ctx('ws'), p));
    perform pg_temp.try('Cria regra de categorização', p, ok,
      format($q$insert into public.categorization_rules (workspace_id, terms, tag_ids) values (%L, array['__sim %s'], array[%L]::uuid[])$q$, pg_temp.ctx('ws'), p, pg_temp.ctx('tag')));
    perform pg_temp.try('Renomeia tag', p, ok,
      format($q$update public.tags set name = '__SIM Tag %s' where id = %L$q$, p, pg_temp.ctx('tag')));
    perform pg_temp.try('Edita memória do Cato (tela)', p, ok,
      format($q$insert into public.memories (workspace_id, content, source) values (%L, '__SIM memória de %s', 'manual')$q$, pg_temp.ctx('ws'), p));
    perform pg_temp.try('Apaga lançamento', p, ok,
      format($q$delete from public.transactions where workspace_id = %L and merchant_name = '__SIM %s'$q$, pg_temp.ctx('ws'), case when p = 'viewer' then 'base' else p end));
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Casa: todos gravam
-- ---------------------------------------------------------------------------
do $$
declare p text; v_list uuid;
begin
  foreach p in array array['owner', 'admin', 'member', 'viewer'] loop
    perform pg_temp.try('Cria lista de compras e item', p, true,
      format($q$select public.shopping_add_item(public.shopping_create_list(%L, '__SIM Lista %s'), '__SIM Leite')$q$, pg_temp.ctx('ws'), p));
    perform pg_temp.try('Cadastra item de estoque', p, true,
      format($q$insert into public.estoque_items (workspace_id, name, unit, source) values (%L, '__SIM Item %s', 'un', 'manual')$q$, pg_temp.ctx('ws'), p));
    perform pg_temp.try('Cria seção (categoria de estoque)', p, true,
      format($q$insert into public.categories (workspace_id, name, type) values (%L, '__SIM Seção %s', 'estoque')$q$, pg_temp.ctx('ws'), p));
    perform pg_temp.try('Cria tag (estoque usa)', p, true,
      format($q$insert into public.tags (workspace_id, name) values (%L, '__SIM Nova tag %s')$q$, pg_temp.ctx('ws'), p));
    perform pg_temp.try('Cria evento local na agenda', p, true,
      format($q$insert into public.calendar_events (workspace_id, calendar_id, title, starts_on)
                select %L, c.id, '__SIM Evento %s', current_date from public.calendars c where c.workspace_id = %L and c.source = 'local' limit 1$q$,
             pg_temp.ctx('ws'), p, pg_temp.ctx('ws')));
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Configuração do espaço: Admin+; Open Finance e excluir: proprietário
-- ---------------------------------------------------------------------------
do $$
declare p text;
begin
  foreach p in array array['owner', 'admin', 'member', 'viewer'] loop
    perform pg_temp.try('Muda modo do Cato do espaço', p, p in ('owner', 'admin'),
      format($q$update public.workspaces set cato_mode = 'mentor' where id = %L$q$, pg_temp.ctx('ws')));
    perform pg_temp.try('Conecta banco (Open Finance)', p, p = 'owner',
      format($q$insert into public.pluggy_items (workspace_id, user_id, pluggy_item_id) values (%L, %L, '__sim-%s')$q$, pg_temp.ctx('ws'), pg_temp.ctx(p), p));
  end loop;
  foreach p in array array['admin', 'member', 'viewer'] loop
    perform pg_temp.try('Exclui o espaço', p, false, format($q$delete from public.workspaces where id = %L$q$, pg_temp.ctx('ws')));
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Transferir propriedade
-- ---------------------------------------------------------------------------
select pg_temp.try('Transfere propriedade (não sendo dono)', 'admin', false,
  format($q$select public.transfer_workspace_ownership(%L, %L)$q$, pg_temp.ctx('ws'), pg_temp.ctx('admin')));
select pg_temp.try('Transfere pra quem não é admin', 'owner', false,
  format($q$select public.transfer_workspace_ownership(%L, %L)$q$, pg_temp.ctx('ws'), pg_temp.ctx('member')));
select pg_temp.try('Transfere pro admin', 'owner', true,
  format($q$select public.transfer_workspace_ownership(%L, %L)$q$, pg_temp.ctx('ws'), pg_temp.ctx('admin')));
insert into sim_result (cenario, papel, esperado, obtido, ok)
select 'Papéis depois da transferência', 'owner', 'antigo dono = admin, admin = dono',
  string_agg(case user_id::text when pg_temp.ctx('owner') then 'dono→' || role when pg_temp.ctx('admin') then 'admin→' || role end, ', '),
  bool_and(case user_id::text when pg_temp.ctx('owner') then role = 'admin' when pg_temp.ctx('admin') then role = 'owner' else true end)
  and (select owner_id::text = pg_temp.ctx('admin') from public.workspaces where id = pg_temp.ctx('ws')::uuid)
from public.workspace_members where workspace_id = pg_temp.ctx('ws')::uuid and user_id::text in (pg_temp.ctx('owner'), pg_temp.ctx('admin'));

select id, cenario, papel, esperado, obtido, case when ok then '✅' else '❌' end as status from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Papéis: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
