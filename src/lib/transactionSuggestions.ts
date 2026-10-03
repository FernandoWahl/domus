// Sugestões de descrição a partir do histórico de transações. Aqui ficam só as
// partes puras (normalização, ranking e escape do filtro); a busca no banco está
// em composables/useTransactionSuggestions.ts.

export interface HistoryRow {
  merchant_name: string | null;
  category_id: string | null;
  amount: number | string | null;
  date: string | null;
}

export interface DescriptionSuggestion {
  /** Texto como a pessoa escreveu da última vez (com a caixa original). */
  name: string;
  /** Categoria da transação mais recente com esse nome que tinha categoria. */
  categoryId: string | null;
  /** Quantas vezes já foi usada. */
  count: number;
  /** Valor da transação mais recente (referência, não é preenchido sozinho). */
  lastAmount: number | null;
}

/** Mínimo de letras digitadas pra buscar. */
export const MIN_QUERY_LENGTH = 2;
/** Quantas sugestões mostrar. */
export const MAX_SUGGESTIONS = 6;
/** Quantas linhas do histórico a busca traz antes de agrupar. */
export const HISTORY_FETCH_LIMIT = 80;

/** Chave de comparação: sem acento, sem caixa, sem espaços repetidos. */
export const normalizeKey = (text: string | null | undefined): string =>
  (text ?? '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Escapa %, _ e \ para o termo entrar num ILIKE como texto literal. */
export const escapeLike = (term: string): string => term.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * Agrupa o histórico por nome (ignorando acento/caixa) e ordena: quem COMEÇA com o
 * que foi digitado vem antes de quem só contém; depois os mais usados; depois os
 * mais recentes. `rows` deve vir do mais novo pro mais antigo. Some a sugestão
 * idêntica ao que já está digitado (não ajuda em nada).
 */
export const rankSuggestions = (rows: HistoryRow[], term: string): DescriptionSuggestion[] => {
  const key = normalizeKey(term);
  if (key.length < MIN_QUERY_LENGTH) return [];

  const groups = new Map<string, DescriptionSuggestion & { firstIndex: number }>();
  rows.forEach((row, index) => {
    const name = (row.merchant_name ?? '').trim();
    const groupKey = normalizeKey(name);
    if (!name || !groupKey.includes(key)) return;

    const existing = groups.get(groupKey);
    if (!existing) {
      const amount = row.amount == null ? null : Math.abs(Number(row.amount));
      groups.set(groupKey, {
        name,
        categoryId: row.category_id,
        count: 1,
        lastAmount: amount != null && Number.isFinite(amount) ? amount : null,
        firstIndex: index,
      });
      return;
    }
    existing.count += 1;
    // Linhas vêm do mais novo pro mais antigo: a 1ª com categoria vence.
    if (!existing.categoryId && row.category_id) existing.categoryId = row.category_id;
  });

  return [...groups.entries()]
    .filter(([groupKey]) => groupKey !== key)
    .sort(([keyA, a], [keyB, b]) => {
      const startA = keyA.startsWith(key) ? 0 : 1;
      const startB = keyB.startsWith(key) ? 0 : 1;
      return startA - startB || b.count - a.count || a.firstIndex - b.firstIndex;
    })
    .slice(0, MAX_SUGGESTIONS)
    .map(([, group]) => ({
      name: group.name,
      categoryId: group.categoryId,
      count: group.count,
      lastAmount: group.lastAmount,
    }));
};
