<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Gráficos" />
    <PageCard bare>
      <div class="mb-6">
        <FilterPillSelector v-model="activeSection" :options="sectionOptions" sheet-title="Gráfico" wrap />
      </div>

      <MonthCarousel v-model="selectedMonth" full-width bordered class="mb-6" />

      <!-- Resumo (mesmos gráficos do Resumo/Dashboard) -->
      <div v-if="activeSection === 'overview'" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Ranking categorias (mês atual)"
          :loading="overviewLoading"
          :empty="!overviewLoading && overviewCategoryRanking.length === 0"
          empty-message="Nenhum gasto categorizado neste mês."
        >
          <apexchart type="bar" height="260" :options="overviewCategoryOptions" :series="overviewCategorySeries" />
        </ChartCard>
        <ChartCard title="Fluxo de caixa (mês atual)" :loading="overviewLoading">
          <apexchart type="bar" height="260" :options="overviewCashFlowOptions" :series="overviewCashFlowSeries" />
        </ChartCard>
        <ChartCard
          title="Despesas por recorrência (mês atual)"
          :loading="overviewLoading"
          :empty="!overviewLoading && overviewRecurrenceTotal === 0"
          empty-message="Nenhuma despesa neste mês."
        >
          <apexchart type="donut" height="260" :options="overviewRecurrenceOptions" :series="overviewRecurrenceSeries" />
        </ChartCard>
      </div>

      <!-- Cartão -->
      <div v-else-if="activeSection === 'cards'" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Gasto no cartão por mês (últimos 6 meses)" :loading="sixMonthTxLoading">
          <apexchart type="bar" height="260" :options="cardsInvoiceTrendOptions" :series="cardsInvoiceTrendSeries" />
        </ChartCard>
        <ChartCard
          title="Limite usado por cartão"
          :loading="cardsLimitLoading"
          :empty="!cardsLimitLoading && cardsLimitUsage.length === 0"
          empty-message="Nenhum cartão cadastrado."
        >
          <apexchart type="bar" height="260" :options="cardsLimitOptions" :series="cardsLimitSeries" />
        </ChartCard>
      </div>

      <!-- Contas -->
      <div v-else-if="activeSection === 'accounts'" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Evolução do saldo total (últimos 6 meses)" :loading="accountsLoading">
          <apexchart type="line" height="260" :options="accountsBalanceTrendOptions" :series="accountsBalanceTrendSeries" />
        </ChartCard>
        <ChartCard
          title="Distribuição do saldo entre contas"
          :loading="accountsLoading"
          :empty="!accountsLoading && accountsBalanceDist.length === 0"
          empty-message="Nenhuma conta com saldo pra mostrar."
        >
          <apexchart type="donut" height="260" :options="accountsBalanceDistOptions" :series="accountsBalanceDistSeries" />
        </ChartCard>
        <ChartCard
          title="Saldo por tipo de conta"
          :loading="accountsLoading"
          :empty="!accountsLoading && accountsBalanceByType.length === 0"
          empty-message="Nenhuma conta com saldo pra mostrar."
        >
          <apexchart type="bar" height="260" :options="accountsBalanceByTypeOptions" :series="accountsBalanceByTypeSeries" />
        </ChartCard>
      </div>

      <!-- Assinaturas -->
      <div v-else-if="activeSection === 'subscriptions'" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Gasto mensal com assinaturas (últimos 6 meses)" :loading="sixMonthTxLoading">
          <apexchart type="bar" height="260" :options="subsMonthlyOptions" :series="subsMonthlySeries" />
        </ChartCard>
        <ChartCard
          title="Assinaturas ativas mais caras"
          :loading="subsRankingLoading"
          :empty="!subsRankingLoading && subsRanking.length === 0"
          empty-message="Nenhuma assinatura ativa."
        >
          <apexchart type="bar" height="260" :options="subsRankingOptions" :series="subsRankingSeries" />
        </ChartCard>
        <ChartCard
          title="Assinaturas por categoria"
          :loading="subsRankingLoading"
          :empty="!subsRankingLoading && subsByCategory.length === 0"
          empty-message="Nenhuma assinatura ativa."
        >
          <apexchart type="donut" height="260" :options="subsByCategoryOptions" :series="subsByCategorySeries" />
        </ChartCard>
      </div>

      <!-- Orçamentos -->
      <div v-else-if="activeSection === 'budgets'" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Orçado vs gasto por categoria (mês atual)"
          :loading="budgetsLoading"
          :empty="!budgetsLoading && budgetsSnapshot.length === 0"
          empty-message="Nenhum orçamento de despesa por categoria."
        >
          <apexchart type="bar" height="260" :options="budgetsSnapshotOptions" :series="budgetsSnapshotSeries" />
        </ChartCard>
        <ChartCard title="% do orçamento usado (últimos 6 meses)" :loading="budgetsLoading">
          <apexchart type="line" height="260" :options="budgetsTrendOptions" :series="budgetsTrendSeries" />
        </ChartCard>
        <ChartCard
          title="Orçamento por categoria"
          :loading="budgetsLoading"
          :empty="!budgetsLoading && budgetsSnapshot.length === 0"
          empty-message="Nenhum orçamento de despesa por categoria."
        >
          <apexchart type="donut" height="260" :options="budgetsByCategoryOptions" :series="budgetsByCategorySeries" />
        </ChartCard>
      </div>

      <!-- Tags -->
      <div v-else-if="activeSection === 'tags'" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Gasto por tag (últimos 6 meses)"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && tagsRanking.length === 0"
          empty-message="Nenhuma despesa com tag nesse período."
        >
          <apexchart type="bar" height="260" :options="tagsRankingOptions" :series="tagsRankingSeries" />
        </ChartCard>
        <ChartCard
          title="Evolução das top 5 tags (últimos 6 meses)"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && tagsRanking.length === 0"
          empty-message="Nenhuma despesa com tag nesse período."
        >
          <apexchart type="line" height="260" :options="tagsTrendOptions" :series="tagsTrendSeries" />
        </ChartCard>
      </div>

      <!-- Categorias -->
      <div v-else-if="activeSection === 'categories'" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Gasto por categoria (mês atual)"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && categoriesCurrentMonth.length === 0"
          empty-message="Nenhuma despesa nesse mês."
        >
          <apexchart type="donut" height="260" :options="categoriesCurrentMonthOptions" :series="categoriesCurrentMonthSeries" />
        </ChartCard>
        <ChartCard
          title="Evolução das top 5 categorias (últimos 6 meses)"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && categoriesTop5.length === 0"
          empty-message="Nenhuma despesa nesse período."
        >
          <apexchart type="line" height="260" :options="categoriesTrendOptions" :series="categoriesTrendSeries" />
        </ChartCard>
      </div>
    </PageCard>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import { monthRange } from "@/utils/dateRange";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import ChartCard from "@/components/common/ChartCard.vue";
import MonthCarousel from "@/components/common/MonthCarousel.vue";
import PageCard from "@/components/ui/PageCard.vue";
import FilterPillSelector from "@/components/ui/FilterPillSelector.vue";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { storeToRefs } from "pinia";

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { error } = useNotification();

type Section = "overview" | "cards" | "accounts" | "subscriptions" | "budgets" | "tags" | "categories";

const activeSection = ref<Section>("overview");
const sectionOptions: { value: Section; label: string; icon: string }[] = [
  { value: "overview", label: "Resumo", icon: "md-dashboard" },
  { value: "cards", label: "Cartão", icon: "fa-credit-card" },
  { value: "accounts", label: "Contas", icon: "fa-university" },
  { value: "subscriptions", label: "Assinaturas", icon: "fa-sync-alt" },
  { value: "budgets", label: "Orçamentos", icon: "fa-chart-pie" },
  { value: "tags", label: "Tags", icon: "fa-tag" },
  { value: "categories", label: "Categorias", icon: "fa-folder" },
];

const formatCurrency = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value || 0);

// Últimos 6 meses terminando no mês selecionado no carrossel (incluindo
// ele), do mais antigo pro mais recente — mesmo padrão usado nos gráficos
// de detalhe (Categories/Budgets/Goals.vue).
const selectedMonth = ref(new Date());

const monthBuckets = computed(() => {
  const ref_ = selectedMonth.value;
  const keys: string[] = [];
  const labels: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(ref_.getFullYear(), ref_.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    labels.push(d.toLocaleDateString("pt-BR", { month: "short" }));
  }
  return { keys, labels };
});

const baseChartOptions = {
  chart: {
    toolbar: { show: false },
    zoom: { enabled: false },
    selection: { enabled: false },
    fontFamily: "inherit",
  },
  grid: { strokeDashArray: 4 },
};

// ============================================================================
// Resumo — os mesmos 3 gráficos da tela de Resumo/Dashboard (mês atual).
// ============================================================================
const overviewCategoryRanking = ref<{ name: string; color: string; total: number }[]>([]);
const overviewCashFlow = ref({ recebido: 0, gasto: 0, saldo: 0 });
const overviewRecurrence = ref({ fixa: 0, parcelada: 0, variavel: 0 });
const overviewLoading = ref(false);
const overviewLoaded = ref(false);

const fetchOverviewCharts = async () => {
  if (!currentWorkspace.value || overviewLoaded.value) return;
  overviewLoading.value = true;
  try {
    const wsId = currentWorkspace.value.id;
    const ref_ = selectedMonth.value;
    const monthStart = new Date(ref_.getFullYear(), ref_.getMonth(), 1);
    const monthParam = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}-01`;

    const [categorySpendingRes, categoriesRes, txRes, balancesRes] = await Promise.all([
      supabase.rpc("get_monthly_category_spending", { p_workspace_id: wsId, p_month: monthParam }),
      supabase.from("categories").select("id, name, color, type").or(`workspace_id.eq.${wsId},workspace_id.is.null`),
      supabase
        .from("transactions")
        .select("amount, type, installment_group_id, recurrence_id, subscription_id")
        .eq("workspace_id", wsId)
        .in("type", ["income", "expense"])
        .gte("date", monthRange(monthStart.getFullYear(), monthStart.getMonth()).start)
        .lte("date", monthRange(monthStart.getFullYear(), monthStart.getMonth()).end),
      supabase.rpc("get_balances_for_month", { p_month: monthParam, p_workspace_id: wsId }),
    ]);
    if (categorySpendingRes.error) throw categorySpendingRes.error;
    if (categoriesRes.error) throw categoriesRes.error;
    if (txRes.error) throw txRes.error;
    if (balancesRes.error) throw balancesRes.error;

    const categoriesById: Record<string, any> = {};
    (categoriesRes.data || []).forEach((c: any) => {
      categoriesById[c.id] = c;
    });
    overviewCategoryRanking.value = (categorySpendingRes.data || [])
      .map((item: any) => {
        const cat = categoriesById[item.category_id];
        if (!cat || cat.type === "income") return null;
        return { name: cat.name, color: cat.color || "#6b7280", total: Number(item.total_amount) || 0 };
      })
      .filter((c: any) => c && c.total > 0)
      .sort((a: any, b: any) => b.total - a.total)
      .slice(0, 5);

    let recebido = 0;
    let gasto = 0;
    const recurrence = { fixa: 0, parcelada: 0, variavel: 0 };
    (txRes.data || []).forEach((tx: any) => {
      const amount = Number(tx.amount) || 0;
      if (tx.type === "income") {
        recebido += amount;
      } else {
        gasto += amount;
        if (tx.installment_group_id) recurrence.parcelada += amount;
        else if (tx.subscription_id || tx.recurrence_id) recurrence.fixa += amount; // assinatura ou fixa mensal
        else recurrence.variavel += amount;
      }
    });
    const saldo = (balancesRes.data || []).reduce((s: number, r: any) => s + (Number(r.saldo_atual) || 0), 0);
    overviewCashFlow.value = { recebido, gasto, saldo };
    overviewRecurrence.value = recurrence;
    overviewLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar o resumo.");
  } finally {
    overviewLoading.value = false;
  }
};

const overviewCategorySeries = computed(() => [{ name: "Gasto", data: overviewCategoryRanking.value.map((c) => c.total) }]);
const overviewCategoryOptions = computed(() => ({
  ...baseChartOptions,
  plotOptions: { bar: { horizontal: true, borderRadius: 4, distributed: true } },
  colors: overviewCategoryRanking.value.map((c) => c.color),
  dataLabels: { enabled: true, formatter: (v: number) => formatCurrency(v), style: { fontSize: "11px" } },
  xaxis: { categories: overviewCategoryRanking.value.map((c) => c.name), labels: { formatter: (v: number) => formatCurrency(Number(v)) } },
  legend: { show: false },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const overviewCashFlowSeries = computed(() => [{ name: "Valor", data: [overviewCashFlow.value.recebido, overviewCashFlow.value.gasto, overviewCashFlow.value.saldo] }]);
const overviewCashFlowOptions = computed(() => ({
  ...baseChartOptions,
  plotOptions: { bar: { borderRadius: 4, distributed: true, columnWidth: "50%" } },
  colors: ["#10b981", "#ef4444", overviewCashFlow.value.saldo >= 0 ? "#10b981" : "#ef4444"],
  dataLabels: {
    enabled: true,
    formatter: (v: number) => formatCurrency(v),
    style: { fontSize: "12px", colors: ["#ffffff"] },
    dropShadow: { enabled: true, top: 0, left: 0, blur: 2, opacity: 0.45 },
  },
  xaxis: { categories: ["Entradas", "Saídas", "Saldo Atual"] },
  yaxis: { labels: { show: false } },
  grid: { show: false, padding: { top: 20 } },
  legend: { show: false },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const overviewRecurrenceTotal = computed(() => overviewRecurrence.value.fixa + overviewRecurrence.value.parcelada + overviewRecurrence.value.variavel);
const overviewRecurrenceSeries = computed(() => [overviewRecurrence.value.fixa, overviewRecurrence.value.parcelada, overviewRecurrence.value.variavel]);
const overviewRecurrenceOptions = computed(() => ({
  chart: { fontFamily: "inherit", toolbar: { show: false } },
  labels: ["Fixas", "Parceladas", "Variáveis"],
  colors: ["#3b82f6", "#f59e0b", "#ef4444"],
  legend: { position: "bottom" },
  dataLabels: { formatter: (v: number) => `${Math.round(v)}%` },
  plotOptions: {
    pie: {
      donut: {
        labels: {
          show: true,
          total: { show: true, label: "Total", formatter: () => formatCurrency(overviewRecurrenceTotal.value) },
          value: { formatter: (v: string) => formatCurrency(Number(v)) },
        },
      },
    },
  },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

// ============================================================================
// Dataset compartilhado: transações dos últimos 6 meses (com categoria e
// tags embutidas) — alimenta Cartão (tendência), Assinaturas (tendência),
// Tags e Categorias. Evita repetir a mesma query em 4 abas diferentes.
// ============================================================================
const sixMonthTx = ref<any[]>([]);
const sixMonthTxLoading = ref(false);
const sixMonthTxLoaded = ref(false);

const fetchSixMonthTx = async () => {
  if (!currentWorkspace.value || sixMonthTxLoaded.value) return;
  sixMonthTxLoading.value = true;
  try {
    const ref_ = selectedMonth.value;
    const start = new Date(ref_.getFullYear(), ref_.getMonth() - 5, 1).toISOString().slice(0, 10);
    const end = monthRange(ref_.getFullYear(), ref_.getMonth()).end;
    const { data, error: err } = await supabase
      .from("transactions")
      .select("amount, type, date, credit_card_id, subscription_id, categories (id, name, color), transaction_tags ( tags (id, name, color) )")
      .eq("workspace_id", currentWorkspace.value.id)
      .gte("date", start)
      .lte("date", end)
      .order("date", { ascending: true });
    if (err) throw err;
    sixMonthTx.value = data || [];
    sixMonthTxLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar as transações.");
  } finally {
    sixMonthTxLoading.value = false;
  }
};

// ============================================================================
// Cartão
// ============================================================================
const cardsInvoiceTrendSeries = computed(() => {
  const { keys } = monthBuckets.value;
  const totals: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  sixMonthTx.value.forEach((tx: any) => {
    if (!tx.credit_card_id) return;
    const key = tx.date?.slice(0, 7);
    if (!(key in totals)) return;
    totals[key] += tx.type === "expense" ? Number(tx.amount) || 0 : -(Number(tx.amount) || 0);
  });
  return [{ name: "Gasto no cartão", data: keys.map((k) => totals[k]) }];
});

const cardsInvoiceTrendOptions = computed(() => ({
  ...baseChartOptions,
  plotOptions: { bar: { borderRadius: 4, columnWidth: "50%" } },
  colors: ["#6366f1"],
  dataLabels: { enabled: false },
  xaxis: { categories: monthBuckets.value.labels },
  yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const cardsLimitUsage = ref<{ name: string; used: number; available: number }[]>([]);
const cardsLimitLoading = ref(false);
const cardsLimitLoaded = ref(false);

const fetchCardsLimitUsage = async () => {
  if (!currentWorkspace.value || cardsLimitLoaded.value) return;
  cardsLimitLoading.value = true;
  try {
    const wsId = currentWorkspace.value.id;
    const [cardsRes, invoicesRes] = await Promise.all([
      supabase.from("credit_cards").select("id, name, limit_amount").eq("workspace_id", wsId).eq("archived", false).order("name"),
      supabase.from("invoices").select("credit_card_id, total_amount").eq("workspace_id", wsId).eq("status", "open"),
    ]);
    if (cardsRes.error) throw cardsRes.error;
    if (invoicesRes.error) throw invoicesRes.error;
    const openByCard: Record<string, number> = {};
    (invoicesRes.data || []).forEach((inv: any) => {
      openByCard[inv.credit_card_id] = Number(inv.total_amount) || 0;
    });
    cardsLimitUsage.value = (cardsRes.data || []).map((c: any) => {
      const used = openByCard[c.id] || 0;
      const limit = Number(c.limit_amount) || 0;
      return { name: c.name, used, available: Math.max(limit - used, 0) };
    });
    cardsLimitLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar o limite dos cartões.");
  } finally {
    cardsLimitLoading.value = false;
  }
};

const cardsLimitSeries = computed(() => [
  { name: "Usado", data: cardsLimitUsage.value.map((c) => c.used) },
  { name: "Disponível", data: cardsLimitUsage.value.map((c) => c.available) },
]);

const cardsLimitOptions = computed(() => ({
  ...baseChartOptions,
  chart: { ...baseChartOptions.chart, stacked: true },
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "55%" } },
  colors: ["#ef4444", "#10b981"],
  dataLabels: { enabled: false },
  xaxis: { categories: cardsLimitUsage.value.map((c) => c.name), labels: { formatter: (v: number) => formatCurrency(v) } },
  legend: { position: "top" },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

// ============================================================================
// Contas
// ============================================================================
const accountTypeLabels: Record<string, string> = { checking: "Corrente", investment: "Investimento", cash: "Dinheiro" };

const accountsBalanceTrend = ref<{ labels: string[]; data: number[] }>({ labels: [], data: [] });
const accountsBalanceDist = ref<{ name: string; value: number }[]>([]);
const accountsBalanceByType = ref<{ name: string; value: number }[]>([]);
const accountsLoading = ref(false);
const accountsLoaded = ref(false);

const fetchAccountsCharts = async () => {
  if (!currentWorkspace.value || accountsLoaded.value) return;
  accountsLoading.value = true;
  try {
    const wsId = currentWorkspace.value.id;
    const { keys, labels } = monthBuckets.value;
    const results = await Promise.all(
      keys.map((k) => supabase.rpc("get_balances_for_month", { p_month: `${k}-01`, p_workspace_id: wsId }))
    );
    results.forEach((r) => {
      if (r.error) throw r.error;
    });
    const totals = results.map((r) => (r.data || []).reduce((s: number, row: any) => s + (Number(row.saldo_atual) || 0), 0));
    accountsBalanceTrend.value = { labels, data: totals };

    const { data: accs, error: accsErr } = await supabase.from("accounts").select("id, name, type").eq("workspace_id", wsId).eq("archived", false);
    if (accsErr) throw accsErr;
    const balanceMap: Record<string, number> = {};
    (results[results.length - 1]?.data || []).forEach((r: any) => {
      balanceMap[r.account_id] = Number(r.saldo_atual) || 0;
    });
    accountsBalanceDist.value = (accs || [])
      .map((a: any) => ({ name: a.name, value: balanceMap[a.id] || 0 }))
      .filter((a: any) => a.value > 0);

    const byType: Record<string, number> = {};
    (accs || []).forEach((a: any) => {
      const value = balanceMap[a.id] || 0;
      const key = a.type || "checking";
      byType[key] = (byType[key] || 0) + value;
    });
    accountsBalanceByType.value = Object.entries(byType)
      .map(([type, value]) => ({ name: accountTypeLabels[type] || type, value }))
      .filter((t) => t.value > 0);
    accountsLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os saldos das contas.");
  } finally {
    accountsLoading.value = false;
  }
};

const accountsBalanceTrendSeries = computed(() => [{ name: "Saldo total", data: accountsBalanceTrend.value.data }]);
const accountsBalanceTrendOptions = computed(() => ({
  ...baseChartOptions,
  stroke: { curve: "smooth", width: 3 },
  colors: ["#10b981"],
  dataLabels: { enabled: false },
  xaxis: { categories: accountsBalanceTrend.value.labels },
  yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const accountsBalanceDistSeries = computed(() => accountsBalanceDist.value.map((a) => a.value));
const accountsBalanceDistOptions = computed(() => ({
  chart: { fontFamily: "inherit", toolbar: { show: false } },
  labels: accountsBalanceDist.value.map((a) => a.name),
  legend: { position: "bottom" },
  dataLabels: { enabled: false },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const accountsBalanceByTypeSeries = computed(() => [{ name: "Saldo", data: accountsBalanceByType.value.map((t) => t.value) }]);
const accountsBalanceByTypeOptions = computed(() => ({
  ...baseChartOptions,
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "50%", distributed: true } },
  colors: ["#0ea5e9", "#a855f7", "#f59e0b"],
  dataLabels: { enabled: false },
  xaxis: { categories: accountsBalanceByType.value.map((t) => t.name), labels: { formatter: (v: number) => formatCurrency(v) } },
  legend: { show: false },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

// ============================================================================
// Assinaturas
// ============================================================================
const subsMonthlySeries = computed(() => {
  const { keys } = monthBuckets.value;
  const totals: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  sixMonthTx.value.forEach((tx: any) => {
    if (!tx.subscription_id) return;
    const key = tx.date?.slice(0, 7);
    if (!(key in totals)) return;
    totals[key] += Number(tx.amount) || 0;
  });
  return [{ name: "Assinaturas", data: keys.map((k) => totals[k]) }];
});

const subsMonthlyOptions = computed(() => ({
  ...baseChartOptions,
  plotOptions: { bar: { borderRadius: 4, columnWidth: "50%" } },
  colors: ["#a855f7"],
  dataLabels: { enabled: false },
  xaxis: { categories: monthBuckets.value.labels },
  yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const subsActive = ref<{ name: string; amount: number; categories: { name: string; color: string | null } | null }[]>([]);
const subsRankingLoading = ref(false);
const subsRankingLoaded = ref(false);

const fetchSubsRanking = async () => {
  if (!currentWorkspace.value || subsRankingLoaded.value) return;
  subsRankingLoading.value = true;
  try {
    const { data, error: err } = await supabase
      .from("subscriptions")
      .select("name, amount, categories (name, color)")
      .eq("workspace_id", currentWorkspace.value.id)
      .eq("active", true)
      .order("amount", { ascending: false });
    if (err) throw err;
    subsActive.value = (data || []) as any;
    subsRankingLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar o ranking de assinaturas.");
  } finally {
    subsRankingLoading.value = false;
  }
};

const subsRanking = computed(() => subsActive.value.slice(0, 8));
const subsRankingSeries = computed(() => [{ name: "Mensalidade", data: subsRanking.value.map((s) => Number(s.amount) || 0) }]);
const subsRankingOptions = computed(() => ({
  ...baseChartOptions,
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "60%" } },
  colors: ["#a855f7"],
  dataLabels: { enabled: false },
  xaxis: { categories: subsRanking.value.map((s) => s.name), labels: { formatter: (v: number) => formatCurrency(v) } },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const subsByCategory = computed(() => {
  const totals: Record<string, { name: string; color: string; value: number }> = {};
  subsActive.value.forEach((s) => {
    const cat = s.categories;
    const key = cat?.name || "Sem categoria";
    if (!totals[key]) totals[key] = { name: key, color: cat?.color || "#9ca3af", value: 0 };
    totals[key].value += Number(s.amount) || 0;
  });
  return Object.values(totals)
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value);
});

const subsByCategorySeries = computed(() => subsByCategory.value.map((c) => c.value));
const subsByCategoryOptions = computed(() => ({
  chart: { fontFamily: "inherit", toolbar: { show: false } },
  labels: subsByCategory.value.map((c) => c.name),
  colors: subsByCategory.value.map((c) => c.color),
  legend: { position: "bottom" },
  dataLabels: { enabled: false },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

// ============================================================================
// Orçamentos
// ============================================================================
const budgetsSnapshot = ref<any[]>([]);
const budgetsTrend = ref<{ labels: string[]; data: number[] }>({ labels: [], data: [] });
const budgetsLoading = ref(false);
const budgetsLoaded = ref(false);

const fetchBudgetsCharts = async () => {
  if (!currentWorkspace.value || budgetsLoaded.value) return;
  budgetsLoading.value = true;
  try {
    const wsId = currentWorkspace.value.id;
    const { keys, labels } = monthBuckets.value;
    const refDates = keys.map((k) => {
      const [y, m] = k.split("-").map(Number);
      return new Date(y, m - 1, 15).toISOString();
    });
    const results = await Promise.all(
      refDates.map((p_ref) => supabase.rpc("get_budget_status_for_date", { filter_workspace_id: wsId, p_ref }))
    );
    results.forEach((r) => {
      if (r.error) throw r.error;
    });

    // O último ref (mês selecionado no carrossel) alimenta o snapshot
    // "orçado vs gasto" — os outros 5 só o % de uso pro gráfico de tendência.
    budgetsSnapshot.value = (results[results.length - 1]?.data || []).filter((b: any) => b.type === "category" && b.category_type === "expense");

    const pct = results.map((r) => {
      const rows = (r.data || []).filter((b: any) => b.type === "category" && b.category_type === "expense");
      const totalLimit = rows.reduce((s: number, b: any) => s + (Number(b.amount_limit) || 0), 0);
      const totalSpent = rows.reduce((s: number, b: any) => s + (Number(b.current_spent) || 0), 0);
      return totalLimit > 0 ? (totalSpent / totalLimit) * 100 : 0;
    });
    budgetsTrend.value = { labels, data: pct };
    budgetsLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os orçamentos.");
  } finally {
    budgetsLoading.value = false;
  }
};

const budgetsSnapshotSeries = computed(() => [
  { name: "Orçado", data: budgetsSnapshot.value.map((b) => Number(b.amount_limit) || 0) },
  { name: "Gasto", data: budgetsSnapshot.value.map((b) => Number(b.current_spent) || 0) },
]);
const budgetsSnapshotOptions = computed(() => ({
  ...baseChartOptions,
  plotOptions: { bar: { borderRadius: 4, columnWidth: "55%" } },
  colors: ["#94a3b8", "#ef4444"],
  dataLabels: { enabled: false },
  xaxis: { categories: budgetsSnapshot.value.map((b) => b.name) },
  yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
  legend: { position: "top" },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const budgetsByCategorySeries = computed(() => budgetsSnapshot.value.map((b) => Number(b.amount_limit) || 0));
const budgetsByCategoryOptions = computed(() => ({
  chart: { fontFamily: "inherit", toolbar: { show: false } },
  labels: budgetsSnapshot.value.map((b) => b.name),
  colors: budgetsSnapshot.value.map((b) => b.color || "#94a3b8"),
  legend: { position: "bottom" },
  dataLabels: { enabled: false },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const budgetsTrendSeries = computed(() => [{ name: "% do orçamento usado", data: budgetsTrend.value.data.map((v) => Math.round(v * 10) / 10) }]);
const budgetsTrendOptions = computed(() => ({
  ...baseChartOptions,
  stroke: { curve: "smooth", width: 3 },
  colors: ["#f59e0b"],
  dataLabels: { enabled: false },
  xaxis: { categories: budgetsTrend.value.labels },
  yaxis: { labels: { formatter: (v: number) => `${v.toFixed(0)}%` } },
  tooltip: { y: { formatter: (v: number) => `${v.toFixed(1)}%` } },
}));

// ============================================================================
// Tags
// ============================================================================
const tagsRanking = computed(() => {
  const totals: Record<string, { id: string; name: string; color: string; value: number }> = {};
  sixMonthTx.value.forEach((tx: any) => {
    if (tx.type !== "expense") return;
    (tx.transaction_tags || []).forEach((tt: any) => {
      const tag = tt.tags;
      if (!tag) return;
      if (!totals[tag.id]) totals[tag.id] = { id: tag.id, name: tag.name, color: tag.color || "#64748b", value: 0 };
      totals[tag.id].value += Number(tx.amount) || 0;
    });
  });
  return Object.values(totals)
    .filter((t) => t.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
});

const tagsRankingSeries = computed(() => [{ name: "Gasto", data: tagsRanking.value.map((t) => t.value) }]);
const tagsRankingOptions = computed(() => ({
  ...baseChartOptions,
  plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "60%", distributed: true } },
  colors: tagsRanking.value.map((t) => t.color),
  dataLabels: { enabled: false },
  xaxis: { categories: tagsRanking.value.map((t) => `#${t.name}`), labels: { formatter: (v: number) => formatCurrency(v) } },
  legend: { show: false },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const tagsTrendSeries = computed(() => {
  const top5 = tagsRanking.value.slice(0, 5);
  const { keys } = monthBuckets.value;
  return top5.map((t) => {
    const monthTotals: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
    sixMonthTx.value.forEach((tx: any) => {
      if (tx.type !== "expense") return;
      const key = tx.date?.slice(0, 7);
      if (!(key in monthTotals)) return;
      const hasTag = (tx.transaction_tags || []).some((tt: any) => tt.tags?.id === t.id);
      if (hasTag) monthTotals[key] += Number(tx.amount) || 0;
    });
    return { name: `#${t.name}`, data: keys.map((k) => monthTotals[k]) };
  });
});

const tagsTrendOptions = computed(() => ({
  ...baseChartOptions,
  stroke: { curve: "smooth", width: 2 },
  colors: tagsRanking.value.slice(0, 5).map((t) => t.color),
  dataLabels: { enabled: false },
  xaxis: { categories: monthBuckets.value.labels },
  yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
  legend: { position: "top" },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

// ============================================================================
// Categorias
// ============================================================================
const categoriesCurrentMonth = computed(() => {
  const currentKey = monthBuckets.value.keys[monthBuckets.value.keys.length - 1];
  const totals: Record<string, { name: string; color: string; value: number }> = {};
  sixMonthTx.value.forEach((tx: any) => {
    if (tx.type !== "expense") return;
    const key = tx.date?.slice(0, 7);
    if (key !== currentKey) return;
    const cat = tx.categories;
    const id = cat?.id || "sem-categoria";
    if (!totals[id]) totals[id] = { name: cat?.name || "Sem categoria", color: cat?.color || "#9ca3af", value: 0 };
    totals[id].value += Number(tx.amount) || 0;
  });
  return Object.values(totals)
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value);
});

const categoriesCurrentMonthSeries = computed(() => categoriesCurrentMonth.value.map((c) => c.value));
const categoriesCurrentMonthOptions = computed(() => ({
  chart: { fontFamily: "inherit", toolbar: { show: false } },
  labels: categoriesCurrentMonth.value.map((c) => c.name),
  colors: categoriesCurrentMonth.value.map((c) => c.color),
  legend: { position: "bottom" },
  dataLabels: { enabled: false },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const categoriesTop5 = computed(() => {
  const totals: Record<string, { id: string; name: string; color: string; value: number }> = {};
  sixMonthTx.value.forEach((tx: any) => {
    if (tx.type !== "expense") return;
    const cat = tx.categories;
    const id = cat?.id || "sem-categoria";
    if (!totals[id]) totals[id] = { id, name: cat?.name || "Sem categoria", color: cat?.color || "#9ca3af", value: 0 };
    totals[id].value += Number(tx.amount) || 0;
  });
  return Object.values(totals)
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);
});

const categoriesTrendSeries = computed(() => {
  const top5 = categoriesTop5.value;
  const { keys } = monthBuckets.value;
  return top5.map((c) => {
    const monthTotals: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
    sixMonthTx.value.forEach((tx: any) => {
      if (tx.type !== "expense") return;
      const key = tx.date?.slice(0, 7);
      if (!(key in monthTotals)) return;
      const cid = tx.categories?.id || "sem-categoria";
      if (cid === c.id) monthTotals[key] += Number(tx.amount) || 0;
    });
    return { name: c.name, data: keys.map((k) => monthTotals[k]) };
  });
});

const categoriesTrendOptions = computed(() => ({
  ...baseChartOptions,
  stroke: { curve: "smooth", width: 2 },
  colors: categoriesTop5.value.map((c) => c.color),
  dataLabels: { enabled: false },
  xaxis: { categories: monthBuckets.value.labels },
  yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
  legend: { position: "top" },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

// ============================================================================
// Carrega os dados da aba na primeira vez que ela é aberta (cada seção tem
// seu próprio flag "loaded" pra não refazer a mesma query ao trocar de aba
// e voltar).
// ============================================================================
const loadSection = (section: Section) => {
  if (!currentWorkspace.value) return;
  if (section === "overview") {
    fetchOverviewCharts();
  } else if (section === "cards") {
    fetchSixMonthTx();
    fetchCardsLimitUsage();
  } else if (section === "accounts") {
    fetchAccountsCharts();
  } else if (section === "subscriptions") {
    fetchSixMonthTx();
    fetchSubsRanking();
  } else if (section === "budgets") {
    fetchBudgetsCharts();
  } else if (section === "tags" || section === "categories") {
    fetchSixMonthTx();
  }
};

watch([activeSection, currentWorkspace], ([section]) => loadSection(section), { immediate: true });

// Mês trocado no carrossel — invalida o cache das seções filtradas por mês
// (limite de cartão e ranking de assinaturas ativas são "agora", não
// dependem do mês selecionado) e recarrega a aba aberta.
watch(selectedMonth, () => {
  sixMonthTxLoaded.value = false;
  accountsLoaded.value = false;
  budgetsLoaded.value = false;
  overviewLoaded.value = false;
  loadSection(activeSection.value);
});
</script>
