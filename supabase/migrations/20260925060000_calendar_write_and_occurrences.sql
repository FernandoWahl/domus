-- Calendário, etapa 4: escrever no Google Agenda e editar só uma ocorrência
-- de evento repetido do Domus.
--
-- Google:
-- - google_calendar_accounts.can_write: a conta autorizou editar eventos
--   (escopo calendar.events). Contas antigas precisam reconectar.
-- - calendars.access_role (owner/writer/reader/freeBusyReader, do Google) e
--   write_enabled ("Ler e escrever", escolha do usuário).
-- - calendar_events.external_etag (conflito: If-Match no Google) e
--   external_recurring_id (instância de série do Google).
-- - A escrita no Google é feita pela edge function google-calendar; o custo
--   de evento do Google usa calendar_set_event_cost (só service_role).
--
-- Ocorrências de evento repetido do Domus (mesmo modelo do Google):
-- - excluded_days: dias da série que não aparecem (editados à parte ou
--   excluídos só naquele dia).
-- - parent_event_id/parent_occurrence_day: ocorrência editada à parte vira
--   evento próprio, ligado à série (sai junto quando a série é excluída).
-- - Escopos: 'one' (só esta), 'forward' (esta e as próximas: a série
--   termina no dia anterior e nasce uma nova), 'all' (a série toda).

-- ─── Colunas ────────────────────────────────────────────────────────────────
alter table public.google_calendar_accounts
  add column can_write boolean not null default false;

alter table public.calendars
  add column access_role text,
  add column write_enabled boolean not null default false,
  add constraint calendars_write_google_only check (not write_enabled or source = 'google');

alter table public.calendar_events
  add column external_etag text,
  add column external_recurring_id text,
  add column excluded_days date[] not null default '{}',
  add column parent_event_id uuid references public.calendar_events (id) on delete cascade,
  add column parent_occurrence_day date;

create index calendar_events_parent_idx on public.calendar_events (parent_event_id) where parent_event_id is not null;

-- ─── Custo: cria, recria ou apaga a despesa ligada ──────────────────────────
-- Regra única para evento do Domus e do Google: despesa pendente e fora de
-- fatura fechada é refeita com os dados novos (ou apagada se o custo saiu);
-- paga ou em fatura fechada fica como está (locked).
create or replace function public.calendar_sync_cost(
  p_workspace_id uuid, p_old_tx uuid, p_title text, p_day date, p_cost jsonb,
  out transaction_id uuid, out locked boolean
)
language plpgsql
set search_path to 'public'
as $$
declare
  v_has_cost boolean := jsonb_typeof(p_cost) = 'object';
begin
  locked := false;
  transaction_id := p_old_tx;
  if p_old_tx is not null and not public.calendar_cost_is_editable(p_old_tx) then
    locked := true;
    return;
  end if;
  if p_old_tx is not null then
    perform public.delete_transactions_guarded(array[p_old_tx], false);
    transaction_id := null;
  end if;
  if v_has_cost then
    transaction_id := public.calendar_create_cost(p_workspace_id, p_title, p_day, p_cost);
  end if;
end;
$$;

-- ─── Salvar evento (com escopo) ─────────────────────────────────────────────
-- p: { id?, workspace_id, calendar_id, title, starts_on, start_time?, end_time?,
--      location?, notes?, repeat?, repeat_until?, reminder_minutes?,
--      cost?: {...} | null, scope?: 'all' | 'one' | 'forward', occurrence_day? }
create or replace function public.save_calendar_event(p jsonb)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_ws uuid := (p ->> 'workspace_id')::uuid;
  v_title text := btrim(p ->> 'title');
  v_day date := (p ->> 'starts_on')::date;
  v_repeat text := coalesce(nullif(p ->> 'repeat', ''), 'none');
  v_scope text := coalesce(nullif(p ->> 'scope', ''), 'all');
  v_occ date := nullif(p ->> 'occurrence_day', '')::date;
  v_has_cost boolean := jsonb_typeof(p -> 'cost') = 'object';
  v_old public.calendar_events;
  v_cost record;
  v_new uuid;
begin
  if not public.is_workspace_member(v_ws) then
    raise exception 'Access denied';
  end if;
  if v_scope not in ('all', 'one', 'forward') then
    raise exception 'Escopo inválido';
  end if;
  if v_has_cost and v_repeat <> 'none' then
    raise exception 'Evento que se repete não pode ter custo';
  end if;

  if v_id is not null then
    select * into v_old from public.calendar_events where id = v_id and workspace_id = v_ws for update;
    if not found then
      raise exception 'Evento não encontrado';
    end if;
  end if;

  -- Só esta / esta e as próximas valem para série; evento único é 'all'.
  if v_id is null or v_old.repeat = 'none' or v_occ is null then
    v_scope := 'all';
  end if;
  if v_scope = 'forward' and v_occ <= v_old.starts_on then
    v_scope := 'all';
  end if;

  if v_scope = 'one' then
    -- A ocorrência vira evento próprio e some da série.
    if v_repeat <> 'none' then
      raise exception 'Uma ocorrência editada não se repete';
    end if;
    update public.calendar_events
      set excluded_days = (select array_agg(distinct d order by d) from unnest(excluded_days || v_occ) as d)
      where id = v_id;
    select * into v_cost from public.calendar_sync_cost(v_ws, null, v_title, v_day, p -> 'cost');
    insert into public.calendar_events (
      workspace_id, calendar_id, title, starts_on, start_time, end_time, location, notes,
      repeat, reminder_minutes, transaction_id, parent_event_id, parent_occurrence_day
    ) values (
      v_ws, (p ->> 'calendar_id')::uuid, v_title, v_day,
      nullif(p ->> 'start_time', '')::time, nullif(p ->> 'end_time', '')::time,
      nullif(btrim(p ->> 'location'), ''), nullif(btrim(p ->> 'notes'), ''),
      'none', nullif(p ->> 'reminder_minutes', '')::integer, v_cost.transaction_id, v_id, v_occ
    ) returning id into v_new;
    return jsonb_build_object('event_id', v_new, 'transaction_id', v_cost.transaction_id, 'cost_locked', false);
  end if;

  if v_scope = 'forward' then
    -- A série termina no dia anterior; a partir daqui nasce outra.
    update public.calendar_events set repeat_until = v_occ - 1 where id = v_id;
    delete from public.calendar_events where parent_event_id = v_id and parent_occurrence_day >= v_occ;
    insert into public.calendar_events (
      workspace_id, calendar_id, title, starts_on, start_time, end_time, location, notes,
      repeat, repeat_until, reminder_minutes, excluded_days
    ) values (
      v_ws, (p ->> 'calendar_id')::uuid, v_title, v_day,
      nullif(p ->> 'start_time', '')::time, nullif(p ->> 'end_time', '')::time,
      nullif(btrim(p ->> 'location'), ''), nullif(btrim(p ->> 'notes'), ''),
      v_repeat, nullif(p ->> 'repeat_until', '')::date, nullif(p ->> 'reminder_minutes', '')::integer,
      coalesce((select array_agg(d) from unnest(v_old.excluded_days) as d where d >= v_day), '{}')
    ) returning id into v_new;
    return jsonb_build_object('event_id', v_new, 'transaction_id', null, 'cost_locked', false);
  end if;

  -- 'all': cria ou atualiza o evento (a série inteira).
  select * into v_cost from public.calendar_sync_cost(v_ws, v_old.transaction_id, v_title, v_day, p -> 'cost');

  if v_id is null then
    insert into public.calendar_events (
      workspace_id, calendar_id, title, starts_on, start_time, end_time, location, notes,
      repeat, repeat_until, reminder_minutes, transaction_id
    ) values (
      v_ws, (p ->> 'calendar_id')::uuid, v_title, v_day,
      nullif(p ->> 'start_time', '')::time, nullif(p ->> 'end_time', '')::time,
      nullif(btrim(p ->> 'location'), ''), nullif(btrim(p ->> 'notes'), ''),
      v_repeat, nullif(p ->> 'repeat_until', '')::date,
      nullif(p ->> 'reminder_minutes', '')::integer, v_cost.transaction_id
    ) returning id into v_id;
  else
    update public.calendar_events set
      calendar_id = (p ->> 'calendar_id')::uuid,
      title = v_title,
      starts_on = v_day,
      start_time = nullif(p ->> 'start_time', '')::time,
      end_time = nullif(p ->> 'end_time', '')::time,
      location = nullif(btrim(p ->> 'location'), ''),
      notes = nullif(btrim(p ->> 'notes'), ''),
      repeat = v_repeat,
      repeat_until = nullif(p ->> 'repeat_until', '')::date,
      reminder_minutes = nullif(p ->> 'reminder_minutes', '')::integer,
      transaction_id = v_cost.transaction_id,
      -- Série deslocada: dias excluídos acompanham o deslocamento.
      excluded_days = case
        when v_repeat = 'none' then '{}'
        else coalesce((select array_agg(d + (v_day - v_old.starts_on)) from unnest(v_old.excluded_days) as d), '{}')
      end
    where id = v_id;
  end if;

  return jsonb_build_object('event_id', v_id, 'transaction_id', v_cost.transaction_id, 'cost_locked', v_cost.locked);
end;
$$;

-- ─── Excluir evento (com escopo) ────────────────────────────────────────────
drop function if exists public.delete_calendar_event(uuid, boolean);

create or replace function public.delete_calendar_event(
  p_event_id uuid, p_delete_cost boolean, p_scope text default 'all', p_occurrence_day date default null
)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  v_event public.calendar_events;
  v_scope text := coalesce(p_scope, 'all');
  v_deleted_cost boolean := false;
begin
  select * into v_event from public.calendar_events where id = p_event_id;
  if not found then
    raise exception 'Evento não encontrado';
  end if;
  if not public.is_workspace_member(v_event.workspace_id) then
    raise exception 'Access denied';
  end if;

  if v_event.repeat = 'none' or p_occurrence_day is null then
    v_scope := 'all';
  end if;
  if v_scope = 'forward' and p_occurrence_day <= v_event.starts_on then
    v_scope := 'all';
  end if;

  if v_scope = 'one' then
    update public.calendar_events
      set excluded_days = (select array_agg(distinct d order by d) from unnest(excluded_days || p_occurrence_day) as d)
      where id = p_event_id;
    return jsonb_build_object('deleted_cost', false, 'kept_cost', false);
  end if;

  if v_scope = 'forward' then
    update public.calendar_events set repeat_until = p_occurrence_day - 1 where id = p_event_id;
    delete from public.calendar_events where parent_event_id = p_event_id and parent_occurrence_day >= p_occurrence_day;
    return jsonb_build_object('deleted_cost', false, 'kept_cost', false);
  end if;

  delete from public.calendar_events where id = p_event_id;
  if p_delete_cost and v_event.transaction_id is not null and public.calendar_cost_is_editable(v_event.transaction_id) then
    perform public.delete_transactions_guarded(array[v_event.transaction_id], false);
    v_deleted_cost := true;
  end if;

  return jsonb_build_object('deleted_cost', v_deleted_cost, 'kept_cost', v_event.transaction_id is not null and not v_deleted_cost);
end;
$$;

-- ─── Custo de evento do Google (chamado pela edge function) ─────────────────
create or replace function public.calendar_set_event_cost(p_event_id uuid, p_cost jsonb)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  v_event public.calendar_events;
  v_cost record;
begin
  select * into v_event from public.calendar_events where id = p_event_id for update;
  if not found then
    raise exception 'Evento não encontrado';
  end if;
  select * into v_cost from public.calendar_sync_cost(v_event.workspace_id, v_event.transaction_id, v_event.title, v_event.starts_on, p_cost);
  update public.calendar_events set transaction_id = v_cost.transaction_id where id = p_event_id;
  return jsonb_build_object('transaction_id', v_cost.transaction_id, 'cost_locked', v_cost.locked);
end;
$$;

grant execute on function public.save_calendar_event(jsonb) to authenticated;
grant execute on function public.delete_calendar_event(uuid, boolean, text, date) to authenticated;
grant execute on function public.calendar_sync_cost(uuid, uuid, text, date, jsonb) to authenticated, service_role;
revoke execute on function public.calendar_set_event_cost(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.calendar_set_event_cost(uuid, jsonb) to service_role;
