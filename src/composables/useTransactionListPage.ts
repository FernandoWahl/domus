// Comportamentos comuns das listas de lançamentos (Transactions.vue: receitas,
// despesas e transferências; Statement.vue: extrato). Cada tela mantém a sua
// busca e o seu layout; o que é igual nas duas fica aqui.
import { ref, watch, type Ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useRoute } from 'vue-router';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';

/* eslint-disable @typescript-eslint/no-explicit-any -- linhas de transação vêm do Supabase sem tipo gerado */

type ListHooks = {
  // Volta a URL para a lista (fecha o detalhe aberto pela rota).
  closeToList: () => void;
  // Recarrega a lista depois de gravar.
  refresh: () => unknown;
};

// Excluir, duplicar e trocar o valor de um lançamento pela linha da lista.
export function useTransactionRowActions({ closeToList, refresh }: ListHooks) {
  const toast = useToast();

  const deleteModal = ref<{ show: boolean; loading: boolean; transaction: any }>({ show: false, loading: false, transaction: null });
  // Transação de série: escolhe o escopo (só esta / esta e as próximas).
  const recurrenceDelete = ref<any | null>(null);

  const handleDelete = (tx: any) => {
    closeToList();
    if (tx.recurrence_id) {
      recurrenceDelete.value = tx;
      return;
    }
    deleteModal.value = { show: true, loading: false, transaction: tx };
  };

  const closeDeleteModal = () => {
    deleteModal.value.show = false;
  };

  const confirmDeleteTransaction = async () => {
    const tx = deleteModal.value.transaction;
    if (!tx) return;
    deleteModal.value.loading = true;
    try {
      const { error } = await supabase.from('transactions').delete().eq('id', tx.id);
      if (error) throw error;

      // total_amount da fatura não é recalculado por trigger nenhum — cada
      // lugar que grava/apaga transação ajusta manualmente (mesmo padrão do
      // delete_transaction do Cato, cato-core.ts).
      if (tx.invoice_id) {
        const signedAmount = tx.type === 'expense' ? -Number(tx.amount) : Number(tx.amount);
        const { data: inv } = await supabase.from('invoices').select('total_amount').eq('id', tx.invoice_id).single();
        if (inv) await supabase.from('invoices').update({ total_amount: Number(inv.total_amount) + signedAmount }).eq('id', tx.invoice_id);
      }

      toast.success('Transação excluída com sucesso!');
      deleteModal.value.show = false;
      refresh();
    } catch (err: any) {
      const msg = err?.code === '23503'
        ? 'Não é possível excluir: esta transação está vinculada a outro registro (ex: saldo inicial de uma conta).'
        : (err?.message || 'Erro ao excluir transação.');
      toast.error(msg);
    } finally {
      deleteModal.value.loading = false;
    }
  };

  const duplicateModal = ref<{ show: boolean; loading: boolean; transaction: any }>({ show: false, loading: false, transaction: null });

  const openDuplicateModal = (tx: any) => {
    closeToList();
    if (tx.type === 'transfer') {
      toast.warning('Duplicar transferências não é suportado.');
      return;
    }
    duplicateModal.value = { show: true, loading: false, transaction: tx };
  };

  const closeDuplicateModal = () => {
    duplicateModal.value.show = false;
  };

  const confirmDuplicateTransaction = async () => {
    const tx = duplicateModal.value.transaction;
    if (!tx) return;
    duplicateModal.value.loading = true;
    try {
      let invoiceId: string | null = null;
      if (tx.credit_card_id) {
        const { data, error: invErr } = await supabase.rpc('get_or_create_invoice_for_card', {
          p_card_id: tx.credit_card_id,
          p_date: tx.date,
        });
        if (invErr) throw invErr;
        invoiceId = data;
      }
      const { error } = await supabase.from('transactions').insert({
        workspace_id: tx.workspace_id,
        account_id: tx.account_id,
        credit_card_id: tx.credit_card_id,
        category_id: tx.category_id,
        amount: tx.amount,
        type: tx.type,
        date: tx.date,
        merchant_name: tx.merchant_name,
        notes: tx.notes,
        fees: tx.fees || 0,
        invoice_id: invoiceId,
        done: false,
      });
      if (error) throw error;
      toast.success('Transação duplicada com sucesso!');
      duplicateModal.value.show = false;
      refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao duplicar transação.');
    } finally {
      duplicateModal.value.loading = false;
    }
  };

  const showValueCalculator = ref(false);
  const valueCalculatorTransaction = ref<any>(null);

  const handleChangeValue = (tx: any) => {
    closeToList();
    valueCalculatorTransaction.value = tx;
    showValueCalculator.value = true;
  };

  const closeValueCalculator = () => {
    showValueCalculator.value = false;
    valueCalculatorTransaction.value = null;
  };

  const confirmValueChange = async (value: number) => {
    const tx = valueCalculatorTransaction.value;
    if (!tx) return;
    try {
      // Transferência guarda sinal (origem negativa/destino positiva) — a
      // calculadora só devolve magnitude, então preserva o sinal que já tinha.
      const amount = tx.type === 'transfer' ? Math.abs(value) * Math.sign(tx.amount || 1) : value;
      const { error } = await supabase.from('transactions').update({ amount }).eq('id', tx.id);
      if (error) throw error;
      toast.success('Valor atualizado com sucesso!');
      closeValueCalculator();
      refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao atualizar valor.');
    }
  };

  return {
    deleteModal, recurrenceDelete, handleDelete, closeDeleteModal, confirmDeleteTransaction,
    duplicateModal, openDuplicateModal, closeDuplicateModal, confirmDuplicateTransaction,
    showValueCalculator, valueCalculatorTransaction, handleChangeValue, closeValueCalculator, confirmValueChange,
  };
}

// IA em lote: categorizar pendentes e sugerir tags.
export function usePendingAiActions(refresh: () => unknown) {
  const toast = useToast();
  const { currentWorkspace } = storeToRefs(useWorkspaceStore());
  const categorizingPending = ref(false);
  const suggestingTagsPending = ref(false);

  const handleCategorizePending = async () => {
    if (!currentWorkspace.value) return;
    categorizingPending.value = true;
    try {
      const r = await callEdgeFunction<{ processed: number; categorized: number; byRules?: number; remaining: number }>(
        'categorize-pending-transactions',
        { workspaceId: currentWorkspace.value.id },
      );
      toast.success(`${r.byRules ? `${r.byRules} por regras. ` : ''}${r.categorized} de ${r.processed} transações categorizadas por IA.${r.remaining ? ` ${r.remaining} ainda pendentes.` : ''}`);
      await refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao categorizar pendentes.');
    } finally {
      categorizingPending.value = false;
    }
  };

  const handleSuggestTagsPending = async () => {
    if (!currentWorkspace.value) return;
    suggestingTagsPending.value = true;
    try {
      const r = await callEdgeFunction<{ processed: number; tagged: number; remaining: number }>(
        'suggest-tags-pending-transactions',
        { workspaceId: currentWorkspace.value.id },
      );
      toast.success(`${r.tagged} de ${r.processed} transações receberam tags por IA.${r.remaining ? ` ${r.remaining} ainda pendentes.` : ''}`);
      await refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao sugerir tags.');
    } finally {
      suggestingTagsPending.value = false;
    }
  };

  return { categorizingPending, suggestingTagsPending, handleCategorizePending, handleSuggestTagsPending };
}

// ?tag=Nome (ou várias) na URL seleciona as tags e abre os filtros nelas.
export function useTagQueryFilter(options: {
  tags: Ref<{ id: string; name: string }[]>;
  selectedTags: Ref<string[]>;
  onApplied: () => void;
}) {
  const route = useRoute();
  const toast = useToast();
  const lastProcessedTag = ref<string | null>(null);

  watch([() => route.query.tag, options.tags], ([newTagQuery, currentTags]) => {
    const newQueryStr = newTagQuery ? (Array.isArray(newTagQuery) ? newTagQuery.join(',') : String(newTagQuery)) : null;

    if (!newTagQuery) {
      lastProcessedTag.value = null;
      return;
    }
    // Mesma URL já tratada (ex.: troca de mês): não reaplica.
    if (!currentTags.length || newQueryStr === lastProcessedTag.value) return;

    const tagNames = Array.isArray(newTagQuery) ? newTagQuery : [newTagQuery];
    const newSelectedIds: string[] = [];
    const missingTags: string[] = [];
    tagNames.forEach((name) => {
      if (typeof name !== 'string') return;
      const foundTag = currentTags.find((t) => t.name.toLowerCase() === name.toLowerCase());
      if (foundTag) newSelectedIds.push(foundTag.id);
      else missingTags.push(name);
    });

    if (missingTags.length > 0) {
      toast.warning(`As seguintes tags não foram encontradas: ${missingTags.join(', ')}`);
    }

    // Compara cópias ordenadas, sem reordenar a seleção atual da tela.
    const sameIds = (a: string[], b: string[]) => {
      const sorted = (ids: string[]) => [...ids].sort((x, y) => x.localeCompare(y));
      return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
    };
    if (newSelectedIds.length > 0 && !sameIds(newSelectedIds, options.selectedTags.value)) {
      options.selectedTags.value = newSelectedIds;
      options.onApplied();
    }
    lastProcessedTag.value = newQueryStr;
  }, { immediate: true });
}

// Abre o detalhe (/:id) ou a edição (/:id/edit) conforme a rota, depois que a
// lista carrega. Só fecha sozinho o modal de edição que a própria rota abriu:
// modais abertos por botão ("Novo", "Despesa de cartão") não fecham quando a
// lista recarrega.
export function useRouteDrivenModals(options: {
  transactionId: () => string | undefined;
  enabled?: () => boolean;
  transactions: Ref<any[]>;
  selectedTransaction: Ref<any>;
  isDetailsModalOpen: Ref<boolean>;
  editingTransaction: Ref<any>;
  showTransactionModal: Ref<boolean>;
}) {
  const route = useRoute();
  let modalOpenedByRoute = false;

  const sync = () => {
    if (options.enabled && !options.enabled()) return;
    const id = options.transactionId();
    if (!id) {
      options.isDetailsModalOpen.value = false;
      if (modalOpenedByRoute) {
        modalOpenedByRoute = false;
        options.showTransactionModal.value = false;
        options.editingTransaction.value = null;
      }
      return;
    }
    const tx = options.transactions.value.find((t: any) => t.id === id);
    if (!tx) return;
    if (route.path.endsWith('/edit')) {
      options.isDetailsModalOpen.value = false;
      options.selectedTransaction.value = null;
      options.editingTransaction.value = tx;
      modalOpenedByRoute = true;
      options.showTransactionModal.value = true;
    } else {
      options.selectedTransaction.value = tx;
      options.isDetailsModalOpen.value = true;
      modalOpenedByRoute = false;
      options.showTransactionModal.value = false;
    }
  };

  watch(options.transactions, sync);
  watch(() => [options.transactionId(), route.path], sync, { immediate: true });

  // O modal foi fechado ou salvo pela tela: deixa de ser "da rota".
  const forgetRouteModal = () => {
    modalOpenedByRoute = false;
  };

  return { forgetRouteModal };
}
