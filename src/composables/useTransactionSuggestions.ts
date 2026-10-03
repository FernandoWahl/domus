import { supabase } from '@/lib/supabase';
import {
  escapeLike, HISTORY_FETCH_LIMIT, MIN_QUERY_LENGTH, normalizeKey, rankSuggestions,
  type DescriptionSuggestion, type HistoryRow,
} from '@/lib/transactionSuggestions';

// Sugestões de descrição (autocompletar) a partir das transações antigas da
// casa. Busca as mais recentes que CONTÊM o texto e deixa o agrupamento e o
// ranking pra rankSuggestions. Respeita o tipo (despesa só sugere despesa), pra
// "Salário" não aparecer ao lançar um gasto.

type SuggestionType = 'income' | 'expense';

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { at: number; rows: HistoryRow[] }>();

export function useTransactionSuggestions() {
  /**
   * Sugestões pro texto digitado. Devolve [] se o texto é curto ou se a busca
   * falhar (autocompletar é conforto: nunca atrapalha o cadastro).
   */
  const suggest = async (workspaceId: string, type: SuggestionType, term: string): Promise<DescriptionSuggestion[]> => {
    const trimmed = term.trim();
    if (normalizeKey(trimmed).length < MIN_QUERY_LENGTH) return [];

    // Mesma busca repetida (apagar e digitar de novo, tipos de lançamento
    // trocando) reaproveita a resposta por um minuto.
    const cacheKey = `${workspaceId}|${type}|${normalizeKey(trimmed)}`;
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return rankSuggestions(hit.rows, trimmed);

    const { data, error } = await supabase
      .from('transactions')
      .select('merchant_name, category_id, amount, date')
      .eq('workspace_id', workspaceId)
      .eq('type', type)
      .not('merchant_name', 'is', null)
      .ilike('merchant_name', `%${escapeLike(trimmed)}%`)
      .order('date', { ascending: false })
      .limit(HISTORY_FETCH_LIMIT);

    if (error) {
      console.warn('Sugestões de descrição indisponíveis:', error.message);
      return [];
    }
    const rows = (data ?? []) as HistoryRow[];
    cache.set(cacheKey, { at: Date.now(), rows });
    return rankSuggestions(rows, trimmed);
  };

  return { suggest };
}
