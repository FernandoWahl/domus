// Tema dos gráficos (ApexCharts) do Domus, no tema escuro e no claro. Paleta
// categórica validada com o validador da skill de dataviz contra a superfície
// #18181b (faixa de luminosidade, croma, separação para daltonismo e
// contraste); as mesmas cores têm contraste suficiente no fundo branco. Usar
// sempre nesta ordem, nunca gerar cores novas. Categoria/tag com cor própria
// continua usando a cor da entidade.
//
// As opções leem o tema atual (isDarkTheme): chamadas dentro de um computed,
// o gráfico se refaz sozinho quando a pessoa troca o tema.
import { isDarkTheme } from '@/composables/useThemePreference';


export const SERIES_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181'];
export const OTHER_COLOR = '#52525b';
// Mapa de calor (sequencial, um matiz só: perto do fundo = pouco, laranja = muito).
export const HEAT_RAMP = ['#3b2a1c', '#5c331b', '#8a3f1c', '#bb4f20', '#e8703a'];
const HEAT_RAMP_LIGHT = ['#fde8d7', '#f9c9a3', '#f2a172', '#e8703a', '#c4531f'];
/** Mapa de calor do tema atual. */
export const heatRamp = () => (isDarkTheme() ? HEAT_RAMP : HEAT_RAMP_LIGHT);

// Status "acima do limite" (sempre com rótulo, nunca só a cor).
export const CRITICAL_COLOR = '#e66767';

// Superfície, texto, grade, rótulo e destaque âmbar de cada tema.
const palette = () => (isDarkTheme()
  ? { surface: '#18181b', text: '#a1a1aa', grid: '#27272a', labelBg: '#27272a', labelText: '#e4e4e7', accentText: '#fcd34d', mode: 'dark' as const }
  : { surface: '#ffffff', text: '#52525b', grid: '#e4e4e7', labelBg: '#f4f4f5', labelText: '#27272a', accentText: '#b45309', mode: 'light' as const });
/** Cores neutras do tema atual, para gráficos que montam as próprias opções. */
export const chartColors = palette;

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
export const baseChartOptions = () => {
  const { surface, text, grid, mode } = palette();
  return {
  chart: {
    toolbar: { show: false },
    zoom: { enabled: false },
    selection: { enabled: false },
    fontFamily: 'inherit',
    foreColor: text,
    background: 'transparent',
    animations: { speed: 250 },
  },
  theme: { mode },
  grid: {
    borderColor: grid,
    strokeDashArray: 0,
    xaxis: { lines: { show: false } },
    yaxis: { lines: { show: true } },
  },
  stroke: { show: true, width: 2, colors: [surface] },
  dataLabels: { enabled: false },
  legend: { labels: { colors: text }, markers: { size: 5 } },
  tooltip: { theme: mode, y: { formatter: (v: number) => formatCurrency(v) } },
  states: { hover: { filter: { type: 'lighten', value: 0.08 } } },
  };
};

// Linhas: 2px, marcadores de 8px, sem sombra.
export const lineOptions = () => {
  const base = baseChartOptions();
  return {
    ...base,
    stroke: { curve: 'straight' as const, width: 2 },
    markers: { size: 4, strokeWidth: 2, strokeColors: palette().surface, hover: { sizeOffset: 2 } },
  };
};

// Rosca: fatias separadas por 2px de fundo, legenda embaixo, sem números nas fatias.
export const donutOptions = () => {
  const { surface, text, mode } = palette();
  return {
    chart: { fontFamily: 'inherit', foreColor: text, background: 'transparent', toolbar: { show: false } },
    theme: { mode },
    stroke: { width: 2, colors: [surface] },
    legend: { position: 'bottom' as const, labels: { colors: text }, markers: { size: 5 } },
    dataLabels: { enabled: false },
    tooltip: { theme: mode, y: { formatter: (v: number) => formatCurrency(v) } },
  };
};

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
