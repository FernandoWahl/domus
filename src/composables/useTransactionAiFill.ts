import { ref } from 'vue';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import type { SuggestedTag, TransactionAiFillResult } from '@/utils/transactionAiFill';

// Botão "Preencher com IA" dos modais de transação (conta e cartão): a partir
// da descrição, sugere categoria (suggest-transaction-category) e tags
// (suggest-transaction-tags — pode criar até 2 tags novas) em paralelo. Uma
// falhar não descarta a outra; só lança se as duas falharem.

export interface TransactionAiFillInput {
  workspaceId: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  notes?: string;
}

export { AI_FILL_MIN_DESCRIPTION, canAiFill, describeAiFill, mergeTagIds, type SuggestedTag, type TransactionAiFillResult } from '@/utils/transactionAiFill';

export function useTransactionAiFill() {
  const aiFilling = ref(false);

  const suggest = async (input: TransactionAiFillInput): Promise<TransactionAiFillResult> => {
    aiFilling.value = true;
    try {
      const body = { ...input, description: input.description.trim(), notes: input.notes ?? '' };
      const [category, tags] = await Promise.allSettled([
        callEdgeFunction<{ categoryId: string | null; categoryName: string | null }>('suggest-transaction-category', body),
        callEdgeFunction<{ tags: SuggestedTag[] }>('suggest-transaction-tags', body),
      ]);
      if (category.status === 'rejected' && tags.status === 'rejected') throw category.reason;
      if (category.status === 'rejected') console.error('Sugestão de categoria falhou:', category.reason);
      if (tags.status === 'rejected') console.error('Sugestão de tags falhou:', tags.reason);
      return {
        categoryId: category.status === 'fulfilled' ? category.value.categoryId : null,
        categoryName: category.status === 'fulfilled' ? category.value.categoryName : null,
        tags: tags.status === 'fulfilled' ? tags.value.tags ?? [] : [],
      };
    } finally {
      aiFilling.value = false;
    }
  };

  return { aiFilling, suggest };
}
