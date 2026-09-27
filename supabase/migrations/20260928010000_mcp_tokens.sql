-- Integrações MCP (Configurações › Integrações): tokens pessoais que dão a
-- um cliente MCP (Claude Code/Desktop, n8n...) acesso às ferramentas do Cato
-- num espaço, em nome de um usuário. Edge function: supabase/functions/mcp.
--
-- - O token só existe em texto na resposta de create_mcp_token (uma vez);
--   o banco guarda o sha256 e o prefixo visível ("domus_mcp_7Hk2").
-- - Escopo: 1 usuário + 1 espaço. Se o usuário sair do espaço, o token para
--   (touch_mcp_token confere a membership a cada chamada).
-- - Revogar é definitivo (revoked_at); tokens revogados continuam na lista.
-- - Sem pgcrypto: 2 × gen_random_uuid (v4, 244 bits aleatórios) e sha256()
--   nativos do Postgres.

create table public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  token_prefix text not null,
  token_hash text not null unique,
  use_count integer not null default 0,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index idx_mcp_tokens_workspace_user on public.mcp_tokens (workspace_id, user_id);

-- Leitura só dos próprios tokens; escrita só pelas funções abaixo.
alter table public.mcp_tokens enable row level security;
create policy "mcp_tokens_own_select" on public.mcp_tokens for select
  using (user_id = auth.uid() and public.is_workspace_member(workspace_id));
revoke all on public.mcp_tokens from public, anon, authenticated;
grant select (id, workspace_id, user_id, name, token_prefix, use_count, created_at, last_used_at, revoked_at)
  on public.mcp_tokens to authenticated;
grant all on public.mcp_tokens to service_role;

-- Cria o token e devolve o texto dele UMA vez.
create or replace function public.create_mcp_token(p_workspace_id uuid, p_name text)
returns table (id uuid, token text, token_prefix text)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_user uuid := auth.uid();
  v_token text;
  v_id uuid;
begin
  if v_user is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Dê um nome de 1 a 60 caracteres ao token';
  end if;
  if (select count(*) from mcp_tokens t
       where t.workspace_id = p_workspace_id and t.user_id = v_user and t.revoked_at is null) >= 20 then
    raise exception 'Limite de 20 tokens ativos neste espaço — revogue os que não usa mais';
  end if;

  v_token := 'domus_mcp_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into mcp_tokens (workspace_id, user_id, name, token_prefix, token_hash)
  values (p_workspace_id, v_user, btrim(p_name), left(v_token, 14), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'))
  returning mcp_tokens.id into v_id;

  return query select v_id, v_token, left(v_token, 14);
end;
$$;

create or replace function public.revoke_mcp_token(p_token_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    raise exception 'Access denied';
  end if;
  update mcp_tokens set revoked_at = now()
   where id = p_token_id and user_id = auth.uid() and revoked_at is null;
  return found;
end;
$$;

-- Edge function mcp (service_role): valida o hash, confere que o usuário
-- ainda é membro do espaço, conta o uso e devolve o escopo. Nada = 401.
create or replace function public.touch_mcp_token(p_token_hash text)
returns table (token_id uuid, workspace_id uuid, user_id uuid)
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  return query
  with touched as (
    update mcp_tokens t
       set use_count = t.use_count + 1, last_used_at = now()
     where t.token_hash = p_token_hash
       and t.revoked_at is null
       and exists (select 1 from workspace_members m where m.workspace_id = t.workspace_id and m.user_id = t.user_id)
    returning t.id, t.workspace_id, t.user_id
  )
  select touched.id, touched.workspace_id, touched.user_id from touched;
end;
$$;

revoke execute on function public.create_mcp_token(uuid, text) from public, anon;
revoke execute on function public.revoke_mcp_token(uuid) from public, anon;
revoke execute on function public.touch_mcp_token(text) from public, anon, authenticated;
grant execute on function public.create_mcp_token(uuid, text) to authenticated, service_role;
grant execute on function public.revoke_mcp_token(uuid) to authenticated, service_role;
grant execute on function public.touch_mcp_token(text) to service_role;

-- Origem 'mcp' no que o cliente grava (lançamentos, categoria, regras).
alter table public.transactions drop constraint transactions_source_check;
alter table public.transactions add constraint transactions_source_check
  check (source in ('manual', 'import', 'open_finance', 'cato', 'subscription', 'system', 'mcp'));
alter table public.transactions drop constraint transactions_category_source_check;
alter table public.transactions add constraint transactions_category_source_check
  check (category_source is null or category_source = any (array['manual', 'ai', 'import', 'cato', 'rule', 'mcp']));
alter table public.categorization_rules drop constraint categorization_rules_origin_check;
alter table public.categorization_rules add constraint categorization_rules_origin_check
  check (origin in ('manual', 'suggested', 'ai', 'correction', 'cato', 'mcp'));
