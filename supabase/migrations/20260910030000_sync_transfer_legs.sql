-- Transferência é modelada como 2 linhas em transactions (origem negativa +
-- destino positiva, ligadas por 1 linha em transfers) — mas até agora só o
-- fluxo de edição em TransactionModal.vue mantinha as 2 pernas em sincronia
-- manualmente, e só pra alguns campos (account_id, amount, date,
-- merchant_name, notes). Qualquer outro caminho (excluir, edição rápida de
-- valor, marcar/desmarcar efetivada, adicionar/remover tag) deixava as 2
-- pernas dessincronizadas ou órfãs. Resolve na camada de banco com
-- triggers — assim TODO caminho atual e futuro fica automaticamente seguro,
-- sem precisar caçar cada tela que mexe em transactions/transaction_tags.
--
-- pg_trigger_depth() > 1 é o guard padrão contra recursão infinita: quando
-- o trigger propaga a mudança pra outra perna, esse UPDATE/DELETE aciona o
-- MESMO trigger de novo (na perna parceira) — na segunda vez a profundidade
-- já é 2, então ele só devolve sem propagar de novo.

-- 1) UPDATE de uma perna espelha valor (mantendo o sinal PRÓPRIO de cada
--    perna — não copia o sinal, só a magnitude, pra não inverter origem/
--    destino se algum fluxo salvar valor sem sinal), data, descrição,
--    observações e status de efetivação na outra perna.
create or replace function "public"."sync_transfer_leg_update"() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
declare
  v_partner_id uuid;
begin
  if pg_trigger_depth() > 1 then
    return NEW;
  end if;

  if NEW.type <> 'transfer' then
    return NEW;
  end if;

  select case when t.origin_transaction_id = NEW.id then t.destination_transaction_id else t.origin_transaction_id end
    into v_partner_id
  from public.transfers t
  where t.origin_transaction_id = NEW.id or t.destination_transaction_id = NEW.id
  limit 1;

  if v_partner_id is null then
    return NEW;
  end if;

  update public.transactions
  set
    amount = case when amount >= 0 then abs(NEW.amount) else -abs(NEW.amount) end,
    date = NEW.date,
    merchant_name = NEW.merchant_name,
    notes = NEW.notes,
    done = NEW.done
  where id = v_partner_id
    and (
      amount is distinct from (case when amount >= 0 then abs(NEW.amount) else -abs(NEW.amount) end)
      or date is distinct from NEW.date
      or merchant_name is distinct from NEW.merchant_name
      or notes is distinct from NEW.notes
      or done is distinct from NEW.done
    );

  return NEW;
end;
$$;

drop trigger if exists "trg_sync_transfer_leg_update" on "public"."transactions";
create trigger "trg_sync_transfer_leg_update"
  after update on "public"."transactions"
  for each row
  when (NEW.type = 'transfer')
  execute function "public"."sync_transfer_leg_update"();

-- 2) DELETE de uma perna apaga a outra junto (a linha de transfers já cai
--    sozinha por ON DELETE CASCADE quando qualquer uma das pernas some).
create or replace function "public"."sync_transfer_leg_delete"() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
declare
  v_partner_id uuid;
begin
  if pg_trigger_depth() > 1 then
    return OLD;
  end if;

  if OLD.type <> 'transfer' then
    return OLD;
  end if;

  select case when t.origin_transaction_id = OLD.id then t.destination_transaction_id else t.origin_transaction_id end
    into v_partner_id
  from public.transfers t
  where t.origin_transaction_id = OLD.id or t.destination_transaction_id = OLD.id
  limit 1;

  if v_partner_id is not null then
    delete from public.transactions where id = v_partner_id;
  end if;

  return OLD;
end;
$$;

drop trigger if exists "trg_sync_transfer_leg_delete" on "public"."transactions";
create trigger "trg_sync_transfer_leg_delete"
  before delete on "public"."transactions"
  for each row
  when (OLD.type = 'transfer')
  execute function "public"."sync_transfer_leg_delete"();

-- 3) Tag adicionada/removida de uma perna espelha na outra.
create or replace function "public"."sync_transfer_leg_tags"() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
declare
  v_partner_id uuid;
  v_tx_id uuid;
  v_tag_id uuid;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  if TG_OP = 'DELETE' then
    v_tx_id := OLD.transaction_id;
    v_tag_id := OLD.tag_id;
  else
    v_tx_id := NEW.transaction_id;
    v_tag_id := NEW.tag_id;
  end if;

  select case when t.origin_transaction_id = v_tx_id then t.destination_transaction_id else t.origin_transaction_id end
    into v_partner_id
  from public.transfers t
  where t.origin_transaction_id = v_tx_id or t.destination_transaction_id = v_tx_id
  limit 1;

  if v_partner_id is null then
    return null;
  end if;

  if TG_OP = 'DELETE' then
    delete from public.transaction_tags where transaction_id = v_partner_id and tag_id = v_tag_id;
  else
    insert into public.transaction_tags (transaction_id, tag_id)
    values (v_partner_id, v_tag_id)
    on conflict (transaction_id, tag_id) do nothing;
  end if;

  return null;
end;
$$;

drop trigger if exists "trg_sync_transfer_leg_tags" on "public"."transaction_tags";
create trigger "trg_sync_transfer_leg_tags"
  after insert or delete on "public"."transaction_tags"
  for each row
  execute function "public"."sync_transfer_leg_tags"();
