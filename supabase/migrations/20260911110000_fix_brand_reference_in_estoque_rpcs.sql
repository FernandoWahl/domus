-- get_expiring_items/get_low_stock_items ainda referenciavam
-- estoque_items.brand (coluna texto), removida em 20260911080000 quando
-- marca virou cadastro próprio (brand_id + estoque_brands). Quebrava com
-- "column i.brand does not exist" assim que qualquer consumidor chamava
-- essas RPCs (tela de itens, notificações, contexto do Cato). Mesma
-- assinatura de retorno (coluna "brand" continua existindo, só que agora
-- vem do join com estoque_brands) — CREATE OR REPLACE simples, sem overload.
create or replace function "public"."get_expiring_items"("p_workspace_id" uuid, "p_days_ahead" int default 7)
returns table("lote_id" uuid, "item_id" uuid, "item_name" text, "brand" text, "quantity" numeric, "expiration_date" date, "days_until" int)
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  select l.id, i.id, i.name, b.name, l.quantity, l.expiration_date, (l.expiration_date - current_date)::int
  from public.estoque_lotes l
  join public.estoque_items i on i.id = l.item_id
  left join public.estoque_brands b on b.id = i.brand_id
  where l.workspace_id = p_workspace_id
    and l.quantity > 0
    and l.expiration_date is not null
    and l.expiration_date <= current_date + (p_days_ahead || ' days')::interval
  order by l.expiration_date asc;
end;
$$;

create or replace function "public"."get_low_stock_items"("p_workspace_id" uuid)
returns table("item_id" uuid, "item_name" text, "brand" text, "current_quantity" numeric, "min_quantity" numeric)
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  return query
  select i.id, i.name, b.name, coalesce(sum(l.quantity), 0) as current_quantity, i.min_quantity
  from public.estoque_items i
  left join public.estoque_lotes l on l.item_id = i.id
  left join public.estoque_brands b on b.id = i.brand_id
  where i.workspace_id = p_workspace_id and i.min_quantity > 0
  group by i.id, i.name, b.name, i.min_quantity
  having coalesce(sum(l.quantity), 0) < i.min_quantity;
end;
$$;
