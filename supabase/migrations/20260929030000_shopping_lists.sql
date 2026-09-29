-- Lista de compras (mockup "Domus — Lista de compras").
--
-- shopping_stores  — lojas do espaço (histórico e "o que ficou" por loja).
-- shopping_lists   — listas ativas, concluídas e modelos (is_template).
-- shopping_list_items — item livre (só texto) ou vinculado a estoque_items;
--   quantidade/unidade/observação opcionais; seção = categoria de estoque;
--   marcação com quem/quando e, opcionalmente, preço pago e validade.
--
-- RPCs: shopping_add_item (soma duplicata), shopping_create_list (vazia,
-- sobras da loja, modelo, repetir; + sugestões), shopping_suggestions
-- (acabando, vencendo, frequência, agenda), shopping_price_estimates,
-- shopping_complete (entrada no estoque, sobras, modelo).

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table public.shopping_stores (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index shopping_stores_workspace_name_key on public.shopping_stores (workspace_id, lower(btrim(name)));

create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  store_id uuid references public.shopping_stores(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'completed')),
  is_template boolean not null default false,
  budget_id uuid references public.budgets(id) on delete set null,
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  total_paid numeric(12, 2),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint shopping_lists_template_active check (not (is_template and status = 'completed'))
);
create index shopping_lists_workspace_idx on public.shopping_lists (workspace_id, status, is_template);
create index shopping_lists_store_idx on public.shopping_lists (store_id);

create table public.shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.shopping_lists(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  estoque_item_id uuid references public.estoque_items(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  quantity numeric(12, 3) check (quantity is null or quantity > 0),
  unit text check (unit is null or char_length(unit) between 1 and 20),
  note text check (note is null or char_length(note) <= 200),
  checked boolean not null default false,
  checked_by uuid references auth.users(id) on delete set null,
  checked_at timestamptz,
  unit_price numeric(12, 2) check (unit_price is null or unit_price > 0),
  bought_quantity numeric(12, 3) check (bought_quantity is null or bought_quantity > 0),
  expiration_date date,
  -- Não comprado numa lista concluída, esperando a próxima lista da loja.
  carry_pending boolean not null default false,
  source text not null default 'manual'
    check (source in ('manual', 'suggestion', 'telegram', 'cato', 'mcp', 'template', 'carryover', 'scanner')),
  position integer not null default 0,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shopping_list_items_list_idx on public.shopping_list_items (list_id, checked, position);
create index shopping_list_items_estoque_idx on public.shopping_list_items (estoque_item_id);
create index shopping_list_items_carry_idx on public.shopping_list_items (workspace_id) where carry_pending;

-- ---------------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------------
-- Espaço do item = espaço da lista; vínculos (estoque, seção) do mesmo espaço;
-- quem/quando marcou; updated_at.
create or replace function public.shopping_item_guard() returns trigger
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.shopping_lists where id = new.list_id;
  if v_ws is null then raise exception 'Lista não encontrada'; end if;
  new.workspace_id := v_ws;
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  new.unit := nullif(btrim(coalesce(new.unit, '')), '');

  if new.estoque_item_id is not null
     and not exists (select 1 from public.estoque_items where id = new.estoque_item_id and workspace_id = v_ws) then
    raise exception 'Item de estoque de outro espaço';
  end if;
  if new.category_id is not null
     and not exists (select 1 from public.categories where id = new.category_id and type = 'estoque'
                     and (workspace_id is null or workspace_id = v_ws)) then
    raise exception 'Seção inválida';
  end if;

  if tg_op = 'INSERT' then
    if new.checked then
      new.checked_at := coalesce(new.checked_at, now());
      new.checked_by := coalesce(new.checked_by, auth.uid());
    end if;
  else
    if new.checked and not old.checked then
      new.checked_at := now();
      new.checked_by := coalesce(new.checked_by, auth.uid());
    elsif not new.checked and old.checked then
      new.checked_at := null;
      new.checked_by := null;
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger trg_shopping_item_guard
  before insert or update on public.shopping_list_items
  for each row execute function public.shopping_item_guard();

create or replace function public.shopping_list_guard() returns trigger
  language plpgsql
  security definer
  set search_path to 'public'
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  if new.store_id is not null
     and not exists (select 1 from public.shopping_stores where id = new.store_id and workspace_id = new.workspace_id) then
    raise exception 'Loja de outro espaço';
  end if;
  if new.budget_id is not null
     and not exists (select 1 from public.budgets where id = new.budget_id and workspace_id = new.workspace_id) then
    raise exception 'Orçamento de outro espaço';
  end if;
  if new.calendar_event_id is not null
     and not exists (select 1 from public.calendar_events where id = new.calendar_event_id and workspace_id = new.workspace_id) then
    raise exception 'Evento de outro espaço';
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if new.workspace_id <> old.workspace_id then raise exception 'Não dá pra mudar o espaço da lista'; end if;
  end if;
  return new;
end;
$$;
create trigger trg_shopping_list_guard
  before insert or update on public.shopping_lists
  for each row execute function public.shopping_list_guard();

revoke all on function public.shopping_item_guard() from public, anon, authenticated;
revoke all on function public.shopping_list_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS: membros do espaço
-- ---------------------------------------------------------------------------
alter table public.shopping_stores enable row level security;
alter table public.shopping_lists enable row level security;
alter table public.shopping_list_items enable row level security;

create policy shopping_stores_member on public.shopping_stores
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy shopping_lists_member on public.shopping_lists
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy shopping_list_items_member on public.shopping_list_items
  for all using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

-- Tempo real (marcações de quem está no mercado).
alter table public.shopping_list_items replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.shopping_list_items, public.shopping_lists;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- Lista ativa do espaço do usuário (ou service_role), travada pra escrita.
create or replace function public.shopping_list_for_write(p_list_id uuid) returns public.shopping_lists
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_list public.shopping_lists;
begin
  select * into v_list from public.shopping_lists where id = p_list_id for update;
  if v_list.id is null then raise exception 'Lista não encontrada'; end if;
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(v_list.workspace_id) then
    raise exception 'Access denied';
  end if;
  if v_list.status <> 'active' then raise exception 'Lista já concluída'; end if;
  return v_list;
end;
$$;
revoke all on function public.shopping_list_for_write(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- shopping_add_item: adiciona ou soma no item igual ainda não marcado
-- ---------------------------------------------------------------------------
create or replace function public.shopping_add_item(
  p_list_id uuid,
  p_name text,
  p_estoque_item_id uuid default null,
  p_quantity numeric default null,
  p_unit text default null,
  p_note text default null,
  p_category_id uuid default null,
  p_source text default 'manual',
  p_created_by uuid default null
) returns jsonb
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_list public.shopping_lists;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
  v_item public.estoque_items;
  v_existing public.shopping_list_items;
  v_new_qty numeric;
  v_id uuid;
begin
  v_list := public.shopping_list_for_write(p_list_id);

  if p_estoque_item_id is not null then
    select * into v_item from public.estoque_items where id = p_estoque_item_id and workspace_id = v_list.workspace_id;
    if v_item.id is null then raise exception 'Item de estoque não encontrado'; end if;
    if v_name = '' then v_name := v_item.name; end if;
  elsif v_name <> '' then
    -- Mesmo nome de um item do estoque: vincula sozinho.
    select * into v_item from public.estoque_items
    where workspace_id = v_list.workspace_id and lower(name) = lower(v_name)
    order by created_at limit 1;
    if v_item.id is not null then v_name := v_item.name; end if;
  end if;
  if v_name = '' then raise exception 'Diga o nome do item'; end if;
  if p_quantity is not null and p_quantity <= 0 then raise exception 'Quantidade precisa ser maior que zero'; end if;

  select * into v_existing from public.shopping_list_items
  where list_id = p_list_id and not checked
    and ((v_item.id is not null and estoque_item_id = v_item.id) or lower(name) = lower(v_name))
  order by created_at limit 1
  for update;

  if v_existing.id is not null then
    if p_quantity is null and v_existing.quantity is null then
      v_new_qty := null;
    elsif coalesce(v_existing.unit, '') = coalesce(v_unit, v_existing.unit, '') then
      v_new_qty := coalesce(v_existing.quantity, 1) + coalesce(p_quantity, 1);
    else
      -- Unidades diferentes (2 un × 1 kg): não soma, só avisa.
      return jsonb_build_object('id', v_existing.id, 'name', v_existing.name, 'merged', true, 'summed', false,
        'quantity', v_existing.quantity, 'unit', v_existing.unit);
    end if;
    update public.shopping_list_items set
      quantity = v_new_qty,
      unit = coalesce(unit, v_unit),
      note = coalesce(note, nullif(btrim(coalesce(p_note, '')), '')),
      estoque_item_id = coalesce(estoque_item_id, v_item.id)
    where id = v_existing.id;
    return jsonb_build_object('id', v_existing.id, 'name', v_existing.name, 'merged', true, 'summed', v_new_qty is not null,
      'quantity', v_new_qty, 'unit', coalesce(v_existing.unit, v_unit));
  end if;

  insert into public.shopping_list_items (list_id, workspace_id, name, estoque_item_id, category_id, quantity, unit, note, source, position, created_by)
  values (
    p_list_id, v_list.workspace_id, v_name, v_item.id, coalesce(p_category_id, v_item.category_id), p_quantity, v_unit, p_note,
    coalesce(p_source, 'manual'),
    coalesce((select max(position) + 1 from public.shopping_list_items where list_id = p_list_id), 0),
    coalesce(case when (select auth.role()) = 'service_role' then p_created_by end, auth.uid())
  ) returning id into v_id;
  update public.shopping_lists set updated_at = now() where id = p_list_id;

  return jsonb_build_object('id', v_id, 'name', v_name, 'merged', false, 'summed', false,
    'quantity', p_quantity, 'unit', v_unit, 'estoque_item_id', v_item.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- shopping_suggestions: acabando, vencendo, frequência de compra e agenda
-- ---------------------------------------------------------------------------
create or replace function public.shopping_suggestions(p_workspace_id uuid, p_list_id uuid default null)
  returns table (kind text, estoque_item_id uuid, name text, detail text, quantity numeric, event_id uuid, event_date date, category_id uuid)
  language plpgsql
  stable
  security definer
  set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_today date := public.local_today();
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  with in_list as (
    select i.estoque_item_id, lower(i.name) as lname
    from public.shopping_list_items i
    where p_list_id is not null and i.list_id = p_list_id and not i.checked
  ),
  low as (
    select 'low_stock'::text as s_kind, l.item_id as s_item, l.item_name as s_name,
      format('tem %s · mínimo %s', trim(to_char(l.current_quantity, 'FM999990.###')), trim(to_char(l.min_quantity, 'FM999990.###'))) as s_detail,
      greatest(l.min_quantity - l.current_quantity, 1)::numeric as s_qty, null::uuid as s_event, null::date as s_date, ei.category_id as s_cat
    from public.get_low_stock_items(p_workspace_id) l
    join public.estoque_items ei on ei.id = l.item_id
  ),
  expiring as (
    select distinct on (lo.item_id) 'expiring'::text, lo.item_id, ei.name,
      case
        when lo.expiration_date < v_today then 'venceu em ' || to_char(lo.expiration_date, 'DD/MM')
        when lo.expiration_date = v_today then 'vence hoje'
        when lo.expiration_date = v_today + 1 then 'vence amanhã'
        else 'vence em ' || (lo.expiration_date - v_today) || ' dias'
      end,
      null::numeric, null::uuid, lo.expiration_date, ei.category_id
    from public.estoque_lotes lo
    join public.estoque_items ei on ei.id = lo.item_id
    where lo.workspace_id = p_workspace_id and lo.quantity > 0
      and lo.expiration_date is not null and lo.expiration_date <= v_today + 3
    order by lo.item_id, lo.expiration_date
  ),
  purchases as (
    -- Datas de compra: lotes do estoque + itens marcados em listas concluídas.
    select lo.item_id as eid, ei.name as iname, lower(ei.name) as k, coalesce(lo.purchased_at, lo.created_at::date) as d, ei.category_id as cid
    from public.estoque_lotes lo join public.estoque_items ei on ei.id = lo.item_id
    where lo.workspace_id = p_workspace_id
    union
    select si.estoque_item_id, si.name, lower(coalesce(ei.name, si.name)), (si.checked_at at time zone 'America/Sao_Paulo')::date, si.category_id
    from public.shopping_list_items si
    join public.shopping_lists sl on sl.id = si.list_id and sl.status = 'completed'
    left join public.estoque_items ei on ei.id = si.estoque_item_id
    where si.workspace_id = p_workspace_id and si.checked and si.checked_at is not null
  ),
  freq as (
    select max(p.eid::text)::uuid as eid, max(p.iname) as iname, max(p.cid::text)::uuid as cid,
      count(distinct p.d) as n, min(p.d) as first_d, max(p.d) as last_d
    from purchases p
    group by p.k
    having count(distinct p.d) >= 3
  ),
  frequency as (
    select 'frequency'::text, f.eid, f.iname,
      format('a cada ~%s dias · a última foi há %s', round((f.last_d - f.first_d)::numeric / (f.n - 1)), v_today - f.last_d),
      null::numeric, null::uuid, f.last_d, f.cid
    from freq f
    where (f.last_d - f.first_d)::numeric / (f.n - 1) between 3 and 90
      and (v_today - f.last_d) >= 0.9 * (f.last_d - f.first_d)::numeric / (f.n - 1)
  ),
  agenda as (
    select 'agenda'::text, null::uuid, e.title,
      case when e.starts_on = v_today then 'hoje' when e.starts_on = v_today + 1 then 'amanhã' else to_char(e.starts_on, 'DD/MM') end,
      null::numeric, e.id, e.starts_on, null::uuid
    from public.calendar_events e
    where e.workspace_id = p_workspace_id
      and e.starts_on between v_today and v_today + 7
      and e.title ~* '(churrasco|festa|anivers|jantar|almo[cç]o|piquenique|receber|visita|confraterniza|ceia|lanche|viagem)'
      and not exists (select 1 from public.shopping_lists sl where sl.calendar_event_id = e.id and sl.status = 'active')
  ),
  allsug as (
    select * from low union all select * from expiring union all select * from frequency union all select * from agenda
  )
  select s.s_kind, s.s_item, s.s_name, s.s_detail, s.s_qty, s.s_event, s.s_date, s.s_cat from allsug s
  where s.s_kind = 'agenda'
     or not exists (
       select 1 from in_list il
       where (s.s_item is not null and il.estoque_item_id = s.s_item) or il.lname = lower(s.s_name)
     );
end;
$$;

-- ---------------------------------------------------------------------------
-- shopping_price_estimates: último preço conhecido de cada item da lista
-- ---------------------------------------------------------------------------
create or replace function public.shopping_price_estimates(p_list_id uuid)
  returns table (item_id uuid, unit_price numeric, price_date date, store_name text)
  language plpgsql
  stable
  security definer
  set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_ws uuid;
begin
  select sl.workspace_id into v_ws from public.shopping_lists sl where sl.id = p_list_id;
  if v_ws is null then raise exception 'Lista não encontrada'; end if;
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(v_ws) then
    raise exception 'Access denied';
  end if;

  return query
  select i.id, p.unit_price, p.d, p.store
  from public.shopping_list_items i
  cross join lateral (
    select x.unit_price, x.d, x.store from (
      select ph.unit_price, ph.purchased_at as d, null::text as store
      from public.estoque_price_history ph
      where i.estoque_item_id is not null and ph.item_id = i.estoque_item_id
      union all
      select si.unit_price, (si.checked_at at time zone 'America/Sao_Paulo')::date, st.name
      from public.shopping_list_items si
      join public.shopping_lists sl on sl.id = si.list_id and sl.status = 'completed'
      left join public.shopping_stores st on st.id = sl.store_id
      where si.workspace_id = v_ws and si.unit_price is not null and si.id <> i.id
        and ((i.estoque_item_id is not null and si.estoque_item_id = i.estoque_item_id) or lower(si.name) = lower(i.name))
    ) x
    order by x.d desc nulls last
    limit 1
  ) p
  where i.list_id = p_list_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- shopping_create_list
-- ---------------------------------------------------------------------------
-- p_start: 'empty' | 'carryover' (o que ficou da última da loja) |
--          'copy' (itens de p_source_list_id: modelo ou lista concluída)
create or replace function public.shopping_create_list(
  p_workspace_id uuid,
  p_name text,
  p_store_id uuid default null,
  p_store_name text default null,
  p_start text default 'empty',
  p_source_list_id uuid default null,
  p_include_suggestions boolean default false,
  p_budget_id uuid default null,
  p_calendar_event_id uuid default null,
  p_is_template boolean default false,
  p_created_by uuid default null
) returns uuid
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_store uuid := p_store_id;
  v_id uuid;
  v_source public.shopping_lists;
  r record;
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  if coalesce(p_start, 'empty') not in ('empty', 'carryover', 'copy') then raise exception 'Início inválido'; end if;

  if v_store is null and nullif(btrim(coalesce(p_store_name, '')), '') is not null then
    insert into public.shopping_stores (workspace_id, name) values (p_workspace_id, btrim(p_store_name))
    on conflict (workspace_id, lower(btrim(name))) do nothing;
    select id into v_store from public.shopping_stores
    where workspace_id = p_workspace_id and lower(btrim(name)) = lower(btrim(p_store_name));
  end if;

  insert into public.shopping_lists (workspace_id, name, store_id, budget_id, calendar_event_id, is_template, created_by)
  values (p_workspace_id, p_name, v_store, p_budget_id, p_calendar_event_id, coalesce(p_is_template, false),
          coalesce(case when (select auth.role()) = 'service_role' then p_created_by end, auth.uid()))
  returning id into v_id;

  if p_start = 'carryover' then
    for r in
      select si.* from public.shopping_list_items si
      join public.shopping_lists sl on sl.id = si.list_id
      where si.workspace_id = p_workspace_id and si.carry_pending
        and sl.store_id is not distinct from v_store
      order by si.position
    loop
      perform public.shopping_add_item(v_id, r.name, r.estoque_item_id, r.quantity, r.unit, r.note, r.category_id, 'carryover', p_created_by);
      update public.shopping_list_items set carry_pending = false where id = r.id;
    end loop;
  elsif p_start = 'copy' then
    select * into v_source from public.shopping_lists where id = p_source_list_id and workspace_id = p_workspace_id;
    if v_source.id is null then raise exception 'Lista de origem não encontrada'; end if;
    for r in select * from public.shopping_list_items where list_id = v_source.id order by position loop
      perform public.shopping_add_item(v_id, r.name, r.estoque_item_id, r.quantity, r.unit, r.note, r.category_id, 'template', p_created_by);
    end loop;
  end if;

  if p_include_suggestions then
    for r in select * from public.shopping_suggestions(p_workspace_id, v_id) s where s.kind in ('low_stock', 'expiring') loop
      perform public.shopping_add_item(v_id, r.name, r.estoque_item_id, r.quantity, null, null, r.category_id, 'suggestion', p_created_by);
    end loop;
  end if;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- shopping_complete: entrada no estoque, sobras e modelo
-- ---------------------------------------------------------------------------
-- p_entries: [{ item_id, add_to_stock, create_item, quantity, unit_price,
--               expiration_date, location_id }] — um por item marcado que o
--               usuário conferiu; itens marcados fora da lista só gravam
--               preço/quantidade que já têm.
-- p_carry: 'next' (fica pra próxima lista da loja) | 'list' (vai pra
--          p_carry_list_id) | 'discard'
create or replace function public.shopping_complete(
  p_list_id uuid,
  p_entries jsonb default '[]'::jsonb,
  p_carry text default 'next',
  p_carry_list_id uuid default null,
  p_save_template boolean default false,
  p_template_name text default null
) returns jsonb
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_list public.shopping_lists;
  v_entry jsonb;
  v_item public.shopping_list_items;
  v_estoque_id uuid;
  v_qty numeric;
  v_price numeric;
  v_lote uuid;
  v_stock int := 0;
  v_created int := 0;
  v_carried int := 0;
  v_template uuid;
  r record;
begin
  v_list := public.shopping_list_for_write(p_list_id);
  if coalesce(p_carry, 'next') not in ('next', 'list', 'discard') then raise exception 'Destino inválido'; end if;
  if p_carry = 'list' and (p_carry_list_id is null or p_carry_list_id = p_list_id) then raise exception 'Escolha a lista de destino'; end if;

  for v_entry in select * from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    select * into v_item from public.shopping_list_items
    where id = (v_entry->>'item_id')::uuid and list_id = p_list_id and checked;
    continue when v_item.id is null;

    v_qty := coalesce(nullif(v_entry->>'quantity', '')::numeric, v_item.bought_quantity, v_item.quantity, 1);
    v_price := nullif(v_entry->>'unit_price', '')::numeric;
    if v_price is not null and v_price <= 0 then v_price := null; end if;

    update public.shopping_list_items set
      bought_quantity = v_qty,
      unit_price = coalesce(v_price, unit_price),
      expiration_date = coalesce(nullif(v_entry->>'expiration_date', '')::date, expiration_date)
    where id = v_item.id
    returning * into v_item;

    continue when not coalesce((v_entry->>'add_to_stock')::boolean, false);

    v_estoque_id := v_item.estoque_item_id;
    if v_estoque_id is null then
      continue when not coalesce((v_entry->>'create_item')::boolean, false);
      insert into public.estoque_items (workspace_id, created_by, name, unit, category_id, source, min_quantity, location_id)
      values (v_list.workspace_id, auth.uid(), v_item.name, 'un', v_item.category_id, 'manual', 0,
              nullif(v_entry->>'location_id', '')::uuid)
      returning id into v_estoque_id;
      update public.shopping_list_items set estoque_item_id = v_estoque_id where id = v_item.id;
      v_created := v_created + 1;
    end if;

    insert into public.estoque_lotes (item_id, workspace_id, quantity, expiration_date, unit_price, purchased_at)
    values (v_estoque_id, v_list.workspace_id, v_qty, v_item.expiration_date, v_item.unit_price, public.local_today())
    returning id into v_lote;
    insert into public.estoque_movements (item_id, lote_id, workspace_id, created_by, type, quantity, source, notes)
    values (v_estoque_id, v_lote, v_list.workspace_id, auth.uid(), 'in', v_qty, 'manual', 'Lista de compras: ' || v_list.name);
    if nullif(v_entry->>'location_id', '') is not null then
      update public.estoque_items set location_id = coalesce(location_id, (v_entry->>'location_id')::uuid) where id = v_estoque_id;
    end if;
    v_stock := v_stock + 1;
  end loop;

  -- Não comprados
  if p_carry = 'next' then
    update public.shopping_list_items set carry_pending = true where list_id = p_list_id and not checked;
    get diagnostics v_carried = row_count;
  elsif p_carry = 'list' then
    perform public.shopping_list_for_write(p_carry_list_id);
    if (select workspace_id from public.shopping_lists where id = p_carry_list_id) <> v_list.workspace_id then
      raise exception 'Lista de destino de outro espaço';
    end if;
    for r in select * from public.shopping_list_items where list_id = p_list_id and not checked order by position loop
      perform public.shopping_add_item(p_carry_list_id, r.name, r.estoque_item_id, r.quantity, r.unit, r.note, r.category_id, 'carryover', null);
      v_carried := v_carried + 1;
    end loop;
  end if;

  if p_save_template then
    v_template := public.shopping_create_list(v_list.workspace_id, coalesce(nullif(btrim(coalesce(p_template_name, '')), ''), v_list.name),
      v_list.store_id, null, 'copy', p_list_id, false, v_list.budget_id, null, true, null);
  end if;

  update public.shopping_lists set
    status = 'completed',
    completed_at = now(),
    total_paid = (
      select round(sum(unit_price * coalesce(bought_quantity, quantity, 1)), 2)
      from public.shopping_list_items where list_id = p_list_id and checked and unit_price is not null
    )
  where id = p_list_id;

  return jsonb_build_object('stock_entries', v_stock, 'created_items', v_created, 'carried', v_carried, 'template_id', v_template);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões das RPCs (docs/04: nunca anon)
-- ---------------------------------------------------------------------------
revoke all on function public.shopping_add_item(uuid, text, uuid, numeric, text, text, uuid, text, uuid) from public, anon;
revoke all on function public.shopping_suggestions(uuid, uuid) from public, anon;
revoke all on function public.shopping_price_estimates(uuid) from public, anon;
revoke all on function public.shopping_create_list(uuid, text, uuid, text, text, uuid, boolean, uuid, uuid, boolean, uuid) from public, anon;
revoke all on function public.shopping_complete(uuid, jsonb, text, uuid, boolean, text) from public, anon;
grant execute on function public.shopping_add_item(uuid, text, uuid, numeric, text, text, uuid, text, uuid) to authenticated, service_role;
grant execute on function public.shopping_suggestions(uuid, uuid) to authenticated, service_role;
grant execute on function public.shopping_price_estimates(uuid) to authenticated, service_role;
grant execute on function public.shopping_create_list(uuid, text, uuid, text, text, uuid, boolean, uuid, uuid, boolean, uuid) to authenticated, service_role;
grant execute on function public.shopping_complete(uuid, jsonb, text, uuid, boolean, text) to authenticated, service_role;
grant execute on function public.shopping_list_for_write(uuid) to service_role;
