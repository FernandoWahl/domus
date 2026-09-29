import { supabase } from '@/lib/supabase';

// Fatura "atual" de um cartão = a que recebe uma compra feita hoje, pela
// regra de fechamento do cartão (compute_invoice_period_for_card). A fatura
// leva o nome do mês em que vence: cartão que fecha dia 3 e vence dia 13, em
// 29/09 a atual é outubro — não o mês do calendário.
export interface InvoicePeriod {
  month: number;
  year: number;
}

export async function currentInvoicePeriod(cardId: string): Promise<InvoicePeriod | null> {
  const today = new Date().toLocaleDateString('sv-SE');
  const { data, error } = await supabase.rpc('compute_invoice_period_for_card', { p_card_id: cardId, p_date: today });
  if (error) {
    console.error('Erro ao calcular a fatura atual do cartão:', error.message);
    return null;
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.out_month || !row?.out_year) return null;
  return { month: Number(row.out_month), year: Number(row.out_year) };
}

export const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export const invoicePeriodLabel = (p: InvoicePeriod | null) => (p ? `${MONTH_NAMES[p.month - 1]} ${p.year}` : null);

export { invoicePeriodForDate, type PeriodCard } from './invoicePeriodRule';
