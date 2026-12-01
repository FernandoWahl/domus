-- Bloqueio por PIN no servidor (antes ficava só no localStorage do navegador).
--
-- O PIN passa a ser do usuário, igual em todos os navegadores, e as opções do
-- bloqueio (ligado, tempo parado, pedir ao abrir) ficam no perfil dele.
--
-- Segurança:
-- - o PIN é guardado como hash bcrypt (pgcrypto) e nunca sai do banco: a
--   tabela tem RLS sem nenhuma policy e o app só fala com ela pelas funções
--   abaixo (security definer), que conferem o PIN aqui dentro;
-- - tentativas erradas contam no servidor: a cada 5 seguidas o PIN trava por
--   30 s, dobrando a cada rodada até 5 min (mesma regra que existia no app);
-- - esqueceu o PIN: sair e entrar de novo com a senha. Nos 15 minutos depois
--   do login dá para criar outro sem o atual (reset_app_pin).

create table if not exists public.user_app_lock (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pin_hash text,
  pin_set_at timestamptz,
  fail_count integer not null default 0,
  locked_until timestamptz,
  enabled boolean not null default true,
  timeout_min integer not null default 5 check (timeout_min in (1, 5, 15, 30, 60)),
  lock_on_open boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table public.user_app_lock is
  'Bloqueio de tela por PIN (web), por usuário. Só acessível pelas funções *_app_lock / *_app_pin.';

alter table public.user_app_lock enable row level security;
revoke all on table public.user_app_lock from anon, authenticated;

-- ─── Auxiliares (internas) ──────────────────────────────────────────────────

-- Motivo para recusar um PIN fraco, ou null.
create or replace function public.app_pin_weak_reason(p_pin text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_pin is null or p_pin !~ '^\d{6}$' then 'O PIN precisa ter 6 números.'
    when p_pin ~ '^(\d)\1+$' then 'Evite repetir o mesmo número.'
    when position(p_pin in '0123456789') > 0 or position(p_pin in '9876543210') > 0
      then 'Evite sequências como 123456.'
    else null
  end;
$$;

-- Estado público do bloqueio (sem o hash).
create or replace function public.app_lock_state(r public.user_app_lock)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'has_pin', r.pin_hash is not null,
    'pin_set_at', r.pin_set_at,
    'enabled', coalesce(r.enabled, true),
    'timeout_min', coalesce(r.timeout_min, 5),
    'lock_on_open', coalesce(r.lock_on_open, false),
    'lockout_ms', greatest(0, floor(extract(epoch from (coalesce(r.locked_until, now()) - now())) * 1000))::bigint,
    'attempts_left', 5 - (coalesce(r.fail_count, 0) % 5)
  );
$$;

-- Confere o PIN do usuário com a contagem de tentativas. Devolve
-- { ok, reason: 'wait'|'wrong'|'no_pin', lockout_ms, attempts_left }.
create or replace function public.app_pin_check(p_user uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.user_app_lock;
  v_count integer;
  v_until timestamptz;
begin
  select * into r from public.user_app_lock where user_id = p_user for update;
  if not found or r.pin_hash is null then
    return jsonb_build_object('ok', false, 'reason', 'no_pin', 'lockout_ms', 0, 'attempts_left', 5);
  end if;

  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object(
      'ok', false, 'reason', 'wait',
      'lockout_ms', floor(extract(epoch from (r.locked_until - now())) * 1000)::bigint,
      'attempts_left', 0
    );
  end if;

  if p_pin ~ '^\d{6}$' and extensions.crypt(p_pin, r.pin_hash) = r.pin_hash then
    update public.user_app_lock set fail_count = 0, locked_until = null, updated_at = now() where user_id = p_user;
    return jsonb_build_object('ok', true, 'lockout_ms', 0, 'attempts_left', 5);
  end if;

  v_count := r.fail_count + 1;
  v_until := null;
  if v_count % 5 = 0 then
    v_until := now() + make_interval(secs => least(30 * power(2, v_count / 5 - 1), 300));
  end if;
  update public.user_app_lock set fail_count = v_count, locked_until = v_until, updated_at = now() where user_id = p_user;

  return jsonb_build_object(
    'ok', false,
    'reason', case when v_until is not null then 'wait' else 'wrong' end,
    'lockout_ms', case when v_until is not null then floor(extract(epoch from (v_until - now())) * 1000)::bigint else 0 end,
    'attempts_left', case when v_until is not null then 0 else 5 - (v_count % 5) end
  );
end;
$$;

-- Grava o hash do PIN novo (já validado) e zera as tentativas.
create or replace function public.app_pin_store(p_user uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.user_app_lock;
begin
  insert into public.user_app_lock as t (user_id, pin_hash, pin_set_at, fail_count, locked_until, updated_at)
  values (p_user, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), now(), 0, null, now())
  on conflict (user_id) do update
    set pin_hash = excluded.pin_hash, pin_set_at = excluded.pin_set_at,
        fail_count = 0, locked_until = null, updated_at = now()
  returning * into r;
  return jsonb_build_object('ok', true, 'state', public.app_lock_state(r));
end;
$$;

revoke all on function public.app_pin_check(uuid, text) from public, anon, authenticated;
revoke all on function public.app_pin_store(uuid, text) from public, anon, authenticated;
revoke all on function public.app_lock_state(public.user_app_lock) from public, anon, authenticated;

-- ─── API do app (usuário logado, sempre o próprio) ──────────────────────────

-- Estado do bloqueio e opções do usuário logado.
create or replace function public.get_app_lock()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.user_app_lock;
begin
  if auth.uid() is null then raise exception 'Não autenticado' using errcode = '42501'; end if;
  select * into r from public.user_app_lock where user_id = auth.uid();
  if not found then
    r.user_id := auth.uid();
  end if;
  return public.app_lock_state(r);
end;
$$;

-- Confere o PIN (destravar a tela).
create or replace function public.verify_app_pin(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Não autenticado' using errcode = '42501'; end if;
  return public.app_pin_check(auth.uid(), p_pin);
end;
$$;

-- Cria o PIN (sem PIN ainda) ou troca (exige o atual, que conta como tentativa).
create or replace function public.set_app_pin(p_new text, p_current text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_weak text;
  v_check jsonb;
begin
  if auth.uid() is null then raise exception 'Não autenticado' using errcode = '42501'; end if;

  if exists (select 1 from public.user_app_lock where user_id = auth.uid() and pin_hash is not null) then
    v_check := public.app_pin_check(auth.uid(), coalesce(p_current, ''));
    if not (v_check ->> 'ok')::boolean then return v_check; end if;
  end if;

  v_weak := public.app_pin_weak_reason(p_new);
  if v_weak is not null then
    return jsonb_build_object('ok', false, 'reason', 'weak', 'message', v_weak);
  end if;

  return public.app_pin_store(auth.uid(), p_new);
end;
$$;

-- Esqueceu o PIN: cria outro sem o atual, só nos 15 min depois de entrar com a
-- senha (a sessão do Supabase Auth precisa ser recente).
create or replace function public.reset_app_pin(p_new text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_weak text;
  v_session_start timestamptz;
begin
  if auth.uid() is null then raise exception 'Não autenticado' using errcode = '42501'; end if;

  select s.created_at into v_session_start
    from auth.sessions s
   where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
     and s.user_id = auth.uid();

  if v_session_start is null or v_session_start < now() - interval '15 minutes' then
    return jsonb_build_object('ok', false, 'reason', 'reauth');
  end if;

  v_weak := public.app_pin_weak_reason(p_new);
  if v_weak is not null then
    return jsonb_build_object('ok', false, 'reason', 'weak', 'message', v_weak);
  end if;

  return public.app_pin_store(auth.uid(), p_new);
end;
$$;

-- Remove o PIN: exige o atual.
create or replace function public.remove_app_pin(p_current text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check jsonb;
  r public.user_app_lock;
begin
  if auth.uid() is null then raise exception 'Não autenticado' using errcode = '42501'; end if;
  v_check := public.app_pin_check(auth.uid(), coalesce(p_current, ''));
  if not (v_check ->> 'ok')::boolean then return v_check; end if;

  update public.user_app_lock
     set pin_hash = null, pin_set_at = null, fail_count = 0, locked_until = null, updated_at = now()
   where user_id = auth.uid()
  returning * into r;
  return jsonb_build_object('ok', true, 'state', public.app_lock_state(r));
end;
$$;

-- Opções do bloqueio (null = não muda).
create or replace function public.update_app_lock_config(
  p_enabled boolean default null,
  p_timeout_min integer default null,
  p_lock_on_open boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.user_app_lock;
begin
  if auth.uid() is null then raise exception 'Não autenticado' using errcode = '42501'; end if;
  if p_timeout_min is not null and p_timeout_min not in (1, 5, 15, 30, 60) then
    raise exception 'Tempo inválido: %', p_timeout_min using errcode = '22023';
  end if;

  insert into public.user_app_lock as t (user_id, enabled, timeout_min, lock_on_open)
  values (auth.uid(), coalesce(p_enabled, true), coalesce(p_timeout_min, 5), coalesce(p_lock_on_open, false))
  on conflict (user_id) do update
    set enabled = coalesce(p_enabled, t.enabled),
        timeout_min = coalesce(p_timeout_min, t.timeout_min),
        lock_on_open = coalesce(p_lock_on_open, t.lock_on_open),
        updated_at = now()
  returning * into r;
  return public.app_lock_state(r);
end;
$$;

revoke all on function public.get_app_lock() from public, anon;
revoke all on function public.verify_app_pin(text) from public, anon;
revoke all on function public.set_app_pin(text, text) from public, anon;
revoke all on function public.reset_app_pin(text) from public, anon;
revoke all on function public.remove_app_pin(text) from public, anon;
revoke all on function public.update_app_lock_config(boolean, integer, boolean) from public, anon;

grant execute on function public.get_app_lock() to authenticated;
grant execute on function public.verify_app_pin(text) to authenticated;
grant execute on function public.set_app_pin(text, text) to authenticated;
grant execute on function public.reset_app_pin(text) to authenticated;
grant execute on function public.remove_app_pin(text) to authenticated;
grant execute on function public.update_app_lock_config(boolean, integer, boolean) to authenticated;
