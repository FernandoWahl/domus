// Tema dos gráficos (ApexCharts) no fundo escuro do Domus. Paleta categórica
// validada com o validador da skill de dataviz contra a superfície #18181b
// (faixa de luminosidade, croma, separação para daltonismo e contraste):
// usar sempre nesta ordem, nunca gerar cores novas. Categoria/tag com cor
// própria continua usando a cor da entidade.

export const SERIES_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181'];
export const OTHER_COLOR = '#52525b';
// Mapa de calor (sequencial, um matiz só: escuro = pouco, laranja = muito).
export const HEAT_RAMP = ['#3b2a1c', '#5c331b', '#8a3f1c', '#bb4f20', '#e8703a'];

// Status "acima do limite" (sempre com rótulo, nunca só a cor).
export const CRITICAL_COLOR = '#e66767';

const SURFACE = '#18181b';
const TEXT_MUTED = '#a1a1aa';
const GRID = '#27272a';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatCurrency = (value: number) => brl.format(value || 0);

// Eixo: "R$ 1,2 mil" / "R$ 3,4 mi" para não ocupar metade do gráfico.
export const formatCurrencyShort = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : '';
  if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (abs >= 1_000) return `${sign}R$ ${(abs / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return `${sign}R$ ${abs.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
};

// "set." → "Set"
export const shortMonthLabel = (date: Date) => {
  const label = date.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  return label.charAt(0).toUpperCase() + label.slice(1);
};

// Base para barras e linhas: grade sólida e discreta, só horizontal; texto em
// tom neutro (nunca na cor da série); 2px de fundo entre barras vizinhas.
export const baseChartOptions = () => ({
  chart: {
    toolbar: { show: false },
    zoom: { enabled: false },
    selection: { enabled: false },
    fontFamily: 'inherit',
    foreColor: TEXT_MUTED,
    background: 'transparent',
    animations: { speed: 250 },
  },
  theme: { mode: 'dark' as const },
  grid: {
    borderColor: GRID,
    strokeDashArray: 0,
    xaxis: { lines: { show: false } },
    yaxis: { lines: { show: true } },
  },
  stroke: { show: true, width: 2, colors: [SURFACE] },
  dataLabels: { enabled: false },
  legend: { labels: { colors: TEXT_MUTED }, markers: { size: 5 } },
  tooltip: { theme: 'dark' as const, y: { formatter: (v: number) => formatCurrency(v) } },
  states: { hover: { filter: { type: 'lighten', value: 0.08 } } },
});

// Linhas: 2px, marcadores de 8px, sem sombra.
export const lineOptions = () => {
  const base = baseChartOptions();
  return {
    ...base,
    stroke: { curve: 'straight' as const, width: 2 },
    markers: { size: 4, strokeWidth: 2, strokeColors: SURFACE, hover: { sizeOffset: 2 } },
  };
};

// Rosca: fatias separadas por 2px de fundo, legenda embaixo, sem números nas fatias.
export const donutOptions = () => ({
  chart: { fontFamily: 'inherit', foreColor: TEXT_MUTED, background: 'transparent', toolbar: { show: false } },
  theme: { mode: 'dark' as const },
  stroke: { width: 2, colors: [SURFACE] },
  legend: { position: 'bottom' as const, labels: { colors: TEXT_MUTED }, markers: { size: 5 } },
  dataLabels: { enabled: false },
  tooltip: { theme: 'dark' as const, y: { formatter: (v: number) => formatCurrency(v) } },
});

export interface Slice {
  name: string;
  value: number;
  color?: string;
  /** Fatia que soma o que ficou fora das N maiores. */
  isRest?: boolean;
}

// Rótulo da fatia que soma o resto. Não é "Outras": parecia a categoria
// "Outros" em vez da soma das demais.
export const restSliceLabel = (count: number) => `Demais (${count})`;

// Mantém as N maiores e junta o resto numa fatia "Demais (N)" (nunca mais de ~6 cores).
export const foldSlices = <T extends Slice>(items: T[], keep = 5): Slice[] => {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const top: Slice[] = sorted.slice(0, keep);
  const restItems = sorted.slice(keep);
  const rest = restItems.reduce((sum, i) => sum + i.value, 0);
  if (rest > 0) top.push({ name: restSliceLabel(restItems.length), value: rest, color: OTHER_COLOR, isRest: true });
  return top;
};
