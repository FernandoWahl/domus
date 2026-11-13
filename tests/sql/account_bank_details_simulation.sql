-- =============================================================================
-- Simulação dos dados bancários e chaves Pix (20261113220000_account_bank_details)
-- =============================================================================
-- Dono grava e lê; formatos recusados (código do banco, agência, conta,
-- documento, chave Pix por tipo, chave repetida); conta de outro espaço
-- recusada; leitor lê e não grava; de fora não vê; apagar a conta apaga tudo.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/account_bank_details_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table bd_ctx (k text primary key, v uuid) on commit drop;
create temp table bd_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on bd_ctx, bd_result to authenticated;
grant usage, select on sequence bd_result_id_seq to authenticated;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into bd_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from bd_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into bd_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.as_user(p_user uuid) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
-- Espera falha (qualquer erro); detalhe = mensagem.
create function pg_temp.expect_fail(p_caso text, p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
  perform pg_temp.check(p_caso, false, 'não deu erro');
exception when others then
  perform pg_temp.check(p_caso, true, left(sqlerrm, 80));
end $$;

do $$
declare v_ws uuid; v_other uuid; r text; v_id uuid;
begin
  foreach r in array array['owner', 'viewer', 'outsider'] loop
    v_id := gen_random_uuid();
    perform pg_temp.set_ctx(r, v_id);
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (v_id, format('__bd_%s_%s@example.test', r, left(v_id::text, 8)), 'authenticated', 'authenticated', jsonb_build_object('full_name', '__BD ' || r));
  end loop;
  insert into public.workspaces (name, owner_id) values ('__BD__ Espaço', pg_temp.ctx('owner')) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('owner'), 'owner') on conflict do nothing;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('viewer'), 'viewer') on conflict do nothing;
  insert into public.workspaces (name, owner_id) values ('__BD__ Outro', pg_temp.ctx('outsider')) returning id into v_other;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_other, pg_temp.ctx('outsider'), 'owner') on conflict do nothing;
  perform pg_temp.set_ctx('ws', v_ws);
  insert into public.accounts (workspace_id, name, type) values (v_ws, '__BD__ C6', 'checking') returning id into v_id;
  perform pg_temp.set_ctx('acc', v_id);
  insert into public.accounts (workspace_id, name, type) values (v_other, '__BD__ Alheia', 'checking') returning id into v_id;
  perform pg_temp.set_ctx('acc_other', v_id);
end $$;

-- ─── Dono ────────────────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('owner'));
set local role authenticated;

do $$
declare v_n integer;
begin
  insert into public.account_bank_details (account_id, workspace_id, bank_code, bank_name, branch, account_number, account_kind, holder_name, holder_document)
  values (pg_temp.ctx('acc'), pg_temp.ctx('ws'), '336', 'C6 Bank', '0001', '1234567-8', 'checking', 'Fulano', '52998224725');
  insert into public.account_pix_keys (account_id, workspace_id, key_type, key_value, label) values
    (pg_temp.ctx('acc'), pg_temp.ctx('ws'), 'cpf', '52998224725', null),
    (pg_temp.ctx('acc'), pg_temp.ctx('ws'), 'email', 'a@b.co', 'principal'),
    (pg_temp.ctx('acc'), pg_temp.ctx('ws'), 'phone', '+5511912345678', null),
    (pg_temp.ctx('acc'), pg_temp.ctx('ws'), 'random', '123e4567-e89b-12d3-a456-426614174000', null),
    (pg_temp.ctx('acc'), pg_temp.ctx('ws'), 'cnpj', '11222333000181', null);
  select count(*) into v_n from public.account_pix_keys where account_id = pg_temp.ctx('acc');
  perform pg_temp.check('dono grava dados e 5 chaves', v_n = 5, v_n::text);

  update public.account_bank_details set branch = '1234-5' where account_id = pg_temp.ctx('acc');
  get diagnostics v_n = row_count;
  perform pg_temp.check('dono edita agência com dígito', v_n = 1);
end $$;

select pg_temp.expect_fail('código do banco com 4 dígitos', format($q$update public.account_bank_details set bank_code = '3360' where account_id = %L$q$, pg_temp.ctx('acc')));
select pg_temp.expect_fail('agência com letra', format($q$update public.account_bank_details set branch = 'ab12' where account_id = %L$q$, pg_temp.ctx('acc')));
select pg_temp.expect_fail('conta com ponto', format($q$update public.account_bank_details set account_number = '12.345' where account_id = %L$q$, pg_temp.ctx('acc')));
select pg_temp.expect_fail('documento com máscara', format($q$update public.account_bank_details set holder_document = '529.982.247-25' where account_id = %L$q$, pg_temp.ctx('acc')));
select pg_temp.expect_fail('CPF com 10 dígitos', format($q$insert into public.account_pix_keys (account_id, workspace_id, key_type, key_value) values (%L, %L, 'cpf', '1234567890')$q$, pg_temp.ctx('acc'), pg_temp.ctx('ws')));
select pg_temp.expect_fail('telefone sem +55', format($q$insert into public.account_pix_keys (account_id, workspace_id, key_type, key_value) values (%L, %L, 'phone', '11912345678')$q$, pg_temp.ctx('acc'), pg_temp.ctx('ws')));
select pg_temp.expect_fail('e-mail sem arroba', format($q$insert into public.account_pix_keys (account_id, workspace_id, key_type, key_value) values (%L, %L, 'email', 'semarroba')$q$, pg_temp.ctx('acc'), pg_temp.ctx('ws')));
select pg_temp.expect_fail('chave repetida', format($q$insert into public.account_pix_keys (account_id, workspace_id, key_type, key_value) values (%L, %L, 'email', 'a@b.co')$q$, pg_temp.ctx('acc'), pg_temp.ctx('ws')));
select pg_temp.expect_fail('conta de outro espaço com workspace próprio', format($q$insert into public.account_pix_keys (account_id, workspace_id, key_type, key_value) values (%L, %L, 'email', 'x@y.co')$q$, pg_temp.ctx('acc_other'), pg_temp.ctx('ws')));
reset role;

-- ─── Leitor ──────────────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('viewer'));
set local role authenticated;
do $$
declare v_n integer;
begin
  select count(*) into v_n from public.account_pix_keys where account_id = pg_temp.ctx('acc');
  perform pg_temp.check('leitor vê as chaves', v_n = 5, v_n::text);
  select count(*) into v_n from public.account_bank_details where account_id = pg_temp.ctx('acc');
  perform pg_temp.check('leitor vê os dados', v_n = 1, v_n::text);
  update public.account_bank_details set branch = '9999' where account_id = pg_temp.ctx('acc');
  get diagnostics v_n = row_count;
  perform pg_temp.check('leitor não edita', v_n = 0, v_n::text);
end $$;
select pg_temp.expect_fail('leitor não adiciona chave', format($q$insert into public.account_pix_keys (account_id, workspace_id, key_type, key_value) values (%L, %L, 'email', 'leitor@b.co')$q$, pg_temp.ctx('acc'), pg_temp.ctx('ws')));
reset role;

-- ─── De fora ─────────────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('outsider'));
set local role authenticated;
do $$
declare v_n integer;
begin
  select count(*) into v_n from public.account_pix_keys where workspace_id = pg_temp.ctx('ws');
  perform pg_temp.check('de fora não vê chaves', v_n = 0, v_n::text);
  select count(*) into v_n from public.account_bank_details where workspace_id = pg_temp.ctx('ws');
  perform pg_temp.check('de fora não vê dados', v_n = 0, v_n::text);
end $$;
reset role;

-- ─── Cascata ─────────────────────────────────────────────────────────────────
do $$
declare v_n integer;
begin
  delete from public.accounts where id = pg_temp.ctx('acc');
  select (select count(*) from public.account_pix_keys where account_id = pg_temp.ctx('acc'))
       + (select count(*) from public.account_bank_details where account_id = pg_temp.ctx('acc')) into v_n;
  perform pg_temp.check('apagar a conta apaga dados e chaves', v_n = 0, v_n::text);
end $$;

select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from bd_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from bd_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação dados bancários: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
