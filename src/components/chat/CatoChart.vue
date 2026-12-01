<template>
  <div class="w-full max-w-xs rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-950/60 p-4 sm:max-w-sm">
    <p class="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-500">{{ title }}</p>
    <apexchart :type="chartType" height="180" :options="options" :series="series" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { chartColors } from '@/utils/chartTheme';

const props = defineProps<{
  chartType: 'donut' | 'bar' | 'line';
  title: string;
  labels: string[];
  series: { name?: string; data: number[] }[];
  valueFormat?: 'currency' | 'percent' | 'number';
}>();

const formatValue = (value: number) => {
  if (props.valueFormat === 'percent') return `${value}%`;
  if (props.valueFormat === 'number') return new Intl.NumberFormat('pt-BR').format(value);
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
};

// ApexCharts series shape difere por tipo: donut espera array plano de
// números; bar/line esperam [{name, data}]. O bloco vem sempre no formato
// bar/line da tool — só achata pro donut aqui.
const series = computed(() => (props.chartType === 'donut' ? props.series[0]?.data || [] : props.series.map((s) => ({ name: s.name || props.title, data: s.data }))));

const palette = ['#f59e0b', '#6366f1', '#10b981', '#f43f5e', '#38bdf8', '#a855f7', '#eab308', '#71717a'];

const options = computed(() => ({
  chart: { toolbar: { show: false }, zoom: { enabled: false }, background: 'transparent', foreColor: chartColors().text, fontFamily: 'inherit' },
  theme: { mode: chartColors().mode },
  colors: props.chartType === 'donut' ? palette : ['#f59e0b'],
  labels: props.labels,
  xaxis: { categories: props.labels, labels: { style: { fontSize: '11px' } } },
  yaxis: { labels: { formatter: (v: number) => formatValue(v), style: { fontSize: '11px' } } },
  grid: { borderColor: chartColors().grid, strokeDashArray: 4 },
  stroke: props.chartType === 'line' ? { curve: 'smooth' as const, width: 2.5 } : { width: 0 },
  dataLabels: { enabled: props.chartType === 'donut', style: { fontSize: '11px' } },
  legend: { show: props.chartType === 'donut', position: 'bottom' as const, fontSize: '11px', labels: { colors: chartColors().text } },
  plotOptions: { bar: { borderRadius: 4, columnWidth: '55%' } },
  tooltip: { theme: chartColors().mode, y: { formatter: (v: number) => formatValue(v) } },
}));
</script>
