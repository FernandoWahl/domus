// Abre o TransactionDetailsModal a partir só do id. As listas dos modais de
// orçamento, categoria, tag e assinatura têm colunas planas; o detalhe precisa
// dos relacionamentos (categoria, conta, cartão, fatura, tags), então busca a
// transação completa sob demanda, quando a pessoa clica.
import { ref } from 'vue';
import { supabase } from '@/lib/supabase';

export function useTransactionDetailLoader(onError: (message: string) => void) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- linha do Supabase sem tipo gerado
  const selectedTransactionDetail = ref<any>(null);
  const showTransactionDetail = ref(false);

  const openTransactionDetail = async (txId: string) => {
    showTransactionDetail.value = true;
    selectedTransactionDetail.value = null;
    const { data, error } = await supabase
      .from('transactions')
      .select(`
        *,
        categories:category_resolved(id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (id, name),
        credit_cards (id, name, brand, last_4_digits),
        invoices (id, month, year, status),
        transaction_tags (
          tags (id, name, color)
        )
      `)
      .eq('id', txId)
      .single();
    if (error) {
      console.error('Erro ao buscar detalhes da transação:', error);
      onError('Erro ao carregar detalhes da transação.');
      showTransactionDetail.value = false;
      return;
    }
    selectedTransactionDetail.value = data;
  };

  return { selectedTransactionDetail, showTransactionDetail, openTransactionDetail };
}
