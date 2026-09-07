-- Transferência agora pode ter Observações — create_transfer ganha p_notes
-- (default null, retrocompatível) e grava em ambas as pontas (origem/destino).
drop function if exists "public"."create_transfer"("p_workspace_id" uuid, "p_origin_account_id" uuid, "p_destination_account_id" uuid, "p_amount" numeric, "p_date" date, "p_description" text);

create or replace function "public"."create_transfer"(
    "p_workspace_id" uuid,
    "p_origin_account_id" uuid,
    "p_destination_account_id" uuid,
    "p_amount" numeric,
    "p_date" date,
    "p_description" text,
    "p_notes" text default null
) returns uuid
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
declare
  v_origin_tx_id uuid;
  v_dest_tx_id uuid;
  v_transfer_id uuid;
begin
  insert into public.transactions (
    workspace_id, account_id, amount, type, date, merchant_name, notes, search_text
  ) values (
    p_workspace_id, p_origin_account_id, (p_amount * -1), 'transfer', p_date, p_description, p_notes,
    'Transferência para ' || p_description
  ) returning id into v_origin_tx_id;

  insert into public.transactions (
    workspace_id, account_id, amount, type, date, merchant_name, notes, search_text
  ) values (
    p_workspace_id, p_destination_account_id, p_amount, 'transfer', p_date, p_description, p_notes,
    'Recebido de ' || p_description
  ) returning id into v_dest_tx_id;

  insert into public.transfers (workspace_id, origin_transaction_id, destination_transaction_id, description)
  values (p_workspace_id, v_origin_tx_id, v_dest_tx_id, p_description)
  returning id into v_transfer_id;

  return v_transfer_id;
end;
$$;
