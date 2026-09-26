-- Calendário: agenda padrão (Novo evento/Cato caem nela sem escolher) e
-- cores do Financeiro compartilhadas no workspace (antes só no navegador).

-- ─── Agenda padrão ───────────────────────────────────────────────────────────
alter table public.calendars add column is_default boolean not null default false;

-- Só uma agenda padrão por workspace.
create unique index calendars_one_default_idx on public.calendars (workspace_id) where is_default;

-- Troca a padrão de forma atômica (evita colidir com o índice acima).
create or replace function public.set_default_calendar(p_calendar_id uuid)
returns void
language plpgsql
set search_path to 'public'
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.calendars where id = p_calendar_id;
  if v_ws is null then
    raise exception 'Agenda não encontrada';
  end if;
  if not public.is_workspace_member(v_ws) then
    raise exception 'Access denied';
  end if;
  update public.calendars set is_default = false where workspace_id = v_ws and is_default and id <> p_calendar_id;
  update public.calendars set is_default = true where id = p_calendar_id;
end;
$$;

grant execute on function public.set_default_calendar(uuid) to authenticated, service_role;

-- ─── Cores do Financeiro (compartilhadas, não mais por navegador) ───────────
create table public.workspace_calendar_prefs (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  layer_colors jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.workspace_calendar_prefs enable row level security;

-- Mesmo nível de permissão da cor de uma agenda (calendars_member_update):
-- qualquer membro, não só admin — é preferência visual, não configuração
-- sensível do workspace.
create policy "calendar_prefs_member_read" on public.workspace_calendar_prefs
  for select using (public.is_workspace_member(workspace_id));
create policy "calendar_prefs_member_insert" on public.workspace_calendar_prefs
  for insert with check (public.is_workspace_member(workspace_id));
create policy "calendar_prefs_member_update" on public.workspace_calendar_prefs
  for update using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
