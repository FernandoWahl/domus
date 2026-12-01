<template>
  <div class="space-y-4">
    <div class="flex items-start justify-between gap-3">
      <div>
        <p class="text-sm font-semibold text-gray-800 dark:text-white">Evolução do preço por unidade</p>
        <p class="text-xs text-gray-500 dark:text-gray-400">Cada ponto é uma compra (data de compra do lote)</p>
      </div>
    </div>

    <div v-if="loading" class="h-[260px] flex items-center justify-center text-gray-400">
      <VIcon name="fa-spinner" class="w-5 h-5 animate-spin" />
    </div>
    <apexchart v-else-if="points.length" type="line" height="260" :options="chartOptions" :series="series" />

    <PriceStatsTiles :stats="stats" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import { chartColors } from '@/utils/chartTheme';
import PriceStatsTiles from '@/components/inventory/PriceStatsTiles.vue';
import type { PriceStats } from '@/components/inventory/priceStats';

const props = defineProps<{ itemId: string; stats: PriceStats }>();

const { error: toastError } = useToast();

const loading = ref(false);
const points = ref<{ unit_price: number; purchased_at: string }[]>([]);

const fetchHistory = async () => {
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('estoque_price_history')
      .select('unit_price, purchased_at')
      .eq('item_id', props.itemId)
      .order('purchased_at', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw error;
    points.value = (data || []).map((p: { unit_price: number | string; purchased_at: string }) => ({ unit_price: Number(p.unit_price), purchased_at: p.purchased_at }));
  } catch (err) {
    points.value = [];
    toastError(err instanceof Error ? err.message : 'Não foi possível carregar o histórico de preço.');
  } finally {
    loading.value = false;
  }
};

watch(() => props.itemId, fetchHistory, { immediate: true });

const series = computed(() => [{
  name: 'Preço/un',
  data: points.value.map((p) => ({ x: new Date(p.purchased_at + 'T12:00:00').getTime(), y: p.unit_price })),
}]);

const chartOptions = computed(() => ({
  chart: { toolbar: { show: false }, zoom: { enabled: false }, fontFamily: 'inherit', background: 'transparent' },
  theme: { mode: chartColors().mode },
  stroke: { curve: 'smooth', width: 3 },
  colors: ['#f59e0b'],
  markers: { size: 5, strokeWidth: 2, strokeColors: '#f59e0b', colors: [chartColors().surface], hover: { size: 7 } },
  dataLabels: { enabled: false },
  grid: { borderColor: chartColors().grid, strokeDashArray: 4 },
  xaxis: { type: 'datetime', labels: { datetimeUTC: false, format: 'dd/MM' } },
  yaxis: { labels: { formatter: (v: number) => formatBRL(v) } },
  tooltip: { x: { format: 'dd/MM/yyyy' }, y: { formatter: (v: number) => `${formatBRL(v)} / un` } },
  annotations: {
    yaxis: [{
      y: Number(props.stats.median_price),
      borderColor: chartColors().text,
      strokeDashArray: 6,
      label: {
        text: `mediana ${formatBRL(props.stats.median_price)}`,
        position: 'right',
        style: { background: chartColors().labelBg, color: chartColors().labelText },
      },
    }],
  },
}));
</script>
