-- Calendário, etapa 2: agendas e eventos próprios do Domus.
--
-- - calendars: agendas do workspace (Casa, Família, ...). `source`/`external_id`
--   ficam prontos para a etapa 3 (Google Agenda), sem uso ainda.
-- - calendar_events: evento de um dia (com hora ou dia todo), repetição
--   simples calculada no front (none/daily/weekly/monthly/yearly até
--   repeat_until) e custo opcional: uma despesa pendente ligada por
--   transaction_id (só em evento sem repetição).
-- - save_calendar_event / delete_calendar_event: salvam evento e despesa
--   juntos. A despesa só é alterada/apagada enquanto está pendente e fora de
--   fatura fechada/paga; senão o vínculo fica e o lançamento não muda.

-- ─── Tabelas ────────────────────────────────────────────────────────────────
create table public.calendars (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  color text not null default '#10b981' check (color ~ '^#[0-9a-fA-F]{6}$'),
  source text not null default 'local' check (source in ('local', 'google')),
  external_id text,
  sort_order integer not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index calendars_workspace_idx on public.calendars (workspace_id);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  calendar_id uuid not null references public.calendars (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  starts_on date not null,
  start_time time,
  end_time time,
  location text,
  notes text,
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  repeat_until date,
  reminder_minutes integer check (reminder_minutes is null or reminder_minutes between 0 and 40320),
  transaction_id uuid references public.transactions (id) on delete set null,
  external_id text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time is null or start_time is not null),
  check (end_time is null or end_time > start_time),
  check (repeat_until is null or repeat_until >= starts_on),
  check (transaction_id is null or repeat = 'none')
);
create index calendar_events_workspace_day_idx on public.calendar_events (workspace_id, starts_on);
create index calendar_events_calendar_idx on public.calendar_events (calendar_id);
create index calendar_events_transaction_idx on public.calendar_events (transaction_id) where transaction_id is not null;

alter table public.calendars enable row level security;
alter table public.calendar_events enable row level security;

create policy "calendars_workspace_access" on public.calendars for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "calendar_events_workspace_access" on public.calendar_events for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

grant select, insert, update, delete on public.calendars to authenticated;
grant select, insert, update, delete on public.calendar_events to authenticated;
grant all on public.calendars to service_role;
grant all on public.calendar_events to service_role;

-- Agenda do evento precisa ser do mesmo workspace.
create or replace function public.calendar_events_check_calendar()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if not exists (select 1 from public.calendars c where c.id = NEW.calendar_id and c.workspace_id = NEW.workspace_id) then
    raise exception 'Agenda não pertence ao workspace';
  end if;
  NEW.updated_at := now();
  return NEW;
end;
$$;

create trigger trg_calendar_events_check_calendar
  before insert or update on public.calendar_events
  for each row execute function public.calendar_events_check_calendar();

-- ─── Agendas padrão ─────────────────────────────────────────────────────────
create or replace function public.create_default_calendars()
returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
begin
  insert into public.calendars (workspace_id, name, color, sort_order, created_by)
  values (NEW.id, 'Casa', '#10b981', 0, NEW.owner_id),
         (NEW.id, 'Família', '#f59e0b', 1, NEW.owner_id);
  return NEW;
end;
$$;

create trigger trg_workspaces_default_calendars
  after insert on public.workspaces
  for each row execute function public.create_default_calendars();

insert into public.calendars (workspace_id, name, color, sort_order, created_by)
select w.id, d.name, d.color, d.sort_order, w.owner_id
from public.workspaces w
cross join (values ('Casa', '#10b981', 0), ('Família', '#f59e0b', 1)) as d(name, color, sort_order)
where not exists (select 1 from public.calendars c where c.workspace_id = w.id);

-- ─── Despesa ligada ao evento ───────────────────────────────────────────────
-- Pode mexer só se pendente e fora de fatura fechada/paga.
create or replace function public.calendar_cost_is_editable(p_transaction_id uuid)
returns boolean
language sql stable
set search_path to 'public'
as $$
  select exists (
    select 1
    from public.transactions t
    left join public.invoices i on i.id = t.invoice_id
    where t.id = p_transaction_id
      and coalesce(t.done, false) = false
      and (t.invoice_id is null or i.status = 'open')
  )
$$;

create or replace function public.calendar_create_cost(
  p_workspace_id uuid, p_title text, p_day date, p_cost jsonb
) returns uuid
language plpgsql
set search_path to 'public'
as $$
declare
  v_amount numeric := round((p_cost ->> 'amount')::numeric, 2);
  v_account uuid := nullif(p_cost ->> 'account_id', '')::uuid;
  v_card uuid := nullif(p_cost ->> 'credit_card_id', '')::uuid;
  v_invoice uuid;
  v_tx uuid;
begin
  if v_amount is null or v_amount <= 0 then
    raise exception 'Valor do custo precisa ser maior que zero';
  end if;
  if (v_account is null) = (v_card is null) then
    raise exception 'Escolha uma conta ou um cartão para o custo';
  end if;
  if v_account is not null and not exists (select 1 from public.accounts where id = v_account and workspace_id = p_workspace_id) then
    raise exception 'Conta não encontrada';
  end if;
  if v_card is not null then
    if not exists (select 1 from public.credit_cards where id = v_card and workspace_id = p_workspace_id) then
      raise exception 'Cartão não encontrado';
    end if;
    v_invoice := public.get_or_create_invoice_for_card(v_card, p_day);
  end if;

  insert into public.transactions (
    workspace_id, account_id, credit_card_id, invoice_id, category_id,
    merchant_name, notes, amount, type, date, due_date, done, search_text, source
  ) values (
    p_workspace_id, v_account, v_card, v_invoice, nullif(p_cost ->> 'category_id', '')::uuid,
    p_title, 'Criada pelo evento do calendário', v_amount, 'expense', p_day, p_day, false, p_title, 'manual'
  ) returning id into v_tx;

  if v_invoice is not null then
    update public.invoices set total_amount = total_amount + v_amount where id = v_invoice;
  end if;
  return v_tx;
end;
$$;

-- ─── Salvar evento ──────────────────────────────────────────────────────────
-- p: { id?, workspace_id, calendar_id, title, starts_on, start_time?, end_time?,
--      location?, notes?, repeat?, repeat_until?, reminder_minutes?,
--      cost?: { amount, account_id | credit_card_id, category_id? } | null }
-- Com `cost` nulo e despesa ligada editável, a despesa é apagada.
-- Retorno: { event_id, transaction_id, cost_locked } — cost_locked = já
-- efetivada ou em fatura fechada, não foi alterada.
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
  v_has_cost boolean := jsonb_typeof(p -> 'cost') = 'object';
  v_old_tx uuid;
  v_tx uuid;
  v_locked boolean := false;
begin
  if not public.is_workspace_member(v_ws) then
    raise exception 'Access denied';
  end if;
  if v_has_cost and v_repeat <> 'none' then
    raise exception 'Evento que se repete não pode ter custo';
  end if;

  if v_id is not null then
    select transaction_id into v_old_tx from public.calendar_events where id = v_id and workspace_id = v_ws for update;
    if not found then
      raise exception 'Evento não encontrado';
    end if;
  end if;

  v_tx := v_old_tx;
  if v_old_tx is not null and not public.calendar_cost_is_editable(v_old_tx) then
    -- Já paga ou em fatura fechada: mantém como está.
    v_locked := true;
  elsif v_old_tx is not null then
    -- Pendente: recria com os dados novos (mais simples que migrar conta ↔
    -- cartão e fatura); apagar tira o valor da fatura aberta.
    perform public.delete_transactions_guarded(array[v_old_tx], false);
    v_tx := null;
    if v_has_cost then
      v_tx := public.calendar_create_cost(v_ws, v_title, v_day, p -> 'cost');
    end if;
  elsif v_has_cost then
    v_tx := public.calendar_create_cost(v_ws, v_title, v_day, p -> 'cost');
  end if;

  if v_id is null then
    insert into public.calendar_events (
      workspace_id, calendar_id, title, starts_on, start_time, end_time, location, notes,
      repeat, repeat_until, reminder_minutes, transaction_id
    ) values (
      v_ws, (p ->> 'calendar_id')::uuid, v_title, v_day,
      nullif(p ->> 'start_time', '')::time, nullif(p ->> 'end_time', '')::time,
      nullif(btrim(p ->> 'location'), ''), nullif(btrim(p ->> 'notes'), ''),
      v_repeat, nullif(p ->> 'repeat_until', '')::date,
      nullif(p ->> 'reminder_minutes', '')::integer, v_tx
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
      transaction_id = v_tx
    where id = v_id;
  end if;

  return jsonb_build_object('event_id', v_id, 'transaction_id', v_tx, 'cost_locked', v_locked);
end;
$$;

-- ─── Excluir evento ─────────────────────────────────────────────────────────
-- p_delete_cost: apaga também a despesa ligada, se ainda editável.
create or replace function public.delete_calendar_event(p_event_id uuid, p_delete_cost boolean)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  v_ws uuid;
  v_tx uuid;
  v_deleted_cost boolean := false;
begin
  select workspace_id, transaction_id into v_ws, v_tx from public.calendar_events where id = p_event_id;
  if v_ws is null then
    raise exception 'Evento não encontrado';
  end if;
  if not public.is_workspace_member(v_ws) then
    raise exception 'Access denied';
  end if;

  delete from public.calendar_events where id = p_event_id;

  if p_delete_cost and v_tx is not null and public.calendar_cost_is_editable(v_tx) then
    perform public.delete_transactions_guarded(array[v_tx], false);
    v_deleted_cost := true;
  end if;

  return jsonb_build_object('deleted_cost', v_deleted_cost, 'kept_cost', v_tx is not null and not v_deleted_cost);
end;
$$;

grant execute on function public.save_calendar_event(jsonb) to authenticated;
grant execute on function public.delete_calendar_event(uuid, boolean) to authenticated;
revoke execute on function public.calendar_create_cost(uuid, text, date, jsonb) from public, anon;
grant execute on function public.calendar_create_cost(uuid, text, date, jsonb) to authenticated;
