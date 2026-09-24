// Linha retornada pela RPC get_estoque_price_stats (numeric chega como
// number ou string dependendo do tamanho — sempre normalizar com Number()).
export interface PriceStats {
  item_id: string;
  current_price: number | null;
  current_price_date: string | null;
  median_price: number;
  min_price: number;
  min_price_date: string;
  max_price: number;
  max_price_date: string;
  samples: number;
}

// Variação do preço atual em relação à mediana, em %. null quando não há
// preço atual (sem compra nos últimos 90 dias) ou mediana inválida.
export const diffVsMedian = (stats: PriceStats): number | null => {
  const current = Number(stats.current_price);
  const median = Number(stats.median_price);
  if (stats.current_price == null || !median) return null;
  return ((current - median) / median) * 100;
};

export const formatDiffVsMedian = (diff: number): string => {
  const rounded = Math.round(diff * 10) / 10;
  if (rounded === 0) return 'igual à mediana';
  const sign = rounded > 0 ? '+' : '−';
  return `${sign}${Math.abs(rounded).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% vs mediana`;
};

export const formatShortDateBR = (date: string | null | undefined): string =>
  date ? new Date(date + 'T12:00:00').toLocaleDateString('pt-BR') : '';
