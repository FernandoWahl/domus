-- Cato e a agenda: ocorrências calculadas no banco (Cato, lembretes, resumo
-- do dia), acesso do Cato às RPCs de evento e notificações de agenda.

-- ─── Acesso ─────────────────────────────────────────────────────────────────
-- Membro do workspace (app) ou chamada do servidor: Cato e telegram-webhook
-- usam a chave service_role; o pg_cron roda como postgres. Os handlers do Cato
-- conferem o workspace antes de chamar. security invoker de propósito:
-- current_user precisa ser quem chamou.
create or replace function public.calendar_access_ok(p_workspace_id uuid)
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select public.is_workspace_member(p_workspace_id) or current_user in ('service_role', 'postgres');
$$;

-- ─── Ocorrências ────────────────────────────────────────────────────────────
-- Mesma regra do front (src/utils/calendarEvents.ts, occurrenceDay): conta a
-- partir da data inicial, então dia 31 mensal cai no último dia de cada mês
-- sem acumular.
create or replace function public.calendar_occurrence_day(p_anchor date, p_repeat text, p_k integer)
returns date
language sql
immutable
as $$
  select case p_repeat
    when 'daily' then p_anchor + p_k
    when 'weekly' then p_anchor + 7 * p_k
    when 'monthly' then (p_anchor + make_interval(months => p_k))::date
    when 'yearly' then (p_anchor + make_interval(years => p_k))::date
    else p_anchor
  end;
$$;

-- Índice da primeira ocorrência que pode cair em p_from (ou antes, nunca depois).
create or replace function public.calendar_first_index(p_anchor date, p_repeat text, p_from date)
returns integer
language sql
immutable
as $$
  select greatest(0, case p_repeat
    when 'daily' then p_from - p_anchor
    when 'weekly' then (p_from - p_anchor) / 7
    when 'monthly' then (extract(year from age(p_from, p_anchor)) * 12 + extract(month from age(p_from, p_anchor)))::integer - 1
    when 'yearly' then extract(year from age(p_from, p_anchor))::integer - 1
    else 0
  end);
$$;

-- Uma linha por dia de cada evento entre p_from e p_to (máx. 400 dias).
-- Evento de vários dias aparece em cada dia; repetição pula excluded_days e
-- para em repeat_until. Agendas do Google desligadas ficam de fora.
create or replace function public.calendar_occurrences(p_workspace_id uuid, p_from date, p_to date)
returns table (
  event_id uuid, occurrence_day date, title text,
  calendar_id uuid, calendar_name text, calendar_source text, calendar_color text,
  starts_on date, ends_on date, start_time time, end_time time,
  location text, notes text, repeat text, repeat_until date,
  transaction_id uuid, cost_amount numeric, cost_done boolean,
  reminder_minutes integer, writable boolean, is_google boolean, external_url text
)
language sql
stable
set search_path to 'public'
as $$
  with ev as (
    select e.*, c.name as cal_name, c.source as cal_source, c.color as cal_color,
      (c.source <> 'google' or (c.write_enabled and coalesce(a.can_write, false))) as can_write
    from public.calendar_events e
    join public.calendars c on c.id = e.calendar_id
    left join public.google_calendar_accounts a on a.id = c.google_account_id
    where e.workspace_id = p_workspace_id
      and public.calendar_access_ok(p_workspace_id)
      and p_to >= p_from and p_to - p_from <= 400
      and coalesce(c.enabled, true)
      and e.starts_on <= p_to
  ),
  days as (
    select ev.id, d::date as day
    from ev, generate_series(greatest(ev.starts_on, p_from), least(greatest(coalesce(ev.ends_on, ev.starts_on), ev.starts_on), p_to), interval '1 day') as d
    where ev.repeat = 'none'
    union all
    select ev.id, o.day
    from ev
    cross join lateral (
      select public.calendar_occurrence_day(ev.starts_on, ev.repeat, k) as day
      from generate_series(public.calendar_first_index(ev.starts_on, ev.repeat, p_from),
                           public.calendar_first_index(ev.starts_on, ev.repeat, p_from) + (p_to - p_from) + 2) as k
    ) o
    where ev.repeat <> 'none'
      and (ev.repeat_until is null or ev.repeat_until >= p_from)
      and o.day between p_from and least(p_to, coalesce(ev.repeat_until, p_to))
      and not (o.day = any(coalesce(ev.excluded_days, '{}')))
  )
  select ev.id, days.day, ev.title,
    ev.calendar_id, ev.cal_name, ev.cal_source, ev.cal_color,
    ev.starts_on, ev.ends_on, ev.start_time, ev.end_time,
    ev.location, ev.notes, ev.repeat, ev.repeat_until,
    ev.transaction_id, t.amount, t.done,
    ev.reminder_minutes, ev.can_write, ev.cal_source = 'google', ev.external_url
  from days
  join ev on ev.id = days.id
  left join public.transactions t on t.id = ev.transaction_id
  order by days.day, ev.start_time nulls first, ev.title;
$$;

grant execute on function public.calendar_access_ok(uuid) to authenticated, service_role;
grant execute on function public.calendar_occurrence_day(date, text, integer) to authenticated, service_role;
grant execute on function public.calendar_first_index(date, text, date) to authenticated, service_role;
grant execute on function public.calendar_occurrences(uuid, date, date) to authenticated, service_role;

-- ─── RPCs de evento: aceitam o Cato (service_role) ──────────────────────────
-- Mesmas funções da 20260925060000, só a checagem de acesso mudou.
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
  if not public.calendar_access_ok(v_ws) then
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
  if not public.calendar_access_ok(v_event.workspace_id) then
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

-- ─── Notificações de agenda ─────────────────────────────────────────────────
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'invoice_closing', 'invoice_due', 'invoice_paid', 'subscription_upcoming', 'subscription_alert',
  'budget_warning', 'card_limit_warning', 'account_low_balance', 'transaction_pending_stale',
  'transaction_anomaly', 'goal_achieved', 'goal_deadline', 'estoque_expiring', 'estoque_low_stock',
  'event_reminder', 'agenda_daily'
]::text[]));

create or replace function public.calendar_money(p_value numeric)
returns text
language sql
immutable
as $$
  select 'R$ ' || replace(to_char(p_value, 'FM999999990.00'), '.', ',');
$$;

-- Lembrete do evento (reminder_minutes antes; dia todo conta a partir das 9h).
-- Roda a cada 5 min; a unique de notifications evita repetir a mesma ocorrência.
create or replace function public.generate_event_reminders()
returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  v_now timestamp := now() at time zone 'America/Sao_Paulo';
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_count integer := 0;
  v_rows integer;
  ws record;
  o record;
  v_start timestamp;
begin
  for ws in
    select w.id from public.workspaces w
    where exists (select 1 from public.calendar_events e where e.workspace_id = w.id and e.reminder_minutes is not null)
      and coalesce((select bool_or(s.enabled) from public.notification_settings s where s.workspace_id = w.id and s.type = 'event_reminder'), true)
  loop
    -- Maior antecedência aceita é 28 dias (check de reminder_minutes).
    for o in
      select * from public.calendar_occurrences(ws.id, v_today, v_today + 29) oc where oc.reminder_minutes is not null
    loop
      v_start := o.occurrence_day + coalesce(o.start_time, time '09:00');
      if v_now >= v_start - make_interval(mins => o.reminder_minutes) and v_now < v_start + interval '5 minutes' then
        insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
        values (
          ws.id, 'event_reminder', 'calendar_event', o.event_id, 'occ:' || o.occurrence_day,
          '📅 ' || o.title || case when o.start_time is not null then ' às ' || to_char(o.start_time, 'HH24:MI') else '' end,
          concat_ws(' · ',
            case when o.occurrence_day = v_today then 'Hoje' when o.occurrence_day = v_today + 1 then 'Amanhã' else to_char(o.occurrence_day, 'DD/MM') end,
            case when o.start_time is null then 'Dia todo' end,
            o.calendar_name, o.location,
            case when o.cost_amount is not null then public.calendar_money(o.cost_amount) end),
          'info',
          jsonb_build_object('event_id', o.event_id, 'day', o.occurrence_day, 'calendar_id', o.calendar_id, 'url', '/calendar')
        )
        on conflict do nothing;
        get diagnostics v_rows = row_count;
        v_count := v_count + v_rows;
      end if;
    end loop;
  end loop;
  return v_count;
end;
$$;

-- Resumo da manhã: compromissos de hoje + o que vence hoje (conta e fatura).
create or replace function public.generate_agenda_daily()
returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_count integer := 0;
  v_rows integer;
  ws record;
  v_events text[];
  v_due text[];
  v_title text;
begin
  for ws in
    select w.id from public.workspaces w
    where coalesce((select bool_or(s.enabled) from public.notification_settings s where s.workspace_id = w.id and s.type = 'agenda_daily'), true)
  loop
    select array_agg(
             coalesce(to_char(o.start_time, 'HH24:MI') || ' ', '') || o.title
             || case when o.cost_amount is not null then ' (' || public.calendar_money(o.cost_amount) || ')' else '' end
             order by o.start_time nulls first, o.title)
      into v_events
      from public.calendar_occurrences(ws.id, v_today, v_today) o;

    select array_agg(item order by amount desc)
      into v_due
      from (
        select coalesce(nullif(t.merchant_name, ''), 'Lançamento') || ' ' || public.calendar_money(t.amount) as item, t.amount
        from public.transactions t
        where t.workspace_id = ws.id and not t.done and t.credit_card_id is null
          and t.type in ('expense', 'income') and t.due_date = v_today
        union all
        select 'fatura ' || c.name || ' ' || public.calendar_money(i.total_amount), i.total_amount
        from public.invoices i
        join public.credit_cards c on c.id = i.credit_card_id
        where i.workspace_id = ws.id and i.due_date = v_today and i.status <> 'paid' and i.total_amount > 0
      ) d;

    if coalesce(array_length(v_events, 1), 0) = 0 and coalesce(array_length(v_due, 1), 0) = 0 then
      continue;
    end if;

    v_title := case
      when coalesce(array_length(v_events, 1), 0) = 0 then 'Hoje: ' || array_length(v_due, 1) || ' vencimento(s)'
      when coalesce(array_length(v_due, 1), 0) = 0 then 'Hoje: ' || array_length(v_events, 1) || ' compromisso(s)'
      else 'Hoje: ' || array_length(v_events, 1) || ' compromisso(s) e ' || array_length(v_due, 1) || ' vencimento(s)'
    end;

    insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
    values (
      ws.id, 'agenda_daily', 'workspace', ws.id, 'day:' || v_today, v_title,
      concat_ws(E'\n',
        case when array_length(v_events, 1) > 0 then 'Agenda: ' || array_to_string(v_events[1:6], ', ')
          || case when array_length(v_events, 1) > 6 then ' e mais ' || (array_length(v_events, 1) - 6) else '' end end,
        case when array_length(v_due, 1) > 0 then 'Vence: ' || array_to_string(v_due[1:6], ', ')
          || case when array_length(v_due, 1) > 6 then ' e mais ' || (array_length(v_due, 1) - 6) else '' end end),
      'info',
      jsonb_build_object('day', v_today, 'url', '/calendar')
    )
    on conflict do nothing;
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.generate_event_reminders() from public, anon, authenticated;
revoke execute on function public.generate_agenda_daily() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'calendar-event-reminders') then
    perform cron.unschedule('calendar-event-reminders');
  end if;
  perform cron.schedule('calendar-event-reminders', '*/5 * * * *', 'select public.generate_event_reminders()');
  if exists (select 1 from cron.job where jobname = 'calendar-agenda-daily') then
    perform cron.unschedule('calendar-agenda-daily');
  end if;
  -- 10:00 UTC = 07:00 em Brasília.
  perform cron.schedule('calendar-agenda-daily', '0 10 * * *', 'select public.generate_agenda_daily()');
end $$;
