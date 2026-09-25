-- Calendário, etapa 3: Google Agenda (só leitura), várias contas por
-- workspace, independente da conta de login do Domus.
--
-- - google_calendar_accounts: cada conta Google conectada ao workspace. O
--   refresh token fica no Vault (só o secret_id aqui); leitura só pela edge
--   function google-calendar (service_role). Membros veem e-mail/situação.
-- - calendars (source = 'google'): uma linha por agenda da conta; `enabled`
--   escolhe quais sincronizam. Nome e cor editáveis; excluir só desconectando.
-- - calendar_events: eventos vindos do Google (external_id) são só leitura
--   para o usuário — só a edge function grava. `ends_on` cobre evento de
--   vários dias; `external_url` abre no Google Agenda.
-- - Cron a cada 15 min chama a edge function (URL e segredo no Vault; sem
--   eles configurados, não faz nada).

-- ─── Contas Google ──────────────────────────────────────────────────────────
create table public.google_calendar_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  connected_by uuid references auth.users (id) on delete set null,
  google_sub text not null,
  google_email text not null,
  secret_id uuid not null,
  status text not null default 'active' check (status in ('active', 'error')),
  last_error text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, google_sub)
);

alter table public.google_calendar_accounts enable row level security;
-- Só leitura para membros; gravação só via service_role (edge function).
create policy "google_calendar_accounts_member_read" on public.google_calendar_accounts for select
  using (public.is_workspace_member(workspace_id));
grant select on public.google_calendar_accounts to authenticated;
grant all on public.google_calendar_accounts to service_role;

-- ─── Agendas do Google ──────────────────────────────────────────────────────
alter table public.calendars
  add column google_account_id uuid references public.google_calendar_accounts (id) on delete cascade,
  add column enabled boolean not null default true,
  add column last_synced_at timestamptz,
  add constraint calendars_google_account_check check ((source = 'google') = (google_account_id is not null));

-- Sem WHERE: o upsert da edge function (on conflict) precisa de índice pleno;
-- linhas locais têm nulos, que não conflitam entre si.
create unique index calendars_google_external_idx on public.calendars (google_account_id, external_id);

-- Membros criam/apagam só agendas do Domus; nas do Google podem mudar nome,
-- cor e se aparecem (enabled).
drop policy "calendars_workspace_access" on public.calendars;
create policy "calendars_member_read" on public.calendars for select
  using (public.is_workspace_member(workspace_id));
create policy "calendars_member_insert_local" on public.calendars for insert
  with check (public.is_workspace_member(workspace_id) and source = 'local');
create policy "calendars_member_update" on public.calendars for update
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "calendars_member_delete_local" on public.calendars for delete
  using (public.is_workspace_member(workspace_id) and source = 'local');

-- Agenda do Google não troca de origem nem de conta pelo app.
create or replace function public.calendars_guard_source()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if (select auth.role()) <> 'service_role'
     and (NEW.source is distinct from OLD.source
          or NEW.google_account_id is distinct from OLD.google_account_id
          or NEW.external_id is distinct from OLD.external_id
          or NEW.workspace_id is distinct from OLD.workspace_id) then
    raise exception 'Não é possível mudar a origem da agenda';
  end if;
  return NEW;
end;
$$;

create trigger trg_calendars_guard_source
  before update on public.calendars
  for each row execute function public.calendars_guard_source();

-- ─── Eventos do Google ──────────────────────────────────────────────────────
alter table public.calendar_events
  add column ends_on date,
  add column external_url text,
  add constraint calendar_events_ends_on_check check (ends_on is null or ends_on >= starts_on);

create unique index calendar_events_external_idx on public.calendar_events (calendar_id, external_id);

-- Membros só mexem em evento de agenda do Domus.
drop policy "calendar_events_workspace_access" on public.calendar_events;
create policy "calendar_events_member_read" on public.calendar_events for select
  using (public.is_workspace_member(workspace_id));
create policy "calendar_events_member_write_local" on public.calendar_events for all
  using (
    public.is_workspace_member(workspace_id)
    and exists (select 1 from public.calendars c where c.id = calendar_id and c.source = 'local')
  )
  with check (
    public.is_workspace_member(workspace_id)
    and exists (select 1 from public.calendars c where c.id = calendar_id and c.source = 'local')
  );

-- ─── Sincronização automática (a cada 15 min) ───────────────────────────────
-- Configuração à parte, fora de migration (mesmo padrão do web-push):
--   select vault.create_secret('<GOOGLE_CALENDAR_CRON_SECRET>', 'google_calendar_cron_secret');
--   select vault.create_secret('<url-da-function-google-calendar>', 'google_calendar_function_url');
create or replace function public.trigger_google_calendar_sync()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_secret text;
  v_url text;
begin
  if not exists (select 1 from public.google_calendar_accounts where status = 'active') then
    return;
  end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'google_calendar_cron_secret';
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'google_calendar_function_url';
  if v_secret is null or v_url is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := jsonb_build_object('action', 'sync-all')
  );
end;
$$;

revoke execute on function public.trigger_google_calendar_sync() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'google-calendar-sync') then
    perform cron.unschedule('google-calendar-sync');
  end if;
  perform cron.schedule('google-calendar-sync', '*/15 * * * *', 'select public.trigger_google_calendar_sync()');
end $$;
