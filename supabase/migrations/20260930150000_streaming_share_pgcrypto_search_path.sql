-- pgcrypto (gen_random_bytes) vive no schema "extensions" nesse projeto, não
-- em "public" — as 3 funções de 20260930140000_streaming_share.sql só
-- tinham "public" no search_path, por isso gen_random_bytes "não existia"
-- em produção (42883). Mesmo padrão já usado em
-- create_installment_transaction_card (search_path 'public', 'extensions').

create or replace function "public"."create_streaming_share"("p_workspace_id" uuid)
returns "public"."streaming_shares"
language plpgsql
security definer
set search_path to 'public', 'extensions'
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
set search_path to 'public', 'extensions'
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
set search_path to 'public', 'extensions'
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
