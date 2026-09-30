<template>
  <apexchart type="bar" height="280" :options="options" :series="series" />
</template>

<script setup lang="ts">
// Financiamento: quanto de cada parcela é juros e quanto amortiza a dívida,
// mês a mês. Passado = divisão real informada no pagamento; futuro =
// estimativa das parcelas (faixa "previsão"). Seguro e taxa ficam de fora.
import { computed } from 'vue';
import { SERIES_COLORS, baseChartOptions, formatCurrency, formatCurrencyShort } from '@/utils/chartTheme';
import { financingSplit, monthKeys, type ChartPayable } from '@/utils/payableCharts';
import { forecastAnnotations, monthLabel } from './chartOptions';

const props = withDefaults(defineProps<{ payable: ChartPayable; today: string; back?: number; ahead?: number }>(), { back: 6, ahead: 12 });

const keys = computed(() => monthKeys(props.today, props.back, props.ahead));
const split = computed(() => financingSplit(props.payable, keys.value));
const series = computed(() => [
  { name: 'Amortização', data: split.value.amortization },
  { name: 'Juros', data: split.value.interest },
]);

const options = computed(() => {
  const base = baseChartOptions();
  const labels = keys.value.map(monthLabel);
  return {
    ...base,
    chart: { ...base.chart, stacked: true },
    plotOptions: { bar: { borderRadius: 4, borderRadiusApplication: 'end' as const, borderRadiusWhenStacked: 'last' as const, columnWidth: '55%' } },
    colors: [SERIES_COLORS[0], SERIES_COLORS[1]],
    xaxis: { categories: labels, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { formatter: (v: number) => formatCurrencyShort(v) } },
    legend: { ...base.legend, position: 'top' as const, horizontalAlign: 'left' as const },
    annotations: forecastAnnotations(labels, keys.value.indexOf(props.today.slice(0, 7))),
    tooltip: { ...base.tooltip, shared: true, intersect: false, y: { formatter: (v: number) => formatCurrency(v) } },
  };
});
</script>
