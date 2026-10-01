-- Compartilhar código de login de streaming (Netflix/Disney/Prime/HBO Max)
-- com gente de fora do Domus, sem conta — mesma ideia do projeto
-- streaming_pass_share, trazida pra dentro do Domus e multi-tenant.
--
-- streaming_shares: 1 linha por workspace, com os 2 segredos gerados pelo
-- servidor (nunca pelo cliente): inbound_slug (endereço de email
-- <slug>@fwahl.me pra configurar o encaminhamento do Gmail) e share_token
-- (link público pra mandar pra quem for usar a conta). Os dois são
-- independentes — regenerar um não derruba o outro.
-- streaming_codes: os códigos recebidos, por workspace.
--
-- RLS: membro do workspace só lê (streaming-code-public, usada pela página
-- do amigo, não passa por aqui — é anônima, resolve pelo share_token via
-- service_role). Escrita só via RPC security definer (gate por
-- is_workspace_admin) ou service_role (streaming-code-intake, chamada pelo
-- Worker de email) — mesmo padrão de channel_links/channel_pairing_codes
-- (20260911150000_add_telegram_integration.sql).

create table "public"."streaming_shares" (
  "id" uuid primary key default gen_random_uuid(),
  "workspace_id" uuid not null unique references "public"."workspaces"("id") on delete cascade,
  "inbound_slug" text not null unique,
  "share_token" text not null unique,
  "active" boolean not null default true,
  "created_by" uuid references "public"."profiles"("id") on delete set null default auth.uid(),
  "created_at" timestamptz not null default now()
);

create table "public"."streaming_codes" (
  "id" uuid primary key default gen_random_uuid(),
  "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
  "service" text not null check (service in ('netflix', 'disney', 'prime', 'hbomax')),
  "code" text not null,
  "code_type" text not null default 'code' check (code_type in ('code', 'link')),
  "raw_subject" text,
  "received_at" timestamptz not null default now()
);
create index "idx_streaming_codes_workspace_received" on "public"."streaming_codes" ("workspace_id", "received_at" desc);

alter table "public"."streaming_shares" enable row level security;
alter table "public"."streaming_codes" enable row level security;

create policy "streaming_shares_member_read" on "public"."streaming_shares"
  for select using (public.is_workspace_member(workspace_id));
create policy "streaming_codes_member_read" on "public"."streaming_codes"
  for select using (public.is_workspace_member(workspace_id));
-- Sem policy de insert/update/delete pra anon/authenticated — só RPC
-- security definer (admin do workspace) ou service_role (edge function).

create or replace function "public"."create_streaming_share"("p_workspace_id" uuid)
returns "public"."streaming_shares"
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_row public.streaming_shares;
  v_guard integer := 0;
begin
  if not public.is_workspace_admin(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  select * into v_row from public.streaming_shares where workspace_id = p_workspace_id;
  if v_row.id is not null then
    return v_row;
  end if;

  loop
    v_guard := v_guard + 1;
    begin
      insert into public.streaming_shares (workspace_id, inbound_slug, share_token)
      values (p_workspace_id, encode(gen_random_bytes(5), 'hex'), encode(gen_random_bytes(24), 'hex'))
      returning * into v_row;
      return v_row;
    exception when unique_violation then
      if v_guard >= 5 then
        raise exception 'Não consegui gerar um endereço único, tenta de novo';
      end if;
    end;
  end loop;
end;
$$;

create or replace function "public"."regenerate_streaming_inbound_slug"("p_workspace_id" uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_slug text;
  v_guard integer := 0;
begin
  if not public.is_workspace_admin(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  loop
    v_guard := v_guard + 1;
    begin
      v_slug := encode(gen_random_bytes(5), 'hex');
      update public.streaming_shares set inbound_slug = v_slug where workspace_id = p_workspace_id;
      if not found then
        raise exception 'Compartilhamento não configurado pra esse espaço';
      end if;
      return v_slug;
    exception when unique_violation then
      if v_guard >= 5 then
        raise exception 'Não consegui gerar um endereço único, tenta de novo';
      end if;
    end;
  end loop;
end;
$$;

create or replace function "public"."regenerate_streaming_share_token"("p_workspace_id" uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_token text;
  v_guard integer := 0;
begin
  if not public.is_workspace_admin(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  loop
    v_guard := v_guard + 1;
    begin
      v_token := encode(gen_random_bytes(24), 'hex');
      update public.streaming_shares set share_token = v_token where workspace_id = p_workspace_id;
      if not found then
        raise exception 'Compartilhamento não configurado pra esse espaço';
      end if;
      return v_token;
    exception when unique_violation then
      if v_guard >= 5 then
        raise exception 'Não consegui gerar um link único, tenta de novo';
      end if;
    end;
  end loop;
end;
$$;

create or replace function "public"."set_streaming_share_active"("p_workspace_id" uuid, "p_active" boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.is_workspace_admin(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  update public.streaming_shares set active = p_active where workspace_id = p_workspace_id;
  if not found then
    raise exception 'Compartilhamento não configurado pra esse espaço';
  end if;
end;
$$;
