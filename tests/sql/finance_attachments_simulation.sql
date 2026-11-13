-- =============================================================================
-- Simulação dos anexos do A pagar / A receber (20261113190000_finance_attachments)
-- =============================================================================
-- Anexo na dívida, no item e no a receber; regras de dono (exatamente um,
-- item da mesma dívida, mesmo espaço, path no espaço); RLS (leitor lê e não
-- grava, quem é de fora não vê); storage (quem grava finanças sobe arquivo,
-- leitor não); cascata ao apagar dívida/a receber e item apagado mantém anexo.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/finance_attachments_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table fa_ctx (k text primary key, v uuid) on commit drop;
create temp table fa_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on fa_ctx, fa_result to authenticated;
grant usage, select on sequence fa_result_id_seq to authenticated;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into fa_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from fa_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into fa_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.as_user(p_user uuid) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;

-- ─── Setup: dono, leitor e alguém de fora (com o próprio espaço) ────────────
do $$
declare v_ws uuid; v_ws_other uuid; r text; v_id uuid;
begin
  foreach r in array array['owner', 'viewer', 'outsider'] loop
    v_id := gen_random_uuid();
    perform pg_temp.set_ctx(r, v_id);
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (v_id, format('__fa_%s_%s@example.test', r, left(v_id::text, 8)), 'authenticated', 'authenticated', jsonb_build_object('full_name', '__FA ' || r));
  end loop;

  insert into public.workspaces (name, owner_id) values ('__FA__ Espaço', pg_temp.ctx('owner')) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('owner'), 'owner') on conflict do nothing;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('viewer'), 'viewer') on conflict do nothing;
  insert into public.workspaces (name, owner_id) values ('__FA__ Outro', pg_temp.ctx('outsider')) returning id into v_ws_other;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws_other, pg_temp.ctx('outsider'), 'owner') on conflict do nothing;
  perform pg_temp.set_ctx('ws', v_ws);
  perform pg_temp.set_ctx('ws_other', v_ws_other);

  insert into public.payables (workspace_id, creditor, kind) values (v_ws, '__FA__ Psicóloga', 'service') returning id into v_id;
  perform pg_temp.set_ctx('pay', v_id);
  insert into public.payable_items (workspace_id, payable_id, description, amount, due_date)
  values (v_ws, pg_temp.ctx('pay'), 'Sessões outubro', 600, current_date) returning id into v_id;
  perform pg_temp.set_ctx('item', v_id);
  insert into public.payables (workspace_id, creditor, kind) values (v_ws, '__FA__ Outra dívida', 'other') returning id into v_id;
  perform pg_temp.set_ctx('pay2', v_id);
  insert into public.payable_items (workspace_id, payable_id, amount, due_date)
  values (v_ws, pg_temp.ctx('pay2'), 50, current_date) returning id into v_id;
  perform pg_temp.set_ctx('item2', v_id);
  insert into public.receivables (workspace_id, person, description, total_amount)
  values (v_ws, '__FA__ Plano', 'Reembolso outubro', 600) returning id into v_id;
  perform pg_temp.set_ctx('rv', v_id);
  insert into public.payables (workspace_id, creditor, kind) values (v_ws_other, '__FA__ Dívida alheia', 'other') returning id into v_id;
  perform pg_temp.set_ctx('pay_other', v_id);
end $$;

-- ─── Dono: grava anexos ─────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('owner'));
set local role authenticated;

do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_id uuid;
begin
  insert into public.finance_attachments (workspace_id, payable_id, kind, storage_path, file_name, mime_type, size_bytes)
  values (v_ws, pg_temp.ctx('pay'), 'invoice', v_ws || '/' || pg_temp.ctx('pay') || '/a-nf.pdf', 'nf.pdf', 'application/pdf', 1000)
  returning id into v_id;
  perform pg_temp.set_ctx('att_pay', v_id);
  perform pg_temp.check('anexo na dívida', v_id is not null);

  insert into public.finance_attachments (workspace_id, payable_id, payable_item_id, kind, storage_path, file_name)
  values (v_ws, pg_temp.ctx('pay'), pg_temp.ctx('item'), 'invoice', v_ws || '/' || pg_temp.ctx('pay') || '/b-nf-out.pdf', 'nf-out.pdf')
  returning id into v_id;
  perform pg_temp.set_ctx('att_item', v_id);
  perform pg_temp.check('anexo no item da dívida', v_id is not null);

  insert into public.finance_attachments (workspace_id, receivable_id, kind, storage_path, file_name)
  values (v_ws, pg_temp.ctx('rv'), 'protocol', v_ws || '/' || pg_temp.ctx('rv') || '/c-protocolo.png', 'protocolo.png')
  returning id into v_id;
  perform pg_temp.set_ctx('att_rv', v_id);
  perform pg_temp.check('anexo no a receber', v_id is not null);

  begin
    insert into public.finance_attachments (workspace_id, kind, storage_path, file_name)
    values (v_ws, 'other', v_ws || '/x/sem-dono.pdf', 'sem-dono.pdf');
    perform pg_temp.check('sem dono é recusado', false);
  exception when check_violation then
    perform pg_temp.check('sem dono é recusado', true);
  end;

  begin
    insert into public.finance_attachments (workspace_id, payable_id, receivable_id, storage_path, file_name)
    values (v_ws, pg_temp.ctx('pay'), pg_temp.ctx('rv'), v_ws || '/x/dois-donos.pdf', 'dois.pdf');
    perform pg_temp.check('dois donos é recusado', false);
  exception when check_violation then
    perform pg_temp.check('dois donos é recusado', true);
  end;

  begin
    insert into public.finance_attachments (workspace_id, payable_id, payable_item_id, storage_path, file_name)
    values (v_ws, pg_temp.ctx('pay'), pg_temp.ctx('item2'), v_ws || '/x/item-errado.pdf', 'x.pdf');
    perform pg_temp.check('item de outra dívida é recusado', false);
  exception when others then
    perform pg_temp.check('item de outra dívida é recusado', sqlerrm = 'Item não pertence a esta dívida', sqlerrm);
  end;

  begin
    insert into public.finance_attachments (workspace_id, payable_id, storage_path, file_name)
    values (v_ws, pg_temp.ctx('pay'), pg_temp.ctx('ws_other') || '/x/fora.pdf', 'fora.pdf');
    perform pg_temp.check('path fora do espaço é recusado', false);
  exception when check_violation then
    perform pg_temp.check('path fora do espaço é recusado', true);
  end;

  -- Dívida de outro espaço com workspace_id do próprio espaço.
  begin
    insert into public.finance_attachments (workspace_id, payable_id, storage_path, file_name)
    values (v_ws, pg_temp.ctx('pay_other'), v_ws || '/x/alheia.pdf', 'alheia.pdf');
    perform pg_temp.check('dívida de outro espaço é recusada', false);
  exception when others then
    perform pg_temp.check('dívida de outro espaço é recusada', sqlerrm = 'Anexo não pertence a este espaço', sqlerrm);
  end;

  -- Storage: dono sobe arquivo no próprio espaço.
  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('finance-documents', v_ws || '/' || pg_temp.ctx('pay') || '/a-nf.pdf', pg_temp.ctx('owner'));
    perform pg_temp.check('storage: dono sobe arquivo', true);
  exception when others then
    perform pg_temp.check('storage: dono sobe arquivo', false, sqlerrm);
  end;

  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('finance-documents', pg_temp.ctx('ws_other') || '/x/invasao.pdf', pg_temp.ctx('owner'));
    perform pg_temp.check('storage: não sobe no espaço alheio', false);
  exception when insufficient_privilege then
    perform pg_temp.check('storage: não sobe no espaço alheio', true);
  end;
end $$;
reset role;

-- ─── Leitor: lê, não grava ──────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('viewer'));
set local role authenticated;

do $$
declare v_ws uuid := pg_temp.ctx('ws'); v_n integer;
begin
  select count(*) into v_n from public.finance_attachments where workspace_id = v_ws;
  perform pg_temp.check('leitor vê os 3 anexos', v_n = 3, v_n::text);

  select count(*) into v_n from storage.objects where bucket_id = 'finance-documents' and name like v_ws || '/%';
  perform pg_temp.check('leitor vê o arquivo no storage', v_n = 1, v_n::text);

  begin
    insert into public.finance_attachments (workspace_id, payable_id, storage_path, file_name)
    values (v_ws, pg_temp.ctx('pay'), v_ws || '/x/leitor.pdf', 'leitor.pdf');
    perform pg_temp.check('leitor não anexa', false);
  exception when insufficient_privilege then
    perform pg_temp.check('leitor não anexa', true);
  end;

  delete from public.finance_attachments where id = pg_temp.ctx('att_pay');
  get diagnostics v_n = row_count;
  perform pg_temp.check('leitor não apaga anexo', v_n = 0, v_n::text);

  begin
    insert into storage.objects (bucket_id, name, owner)
    values ('finance-documents', v_ws || '/x/leitor.pdf', pg_temp.ctx('viewer'));
    perform pg_temp.check('storage: leitor não sobe', false);
  exception when insufficient_privilege then
    perform pg_temp.check('storage: leitor não sobe', true);
  end;
end $$;
reset role;

-- ─── De fora: não vê ────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('outsider'));
set local role authenticated;

do $$
declare v_n integer;
begin
  select count(*) into v_n from public.finance_attachments where workspace_id = pg_temp.ctx('ws');
  perform pg_temp.check('de fora não vê anexos', v_n = 0, v_n::text);
  select count(*) into v_n from storage.objects where bucket_id = 'finance-documents' and name like pg_temp.ctx('ws') || '/%';
  perform pg_temp.check('de fora não vê arquivos', v_n = 0, v_n::text);
end $$;
reset role;

-- ─── Cascata (como dono) ────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('owner'));
set local role authenticated;

do $$
declare v_n integer; v_item uuid; v_pay uuid;
begin
  delete from public.payable_items where id = pg_temp.ctx('item');
  select payable_item_id, payable_id into v_item, v_pay from public.finance_attachments where id = pg_temp.ctx('att_item');
  perform pg_temp.check('apagar item mantém anexo na dívida', v_item is null and v_pay = pg_temp.ctx('pay'));

  delete from public.payables where id = pg_temp.ctx('pay');
  select count(*) into v_n from public.finance_attachments where payable_id = pg_temp.ctx('pay');
  perform pg_temp.check('apagar dívida apaga anexos', v_n = 0, v_n::text);

  delete from public.receivables where id = pg_temp.ctx('rv');
  select count(*) into v_n from public.finance_attachments where id = pg_temp.ctx('att_rv');
  perform pg_temp.check('apagar a receber apaga anexos', v_n = 0, v_n::text);
end $$;
reset role;

-- ─── Resultado ───────────────────────────────────────────────────────────────
select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from fa_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from fa_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação anexos: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
