<template>
  <apexchart type="bar" height="280" :options="options" :series="series" />
</template>

<script setup lang="ts">
// Quanto vence por mês nos próximos 12 meses, empilhado por tipo; a 1ª coluna
// junta o que já venceu e não foi pago.
import { computed } from 'vue';
import { OTHER_COLOR, SERIES_COLORS, baseChartOptions, formatCurrency, formatCurrencyShort } from '@/utils/chartTheme';
import { monthKeys, upcomingByMonth, type ChartPayable } from '@/utils/payableCharts';
import { monthLabel } from './chartOptions';

const props = withDefaults(defineProps<{ payables: ChartPayable[]; today: string; ahead?: number }>(), { ahead: 11 });

const keys = computed(() => monthKeys(props.today, 0, props.ahead));
const groups = computed(() => upcomingByMonth(props.payables, keys.value, props.today));
const series = computed(() => groups.value.map((g) => ({ name: g.label, data: g.data })));

const options = computed(() => {
  const base = baseChartOptions();
  return {
    ...base,
    chart: { ...base.chart, stacked: true },
    plotOptions: { bar: { borderRadius: 4, borderRadiusApplication: 'end' as const, borderRadiusWhenStacked: 'last' as const, columnWidth: '55%' } },
    colors: groups.value.map((g) => (g.colorIndex == null ? OTHER_COLOR : SERIES_COLORS[g.colorIndex])),
    xaxis: { categories: ['Vencido', ...keys.value.map(monthLabel)], axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { formatter: (v: number) => formatCurrencyShort(v) } },
    legend: { ...base.legend, show: true, showForSingleSeries: false, position: 'top' as const, horizontalAlign: 'left' as const },
    tooltip: { ...base.tooltip, shared: true, intersect: false, y: { formatter: (v: number) => formatCurrency(v) } },
  };
});
</script>
