-- Adiciona p_unit_price ao upsert_estoque_item_with_lote: o lote inicial já
-- nasce com preço, na mesma transação da criação do item (antes o Cato fazia
-- um update separado depois da RPC, sem atomicidade). CREATE OR REPLACE não
-- troca assinatura de função (parâmetro novo = overload novo) — precisa
-- dropar a assinatura antiga antes. Parâmetro com default null: chamadas
-- existentes (web, app) seguem funcionando sem mudança.
drop function if exists "public"."upsert_estoque_item_with_lote"(
  uuid, uuid, text, uuid, text, text, uuid, uuid, text, numeric, text, text, numeric, date, uuid
);

create or replace function "public"."upsert_estoque_item_with_lote"(
  "p_item_id" uuid,
  "p_workspace_id" uuid,
  "p_name" text,
  "p_brand_id" uuid,
  "p_ean" text,
  "p_unit" text,
  "p_category_id" uuid,
  "p_product_catalog_id" uuid,
  "p_source" text,
  "p_min_quantity" numeric,
  "p_notes" text,
  "p_image_path" text,
  "p_initial_quantity" numeric default null,
  "p_expiration_date" date default null,
  "p_location_id" uuid default null,
  "p_unit_price" numeric default null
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
      workspace_id, created_by, name, brand_id, ean, unit, category_id,
      product_catalog_id, source, image_path, min_quantity, notes, location_id
    ) values (
      p_workspace_id, (select auth.uid()), p_name, p_brand_id, p_ean, p_unit, p_category_id,
      p_product_catalog_id, coalesce(p_source, 'manual'), p_image_path, coalesce(p_min_quantity, 0), p_notes, p_location_id
    ) returning id into v_item_id;
  else
    update public.estoque_items set
      name = p_name, brand_id = p_brand_id, ean = p_ean, unit = p_unit, category_id = p_category_id,
      product_catalog_id = p_product_catalog_id, image_path = p_image_path,
      min_quantity = coalesce(p_min_quantity, 0), notes = p_notes, location_id = p_location_id
    where id = p_item_id and workspace_id = p_workspace_id
    returning id into v_item_id;

    if v_item_id is null then
      raise exception 'Item não encontrado';
    end if;
  end if;

  if p_initial_quantity is not null and p_initial_quantity > 0 then
    -- Preço <= 0 vira null: mesmo contrato do check estoque_lotes_unit_price_check
    -- (preço ausente ou positivo), sem estourar o insert por um 0 vindo da UI.
    insert into public.estoque_lotes (item_id, workspace_id, quantity, expiration_date, unit_price)
    values (
      v_item_id, p_workspace_id, p_initial_quantity, p_expiration_date,
      case when p_unit_price > 0 then p_unit_price else null end
    )
    returning id into v_lote_id;

    insert into public.estoque_movements (item_id, lote_id, workspace_id, type, quantity, source)
    values (
      v_item_id, v_lote_id, p_workspace_id, 'in', p_initial_quantity,
      case when p_source in ('manual', 'ia', 'scan') then p_source else 'manual' end
    );
  end if;

  return v_item_id;
end;
$$;
