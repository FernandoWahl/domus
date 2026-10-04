-- Flag por workspace para o Open Finance (Pluggy).
--
-- app_feature_flags guarda, por funcionalidade, a lista de workspaces que podem
-- usá-la: lista VAZIA = todos; com 1 ou mais ids = só esses (os demais não veem
-- nada e o back recusa). Editada direto no banco (SQL editor / MCP, service_role):
--
--   update app_feature_flags set workspace_ids = array['<uuid-A>','<uuid-B>']::uuid[], updated_at = now() where key = 'pluggy';
--   update app_feature_flags set workspace_ids = '{}', updated_at = now() where key = 'pluggy';  -- todos
--
-- Atenção: um id errado na lista desliga TODOS os outros. Para desligar para todo
-- mundo, use um uuid que não existe.
--
-- O que a flag corta: leitura/escrita de pluggy_items, pluggy_accounts e
-- bank_feed_entries (RLS), as RPCs bank_feed_* e refresh_bank_feed_suggestions
-- (can_write_pluggy), o alerta bank_feed_review e, nas edge functions, sync,
-- credenciais, connect-token e webhook. NÃO corta: a fila de notificações do
-- celular (bank_notifications), a limpeza (delete de pluggy_items,
-- pluggy-disconnect-item) nem os lançamentos já importados.
-- get_bank_feed_counts não muda: lê bank_feed_entries sob RLS, então devolve zeros.

-- ─── Flag ────────────────────────────────────────────────────────────────────

create table public.app_feature_flags (
  key text primary key,
  workspace_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.app_feature_flags enable row level security;
revoke all on public.app_feature_flags from public, anon, authenticated;
grant all on public.app_feature_flags to service_role;

insert into public.app_feature_flags (key) values ('pluggy') on conflict (key) do nothing;

-- Verdadeiro se não há linha, se a lista é vazia ou se contém o workspace.
-- Workspace nulo só passa com lista vazia.
create or replace function public.pluggy_enabled(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (select cardinality(f.workspace_ids) = 0
            or coalesce(p_workspace_id = any (f.workspace_ids), false)
       from public.app_feature_flags f
      where f.key = 'pluggy'),
    true
  );
$$;
revoke all on function public.pluggy_enabled(uuid) from public, anon;
grant execute on function public.pluggy_enabled(uuid) to authenticated, service_role;

create or replace function public.can_write_pluggy(_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.pluggy_enabled(_workspace_id) and public.can_write_finance(_workspace_id);
$$;
revoke all on function public.can_write_pluggy(uuid) from public, anon;
grant execute on function public.can_write_pluggy(uuid) to authenticated, service_role;

-- ─── RLS: o web não lê nem grava nada de workspace fora da lista ─────────────
-- (delete de pluggy_items fica liberado: limpeza)

drop policy "bank_feed_member_select" on public.bank_feed_entries;
create policy "bank_feed_member_select" on public.bank_feed_entries for select
  using (public.is_workspace_member(workspace_id) and public.pluggy_enabled(workspace_id));

drop policy "pluggy_items_member_read" on public.pluggy_items;
create policy "pluggy_items_member_read" on public.pluggy_items for select
  using (public.is_workspace_member(workspace_id) and public.pluggy_enabled(workspace_id));

drop policy "pluggy_items_owner_insert" on public.pluggy_items;
create policy "pluggy_items_owner_insert" on public.pluggy_items for insert
  with check (public.is_workspace_owner(workspace_id) and public.pluggy_enabled(workspace_id));

drop policy "pluggy_items_owner_update" on public.pluggy_items;
create policy "pluggy_items_owner_update" on public.pluggy_items for update
  using (public.is_workspace_owner(workspace_id) and public.pluggy_enabled(workspace_id));

drop policy "pluggy_accounts_member_read" on public.pluggy_accounts;
create policy "pluggy_accounts_member_read" on public.pluggy_accounts for select
  using (public.is_workspace_member(workspace_id) and public.pluggy_enabled(workspace_id));

drop policy "pluggy_accounts_owner_update" on public.pluggy_accounts;
create policy "pluggy_accounts_owner_update" on public.pluggy_accounts for update
  using (public.is_workspace_owner(workspace_id) and public.pluggy_enabled(workspace_id))
  with check (public.is_workspace_owner(workspace_id) and public.pluggy_enabled(workspace_id));

-- ─── Funções existentes, corrigidas no lugar ─────────────────────────────────
-- O corpo vivo difere dos arquivos de migration (workspace_roles já trocou
-- is_workspace_member por can_write_finance), então reescreve pelo
-- pg_get_functiondef e falha se não achar o trecho esperado.

do $$
declare
  r record;
  v_def text;
  v_new text;
begin
  for r in
    select p.oid, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('bank_feed_import', 'bank_feed_link', 'bank_feed_set_status', 'bank_feed_bulk', 'refresh_bank_feed_suggestions')
  loop
    v_def := pg_get_functiondef(r.oid);
    v_new := replace(v_def, 'can_write_finance(', 'can_write_pluggy(');
    if v_new = v_def then
      raise exception 'migration pluggy_workspace_flag: can_write_finance( não encontrado em %', r.proname;
    end if;
    execute v_new;
  end loop;

  v_def := pg_get_functiondef('public.generate_review_alerts()'::regprocedure);
  v_new := replace(
    v_def,
    'if public.notification_type_enabled(ws.id, ''bank_feed_review'') then',
    'if public.notification_type_enabled(ws.id, ''bank_feed_review'') and public.pluggy_enabled(ws.id) then'
  );
  if v_new = v_def then
    raise exception 'migration pluggy_workspace_flag: bloco bank_feed_review não encontrado em generate_review_alerts';
  end if;
  execute v_new;
end
$$;
