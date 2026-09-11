-- create_transfer() nunca recebia o status de efetivação — as 2 pernas
-- sempre nasciam com o default da coluna (done=false / "Pendente"),
-- ignorando o toggle "Efetivada" do formulário na criação de transferência
-- nova (receita/despesa já passava done= corretamente, só transferência
-- não).
--
-- Adicionar um parâmetro novo cria uma SEGUNDA função (overload) em vez de
-- substituir a antiga — precisa derrubar a assinatura de 7 parâmetros
-- explicitamente, senão o PostgREST fica com 2 candidatas e recusa a
-- chamada (PGRST203, "Could not choose the best candidate function").
drop function if exists "public"."create_transfer"(uuid, uuid, uuid, numeric, date, text, text);

create or replace function "public"."create_transfer"(
    "p_workspace_id" uuid,
    "p_origin_account_id" uuid,
    "p_destination_account_id" uuid,
    "p_amount" numeric,
    "p_date" date,
    "p_description" text,
    "p_notes" text default null,
    "p_done" boolean default true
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
    workspace_id, account_id, amount, type, date, merchant_name, notes, search_text, done
  ) values (
    p_workspace_id, p_origin_account_id, (p_amount * -1), 'transfer', p_date, p_description, p_notes,
    'Transferência para ' || p_description, p_done
  ) returning id into v_origin_tx_id;

  insert into public.transactions (
    workspace_id, account_id, amount, type, date, merchant_name, notes, search_text, done
  ) values (
    p_workspace_id, p_destination_account_id, p_amount, 'transfer', p_date, p_description, p_notes,
    'Recebido de ' || p_description, p_done
  ) returning id into v_dest_tx_id;

  insert into public.transfers (workspace_id, origin_transaction_id, destination_transaction_id, description)
  values (p_workspace_id, v_origin_tx_id, v_dest_tx_id, p_description)
  returning id into v_transfer_id;

  return v_transfer_id;
end;
$$;
