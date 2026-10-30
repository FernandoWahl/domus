import { supabase } from '@/lib/supabase';

// invoices.total_amount não tem trigger automático — todo insert/edição de
// transação de cartão precisa ajustar manualmente (mesmo padrão de
// create_credit_card_complete/create_installment_transaction_card/seed).
export const adjustInvoiceTotal = async (invoiceId: string | null, delta: number) => {
    if (!invoiceId || !delta) return;
    const { data: invoiceRow, error: readErr } = await supabase
        .from('invoices')
        .select('total_amount')
        .eq('id', invoiceId)
        .single();
    if (readErr) throw readErr;
    const { error: updErr } = await supabase
        .from('invoices')
        .update({ total_amount: Number(invoiceRow.total_amount) + delta })
        .eq('id', invoiceId);
    if (updErr) throw updErr;
};
