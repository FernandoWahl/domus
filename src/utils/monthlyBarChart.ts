// Gráfico de barras "últimos N meses" dos modais de detalhe (orçamento,
// categoria, tag, assinatura), calculado com os lançamentos já carregados.

type ChartTransaction = { date?: string | null; amount?: unknown };

const lastMonths = (count: number): Date[] => {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1));
};

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// Soma por mês (do mais antigo ao atual). Lançamento fora da janela é ignorado.
export function monthlyTotals(transactions: ChartTransaction[], count = 6): number[] {
  const keys = lastMonths(count).map(monthKey);
  const totals: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  transactions.forEach((tx) => {
    const key = tx.date?.slice(0, 7);
    if (key && key in totals) totals[key] += Number(tx.amount) || 0;
  });
  return keys.map((k) => totals[k]);
}

export function monthlyBarOptions(color: string, formatValue: (value: number) => string, count = 6) {
  return {
    chart: { toolbar: { show: false }, fontFamily: 'inherit' },
    plotOptions: { bar: { borderRadius: 4, columnWidth: '50%' } },
    colors: [color],
    dataLabels: { enabled: false },
    xaxis: { categories: lastMonths(count).map((d) => d.toLocaleDateString('pt-BR', { month: 'short' })) },
    yaxis: { labels: { formatter: formatValue } },
    grid: { strokeDashArray: 4 },
    tooltip: { y: { formatter: formatValue } },
  };
}
