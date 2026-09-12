-- register_estoque_consumption gravava o movimento DEPOIS de atualizar a
-- quantidade do lote. Isso quebrou assim que o trigger
-- trg_delete_zero_quantity_lote (20260911130000) passou a apagar o lote na
-- hora que a quantidade zera — o insert em estoque_movements seguinte
-- violava a FK (lote_id apontando pra uma linha que não existe mais).
-- Fix: grava o movimento ANTES de atualizar/zerar o lote (mesma assinatura,
-- CREATE OR REPLACE simples).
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

    insert into public.estoque_movements (item_id, lote_id, workspace_id, type, quantity, source, notes)
    values (p_item_id, lote.id, v_workspace_id, 'out', v_take, p_source, p_notes);

    update public.estoque_lotes set quantity = quantity - v_take where id = lote.id;

    v_remaining := v_remaining - v_take;
  end loop;

  if v_remaining > 0 then
    raise exception 'Estoque insuficiente';
  end if;
end;
$$;
