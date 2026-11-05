-- MCP via OAuth (conector do claude.ai web/celular/Desktop): o Supabase Auth
-- é o servidor OAuth 2.1 (Authentication › OAuth Server) e emite o token do
-- USUÁRIO, sem espaço. Aqui fica qual espaço cada app conectado (client_id do
-- OAuth) acessa por usuário — escolhido na tela de consentimento
-- (src/views/Auth/OAuthConsent.vue). O token pessoal domus_mcp_… (mcp_tokens)
-- continua valendo pra Claude Code, Desktop via mcp-remote e n8n.
--
-- Edge function mcp (service_role) chama touch_mcp_oauth com o usuário e o
-- client_id já validados (auth.getUser + claim client_id do access token).

create table public.mcp_oauth_workspaces (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (length(btrim(client_id)) > 0),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_name text,
  use_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz,
  primary key (user_id, client_id)
);

create index idx_mcp_oauth_workspaces_workspace on public.mcp_oauth_workspaces (workspace_id);

alter table public.mcp_oauth_workspaces enable row level security;
create policy "mcp_oauth_workspaces_own_select" on public.mcp_oauth_workspaces for select
  using (user_id = auth.uid());
-- Escrita só pelas RPCs abaixo.
grant select on public.mcp_oauth_workspaces to authenticated;

-- Tela de consentimento: grava/troca o espaço do app antes de aprovar.
create or replace function public.set_mcp_oauth_workspace(p_client_id text, p_workspace_id uuid, p_client_name text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  if p_client_id is null or length(btrim(p_client_id)) = 0 then
    raise exception 'client_id obrigatório';
  end if;

  insert into public.mcp_oauth_workspaces (user_id, client_id, workspace_id, client_name)
  values (v_user, btrim(p_client_id), p_workspace_id, nullif(btrim(p_client_name), ''))
  on conflict (user_id, client_id) do update
    set workspace_id = excluded.workspace_id,
        client_name = coalesce(excluded.client_name, mcp_oauth_workspaces.client_name),
        updated_at = now();
end;
$$;

-- Configurações › Integrações: esquecer o espaço de um app (junto com revogar o acesso).
create or replace function public.forget_mcp_oauth_workspace(p_client_id text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  delete from public.mcp_oauth_workspaces where user_id = auth.uid() and client_id = p_client_id;
  return found;
end;
$$;

-- Edge function mcp: espaço do app pro usuário (ainda membro), contando o uso.
-- Sem escolha gravada e com UM espaço só, usa esse e já grava. Nada = 401.
create or replace function public.touch_mcp_oauth(p_user_id uuid, p_client_id text)
returns table (workspace_id uuid, user_id uuid)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_only uuid;
begin
  if not exists (select 1 from mcp_oauth_workspaces o where o.user_id = p_user_id and o.client_id = p_client_id) then
    if (select count(*) from workspace_members m where m.user_id = p_user_id) = 1 then
      select m.workspace_id into v_only from workspace_members m where m.user_id = p_user_id;
    end if;
    if v_only is not null then
      insert into mcp_oauth_workspaces (user_id, client_id, workspace_id)
      values (p_user_id, p_client_id, v_only)
      on conflict do nothing;
    end if;
  end if;

  return query
  with touched as (
    update mcp_oauth_workspaces o
       set use_count = o.use_count + 1, last_used_at = now()
     where o.user_id = p_user_id
       and o.client_id = p_client_id
       and exists (select 1 from workspace_members m where m.workspace_id = o.workspace_id and m.user_id = o.user_id)
    returning o.workspace_id, o.user_id
  )
  select touched.workspace_id, touched.user_id from touched;
end;
$$;

revoke execute on function public.set_mcp_oauth_workspace(text, uuid, text) from public, anon;
revoke execute on function public.forget_mcp_oauth_workspace(text) from public, anon;
revoke execute on function public.touch_mcp_oauth(uuid, text) from public, anon, authenticated;
grant execute on function public.set_mcp_oauth_workspace(text, uuid, text) to authenticated, service_role;
grant execute on function public.forget_mcp_oauth_workspace(text) to authenticated, service_role;
grant execute on function public.touch_mcp_oauth(uuid, text) to service_role;
