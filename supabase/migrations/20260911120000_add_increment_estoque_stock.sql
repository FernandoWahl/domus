-- Botão de acesso rápido "+" na listagem de itens — soma no lote que vence
-- primeiro (mesmo critério de ordenação do FIFO de register_estoque_consumption,
-- só que em vez de descontar, incrementa); se o item ainda não tem nenhum
-- lote, cria um novo (sem validade, já que não dá pra adivinhar).
-- O botão "-" reusa register_estoque_consumption, que já faz exatamente esse
-- FIFO na direção contrária.
create or replace function "public"."increment_estoque_stock"(
  "p_item_id" uuid, "p_quantity" numeric default 1, "p_source" text default 'manual'
) returns void
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_workspace_id uuid;
  v_lote_id uuid;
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

  select id into v_lote_id
    from public.estoque_lotes
    where item_id = p_item_id
    order by expiration_date asc nulls last, created_at asc
    limit 1
    for update;

  if v_lote_id is null then
    insert into public.estoque_lotes (item_id, workspace_id, quantity, expiration_date)
    values (p_item_id, v_workspace_id, p_quantity, null)
    returning id into v_lote_id;
  else
    update public.estoque_lotes set quantity = quantity + p_quantity where id = v_lote_id;
  end if;

  insert into public.estoque_movements (item_id, lote_id, workspace_id, type, quantity, source)
  values (p_item_id, v_lote_id, v_workspace_id, 'in', p_quantity, p_source);
end;
$$;
