-- Preço por unidade (opcional) no lote + histórico de preço por item.
--
-- O preço não pode morar só em estoque_lotes: trg_delete_zero_quantity_lote
-- (20260911130000) apaga o lote quando a quantidade zera, e o histórico iria
-- junto. Então o lote guarda o preço "vivo" e um trigger espelha cada lote
-- com preço em estoque_price_history — que sobrevive ao delete do lote
-- (lote_id ON DELETE SET NULL, mesmo padrão de estoque_movements).

alter table "public"."estoque_lotes"
  add column "unit_price" numeric(12,2),
  add constraint "estoque_lotes_unit_price_check" check (unit_price is null or unit_price > 0);

create table "public"."estoque_price_history" (
    "id" uuid default gen_random_uuid() not null,
    "item_id" uuid not null references "public"."estoque_items"("id") on delete cascade,
    "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
    "lote_id" uuid references "public"."estoque_lotes"("id") on delete set null,
    "unit_price" numeric(12,2) not null,
    "purchased_at" date not null,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "estoque_price_history_lote_id_key" unique ("lote_id"),
    constraint "estoque_price_history_unit_price_check" check (unit_price > 0)
);
create index "idx_estoque_price_history_item_date" on "public"."estoque_price_history" using btree ("item_id", "purchased_at" desc);
create index "idx_estoque_price_history_workspace_id" on "public"."estoque_price_history" using btree ("workspace_id");

alter table "public"."estoque_price_history" enable row level security;
create policy "estoque_price_history_workspace_access" on "public"."estoque_price_history" for all
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

-- Espelha o preço do lote no histórico. Garantia no nível do banco (web,
-- app nativo e futuros caminhos de escrita passam por aqui sem repetir lógica).
create or replace function "public"."sync_lote_price_history"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  if NEW.unit_price is null then
    delete from public.estoque_price_history where lote_id = NEW.id;
    return NEW;
  end if;

  insert into public.estoque_price_history (item_id, workspace_id, lote_id, unit_price, purchased_at)
  values (NEW.item_id, NEW.workspace_id, NEW.id, NEW.unit_price, coalesce(NEW.purchased_at, NEW.created_at::date, current_date))
  on conflict (lote_id) do update
    set unit_price = excluded.unit_price,
        purchased_at = excluded.purchased_at;
  return NEW;
end;
$$;

create trigger "trg_sync_lote_price_history"
  after insert or update of unit_price, purchased_at on "public"."estoque_lotes"
  for each row execute function "public"."sync_lote_price_history"();

-- Estatísticas de preço por item. "Atual" = compra mais recente dos últimos
-- 90 dias (null se não houver); mediana/menor/maior consideram todo o histórico.
create or replace function "public"."get_estoque_price_stats"("p_workspace_id" uuid, "p_item_id" uuid default null)
returns table(
  "item_id" uuid,
  "current_price" numeric,
  "current_price_date" date,
  "median_price" numeric,
  "min_price" numeric,
  "min_price_date" date,
  "max_price" numeric,
  "max_price_date" date,
  "samples" int
)
    language plpgsql stable security definer
    set search_path to 'public'
    as $$
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  with h as (
    select ph.item_id, ph.unit_price, ph.purchased_at, ph.created_at
    from public.estoque_price_history ph
    where ph.workspace_id = p_workspace_id
      and (p_item_id is null or ph.item_id = p_item_id)
  ),
  agg as (
    select h.item_id,
           round(percentile_cont(0.5) within group (order by h.unit_price)::numeric, 2) as median_price,
           count(*)::int as samples
    from h group by h.item_id
  ),
  cur as (
    select distinct on (h.item_id) h.item_id, h.unit_price, h.purchased_at
    from h
    where h.purchased_at >= current_date - 90
    order by h.item_id, h.purchased_at desc, h.created_at desc
  ),
  lo as (
    select distinct on (h.item_id) h.item_id, h.unit_price, h.purchased_at
    from h order by h.item_id, h.unit_price asc, h.purchased_at desc
  ),
  hi as (
    select distinct on (h.item_id) h.item_id, h.unit_price, h.purchased_at
    from h order by h.item_id, h.unit_price desc, h.purchased_at desc
  )
  select agg.item_id,
         cur.unit_price, cur.purchased_at,
         agg.median_price,
         lo.unit_price, lo.purchased_at,
         hi.unit_price, hi.purchased_at,
         agg.samples
  from agg
  join lo on lo.item_id = agg.item_id
  join hi on hi.item_id = agg.item_id
  left join cur on cur.item_id = agg.item_id;
end;
$$;
