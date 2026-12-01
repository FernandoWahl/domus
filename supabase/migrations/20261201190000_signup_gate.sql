-- Bloqueio de cadastro de novos usuários por parâmetro no banco.
--
-- public.app_settings guarda parâmetros do sistema (chave → valor jsonb). Só o
-- service role e o SQL Editor leem e alteram (RLS ligada, sem policy).
--
-- 'signups_enabled' = false fecha o cadastro: o hook Before User Created do
-- Supabase Auth recusa qualquer conta nova (e-mail e senha ou Google), exceto
-- quem foi convidado para um espaço (public.signup_invites, gravado pela edge
-- function manage-members antes do convite).
--
-- Fechar:  update public.app_settings set value = 'false' where key = 'signups_enabled';
-- Abrir:   update public.app_settings set value = 'true'  where key = 'signups_enabled';
--
-- Em produção o hook precisa estar ligado no painel: Authentication › Hooks ›
-- Before User Created › Postgres › public.hook_before_user_created.

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;

insert into public.app_settings (key, value, description)
values (
  'signups_enabled',
  'true'::jsonb,
  'Permite criar contas novas (e-mail e Google). Convites para espaços continuam funcionando com o cadastro fechado.'
)
on conflict (key) do nothing;

create or replace function public.app_settings_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_app_settings_touch on public.app_settings;
create trigger trg_app_settings_touch
  before update on public.app_settings
  for each row execute function public.app_settings_touch();

-- E-mails convidados para um espaço: passam pelo bloqueio uma vez.
create table if not exists public.signup_invites (
  email text primary key check (email = lower(email)),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.signup_invites enable row level security;
revoke all on public.signup_invites from anon, authenticated;

-- Leitura pública só do "aberto ou fechado", para as telas de login e cadastro.
create or replace function public.signups_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select (s.value #>> '{}')::boolean from public.app_settings s where s.key = 'signups_enabled'),
    true
  );
$$;

revoke all on function public.signups_open() from public;
grant execute on function public.signups_open() to anon, authenticated, service_role;

-- Hook Before User Created do Supabase Auth.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(event->'user'->>'email', ''));
begin
  if public.signups_open() then
    return '{}'::jsonb;
  end if;

  if v_email <> '' and exists (select 1 from public.signup_invites i where i.email = v_email) then
    delete from public.signup_invites where email = v_email;
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Novos cadastros estão fechados no momento.'
    )
  );
end;
$$;

revoke all on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
