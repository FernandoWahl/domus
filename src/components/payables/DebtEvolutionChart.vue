<template>
  <apexchart type="line" height="280" :options="options" :series="series" />
</template>

<script setup lang="ts">
// Evolução do saldo das dívidas por tipo: 6 meses para trás (real) e 12 para
// a frente (previsão "se pagar em dia", faixa sombreada). Uma linha por tipo,
// cor fixa por tipo; sem ponto onde o saldo não é conhecido (financiamento
// antes da data de referência).
import { computed } from 'vue';
import { OTHER_COLOR, SERIES_COLORS, formatCurrency, formatCurrencyShort, lineOptions } from '@/utils/chartTheme';
import { debtEvolution, monthKeys, type ChartPayable } from '@/utils/payableCharts';
import { forecastAnnotations, monthLabel } from './chartOptions';

const props = withDefaults(defineProps<{ payables: ChartPayable[]; today: string; back?: number; ahead?: number }>(), { back: 6, ahead: 12 });

const keys = computed(() => monthKeys(props.today, props.back, props.ahead));
const groups = computed(() => debtEvolution(props.payables, keys.value, props.today));

const series = computed(() => groups.value.map((g) => ({ name: g.label, data: g.data })));

const options = computed(() => {
  const base = lineOptions();
  const labels = keys.value.map(monthLabel);
  return {
    ...base,
    colors: groups.value.map((g) => (g.colorIndex == null ? OTHER_COLOR : SERIES_COLORS[g.colorIndex])),
    markers: { ...base.markers, size: 0 },
    xaxis: { categories: labels, axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false } },
    yaxis: { min: 0, labels: { formatter: (v: number) => formatCurrencyShort(v) } },
    legend: { ...base.legend, show: true, showForSingleSeries: false, position: 'top' as const, horizontalAlign: 'left' as const },
    annotations: forecastAnnotations(labels, keys.value.indexOf(props.today.slice(0, 7))),
    tooltip: { ...base.tooltip, shared: true, intersect: false, y: { formatter: (v: number | null) => (v == null ? '—' : formatCurrency(v)) } },
  };
});

</script>
