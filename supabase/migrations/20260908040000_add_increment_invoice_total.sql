-- Helper pra incrementar invoices.total_amount atomicamente. total_amount não
-- tem trigger nenhuma mantendo ele (só é atualizado manualmente por quem
-- insere a transação, ver create_credit_card_complete na migration inicial)
-- — usado por supabase/functions/pluggy-sync ao importar despesas de cartão
-- de crédito, pra não precisar de um read-then-write sem atomicidade a partir
-- da edge function.
create or replace function "public"."increment_invoice_total"("p_invoice_id" uuid, "p_amount" numeric) returns void
    language sql security definer
    set search_path to 'public'
    as $$
  update invoices set total_amount = total_amount + p_amount where id = p_invoice_id;
$$;
