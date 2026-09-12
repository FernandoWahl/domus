-- Módulo Estoque — fatia 2: RPCs de saldo, consumo (FIFO) e avisos.
-- Mesmo padrão dos demais RPCs desta sessão: security definer, search_path
-- fixo, checagem manual de is_workspace_member (bypass p/ service_role, que
-- o Cato usa) já que security definer ignora RLS.

-- Saldo atual de um item (soma dos lotes)
create or replace function "public"."get_estoque_item_balance"("p_item_id" uuid) returns numeric
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_workspace_id uuid;
  v_balance numeric;
begin
  select workspace_id into v_workspace_id from public.estoque_items where id = p_item_id;
  if v_workspace_id is null then
    raise exception 'Item não encontrado';
  end if;
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(v_workspace_id) then
    raise exception 'Access denied';
  end if;

  select coalesce(sum(quantity), 0) into v_balance from public.estoque_lotes where item_id = p_item_id;
  return v_balance;
end;
$$;

-- Lotes vencendo em até p_days_ahead dias (ou já vencidos), quantity > 0.
-- Consumida pela tela Avisos, pelo cron de notificações e por get_estoque_status.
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
  select l.id, i.id, i.name, i.brand, l.quantity, l.expiration_date, (l.expiration_date - current_date)::int
  from public.estoque_lotes l
  join public.estoque_items i on i.id = l.item_id
  where l.workspace_id = p_workspace_id
    and l.quantity > 0
    and l.expiration_date is not null
    and l.expiration_date <= current_date + (p_days_ahead || ' days')::interval
  order by l.expiration_date asc;
end;
$$;

-- Itens cuja soma de lotes ficou abaixo do min_quantity configurado.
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
  select i.id, i.name, i.brand, coalesce(sum(l.quantity), 0) as current_quantity, i.min_quantity
  from public.estoque_items i
  left join public.estoque_lotes l on l.item_id = i.id
  where i.workspace_id = p_workspace_id and i.min_quantity > 0
  group by i.id, i.name, i.brand, i.min_quantity
  having coalesce(sum(l.quantity), 0) < i.min_quantity;
end;
$$;

-- Wrapper json { expiring_items, low_stock_items } — mesmo espírito de
-- get_budget_status, pensado pro contexto estático do Cato.
create or replace function "public"."get_estoque_status"("filter_workspace_id" uuid) returns json
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_expiring json;
  v_low_stock json;
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(filter_workspace_id) then
    raise exception 'Access denied';
  end if;

  select coalesce(json_agg(t), '[]'::json) into v_expiring from public.get_expiring_items(filter_workspace_id, 7) t;
  select coalesce(json_agg(t), '[]'::json) into v_low_stock from public.get_low_stock_items(filter_workspace_id) t;

  return json_build_object('expiring_items', v_expiring, 'low_stock_items', v_low_stock);
end;
$$;

-- Baixa de estoque — consome lote com validade mais próxima primeiro (FIFO).
-- Grava 1 linha em estoque_movements POR LOTE tocado (não uma agregada),
-- preservando auditoria exata de qual lote foi baixado quando o consumo
-- cruza mais de um lote. Estoque insuficiente aborta a função inteira —
-- nenhuma linha de estoque_lotes/estoque_movements fica meio-atualizada.
create or replace function "public"."register_estoque_consumption"(
  "p_item_id" uuid, "p_quantity" numeric, "p_source" text default 'manual', "p_notes" text default null
) returns void
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_workspace_id uuid;
  v_remaining numeric;
  v_take numeric;
  lote record;
begin
  select workspace_id into v_workspace_id from public.estoque_items where id = p_item_id;
  if v_workspace_id is null then
    raise exception 'Item não encontrado';
  end if;
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(v_workspace_id) then
    raise exception 'Access denied';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantidade precisa ser maior que zero';
  end if;
  if p_source not in ('manual', 'ia', 'scan') then
    raise exception 'Source inválido';
  end if;

  v_remaining := p_quantity;

  for lote in
    select * from public.estoque_lotes
    where item_id = p_item_id and quantity > 0
    order by expiration_date asc nulls last, created_at asc
    for update
  loop
    exit when v_remaining <= 0;
    v_take := least(lote.quantity, v_remaining);

    update public.estoque_lotes set quantity = quantity - v_take where id = lote.id;

    insert into public.estoque_movements (item_id, lote_id, workspace_id, type, quantity, source, notes)
    values (p_item_id, lote.id, v_workspace_id, 'out', v_take, p_source, p_notes);

    v_remaining := v_remaining - v_take;
  end loop;

  if v_remaining > 0 then
    raise exception 'Estoque insuficiente';
  end if;
end;
$$;

-- Cria/atualiza item + opcionalmente já insere o lote inicial + movimento
-- 'in' — usado pelo ItemModal (cadastro em 1 passo só).
create or replace function "public"."upsert_estoque_item_with_lote"(
  "p_item_id" uuid,
  "p_workspace_id" uuid,
  "p_name" text,
  "p_brand" text,
  "p_ean" text,
  "p_unit" text,
  "p_category_id" uuid,
  "p_product_catalog_id" uuid,
  "p_source" text,
  "p_min_quantity" numeric,
  "p_notes" text,
  "p_image_path" text,
  "p_initial_quantity" numeric default null,
  "p_expiration_date" date default null
) returns uuid
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_item_id uuid;
  v_lote_id uuid;
begin
  if (select auth.role()) <> 'service_role' and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  if p_item_id is null then
    insert into public.estoque_items (
      workspace_id, created_by, name, brand, ean, unit, category_id,
      product_catalog_id, source, image_path, min_quantity, notes
    ) values (
      p_workspace_id, (select auth.uid()), p_name, p_brand, p_ean, p_unit, p_category_id,
      p_product_catalog_id, coalesce(p_source, 'manual'), p_image_path, coalesce(p_min_quantity, 0), p_notes
    ) returning id into v_item_id;
  else
    update public.estoque_items set
      name = p_name, brand = p_brand, ean = p_ean, unit = p_unit, category_id = p_category_id,
      product_catalog_id = p_product_catalog_id, image_path = p_image_path,
      min_quantity = coalesce(p_min_quantity, 0), notes = p_notes
    where id = p_item_id and workspace_id = p_workspace_id
    returning id into v_item_id;

    if v_item_id is null then
      raise exception 'Item não encontrado';
    end if;
  end if;

  if p_initial_quantity is not null and p_initial_quantity > 0 then
    insert into public.estoque_lotes (item_id, workspace_id, quantity, expiration_date)
    values (v_item_id, p_workspace_id, p_initial_quantity, p_expiration_date)
    returning id into v_lote_id;

    insert into public.estoque_movements (item_id, lote_id, workspace_id, type, quantity, source)
    values (v_item_id, v_lote_id, p_workspace_id, 'in', p_initial_quantity, coalesce(p_source, 'manual'));
  end if;

  return v_item_id;
end;
$$;
