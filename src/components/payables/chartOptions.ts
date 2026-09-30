// Pedaços de configuração dos gráficos de dívidas.
const FORECAST_FILL = '#3f3f46';
const TODAY_LINE = '#a1a1aa';

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/** 'YYYY-MM' → 'Set 26' (o ano evita confundir meses de anos diferentes). */
export const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`;

/**
 * Linha de "hoje" no mês atual e faixa sombreada "previsão" do mês seguinte
 * até o fim do eixo. Rótulos em texto neutro (nunca na cor de série).
 */
export const forecastAnnotations = (labels: string[], todayIndex: number) => {
  if (todayIndex < 0) return {};
  const xaxis: Record<string, unknown>[] = [{
    x: labels[todayIndex],
    borderColor: TODAY_LINE,
    strokeDashArray: 4,
    label: { text: 'hoje', borderWidth: 0, orientation: 'horizontal', style: { background: 'transparent', color: TODAY_LINE, fontSize: '11px' } },
  }];
  if (todayIndex < labels.length - 1) {
    xaxis.push({
      x: labels[todayIndex + 1],
      x2: labels[labels.length - 1],
      fillColor: FORECAST_FILL,
      opacity: 0.25,
      borderColor: 'transparent',
      label: { text: 'previsão', borderWidth: 0, orientation: 'horizontal', position: 'top', textAnchor: 'end', style: { background: 'transparent', color: TODAY_LINE, fontSize: '11px' } },
    });
  }
  return { xaxis };
};
