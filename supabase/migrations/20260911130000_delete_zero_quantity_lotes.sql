-- Lote que zera (via consumo FIFO, edição manual, o que for) deixa de fazer
-- sentido existir como registro — remove sozinho. Trigger em vez de checar
-- isso em cada call site (register_estoque_consumption, LoteModal, futuros
-- caminhos) — mesma lição já aplicada em sync_transfer_legs: garantia real
-- só existe no nível do banco. estoque_movements.lote_id já é ON DELETE SET
-- NULL, então o histórico de consumo desse lote não se perde, só desvincula.
create or replace function "public"."delete_zero_quantity_lote"() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
begin
  if NEW.quantity <= 0 then
    delete from public.estoque_lotes where id = NEW.id;
  end if;
  return NEW;
end;
$$;

create trigger "trg_delete_zero_quantity_lote"
  after update of quantity on "public"."estoque_lotes"
  for each row when (NEW.quantity <= 0)
  execute function "public"."delete_zero_quantity_lote"();
