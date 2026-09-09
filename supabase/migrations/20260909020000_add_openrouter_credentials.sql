-- Chave OpenRouter por workspace (substitui o secret global OPENROUTER_API_KEY
-- de Deno.env, um por vez, edge function por edge function). Guardada no
-- Supabase Vault — só a referência (secret_id) fica nesta tabela, nunca o
-- valor. Diferente de pluggy_credentials (por user_id): aqui é por
-- workspace_id, já que a chave é compartilhada entre todos os membros.

create table "public"."openrouter_credentials" (
    "workspace_id" uuid primary key references public.workspaces(id) on delete cascade,
    "secret_id" uuid not null,
    "created_at" timestamptz not null default now(),
    "updated_at" timestamptz not null default now()
);

alter table "public"."openrouter_credentials" enable row level security;
-- Nenhuma policy = deny-all pra anon/authenticated, só service_role acessa
-- (mesmo padrão de pluggy_credentials, migration 20260908020000).

-- PostgREST só expõe schemas listados em api.schemas (public, graphql_public)
-- — "vault" não é um deles, então supabase-js dentro das edge functions não
-- consegue chamar vault.* direto via .from()/.rpc(). Solução padrão da
-- própria Supabase: funções wrapper em public, security definer, com
-- EXECUTE revogado de anon/authenticated (só service_role, usado só dentro
-- de edge function, nunca chamado pelo client do navegador).
create or replace function public.vault_read_secret(p_secret_id uuid)
returns text
language sql
security definer
set search_path = public
as $$
  select decrypted_secret from vault.decrypted_secrets where id = p_secret_id;
$$;

create or replace function public.vault_write_secret(p_secret text, p_name text)
returns uuid
language sql
security definer
set search_path = public
as $$
  select vault.create_secret(p_secret, p_name);
$$;

create or replace function public.vault_update_secret(p_secret_id uuid, p_secret text)
returns void
language sql
security definer
set search_path = public
as $$
  select vault.update_secret(p_secret_id, p_secret);
$$;

create or replace function public.vault_delete_secret(p_secret_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from vault.secrets where id = p_secret_id;
$$;

revoke execute on function public.vault_read_secret(uuid) from public, anon, authenticated;
revoke execute on function public.vault_write_secret(text, text) from public, anon, authenticated;
revoke execute on function public.vault_update_secret(uuid, text) from public, anon, authenticated;
revoke execute on function public.vault_delete_secret(uuid) from public, anon, authenticated;
grant execute on function public.vault_read_secret(uuid) to service_role;
grant execute on function public.vault_write_secret(text, text) to service_role;
grant execute on function public.vault_update_secret(uuid, text) to service_role;
grant execute on function public.vault_delete_secret(uuid) to service_role;
