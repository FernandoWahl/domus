<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Gráficos">
      <MonthCarousel v-model="selectedMonth" full-width />
    </PageBreadcrumb>
    <PageCard bare>
      <div class="lg:grid lg:gap-7" :class="railCollapsed ? 'lg:grid-cols-[2.75rem_minmax(0,1fr)]' : 'lg:grid-cols-[12.5rem_minmax(0,1fr)]'">
      <!-- Computador: menu lateral com os gráficos agrupados (recolhível: só ícones) -->
      <nav aria-label="Gráficos" class="hidden lg:flex lg:flex-col lg:gap-4">
        <button
          type="button"
          class="flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/[0.05] dark:hover:text-white"
          :aria-expanded="!railCollapsed"
          :title="railCollapsed ? 'Expandir menu' : 'Recolher menu'"
          @click="toggleRail"
        >
          <svg class="h-4 w-4 shrink-0 transition-transform" :class="railCollapsed ? 'rotate-180' : ''" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 17-5-5 5-5M18 17l-5-5 5-5" /></svg>
          <span v-if="!railCollapsed">Recolher</span>
        </button>
        <div v-for="group in sectionGroups" :key="group.title" class="flex flex-col gap-0.5">
          <span v-if="!railCollapsed" class="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">{{ group.title }}</span>
          <span v-else class="mx-2 mb-1 h-px bg-gray-200 dark:bg-white/[0.08]" aria-hidden="true"></span>
          <button
            v-for="option in group.items"
            :key="option.value"
            type="button"
            :aria-current="activeSection === option.value ? 'page' : undefined"
            :aria-label="railCollapsed ? option.label : undefined"
            :title="railCollapsed ? `${group.title}: ${option.label}` : undefined"
            class="flex h-9 items-center gap-2 rounded-lg text-left text-sm transition-colors"
            :class="[
              railCollapsed ? 'justify-center px-0' : 'px-2.5',
              activeSection === option.value
                ? 'bg-brand-500/10 font-semibold text-brand-700 dark:text-brand-300'
                : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/[0.05]',
            ]"
            @click="activeSection = option.value"
          >
            <VIcon :name="option.icon" class="h-3.5 w-3.5 shrink-0" :class="railCollapsed ? '' : 'opacity-70'" />
            <span v-if="!railCollapsed">{{ option.label }}</span>
          </button>
        </div>
      </nav>

      <div class="min-w-0">
      <div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <!-- Celular/tablet: um botão abre a folha agrupada -->
        <button
          type="button"
          class="flex h-12 items-center gap-2.5 rounded-xl border border-gray-300 bg-white px-3.5 text-left dark:border-gray-700 dark:bg-gray-900 sm:min-w-[15rem] lg:hidden"
          @click="showSectionSheet = true"
        >
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-[11px] text-gray-500 dark:text-gray-400">{{ activeGroup.title }}</span>
            <span class="truncate text-[15px] font-semibold text-gray-900 dark:text-white">{{ activeOption.label }}</span>
          </span>
          <svg class="h-4 w-4 shrink-0 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <h2 class="hidden text-base font-semibold text-gray-800 dark:text-white/90 lg:block">{{ activeOption.label }}</h2>
      </div>

      <!-- Resumo -->
      <div v-if="activeSection === 'overview'" :class="chartGridClass">
        <ChartCard
          title="Entradas e saídas"
          :subtitle="overviewLoaded ? `Saldo atual ${formatCurrency(overviewBalance)}` : undefined"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && cashFlowIsEmpty"
          empty-message="Nada lançado nos últimos 6 meses."
        >
          <apexchart type="bar" height="280" :options="cashFlowOptions" :series="cashFlowSeries" />
        </ChartCard>
        <ChartCard
          :title="`Maiores gastos de ${monthName}`"
          :loading="overviewLoading"
          :empty="!overviewLoading && overviewCategoryRanking.length === 0"
          empty-message="Nenhum gasto categorizado neste mês."
        >
          <apexchart type="bar" height="280" :options="overviewCategoryOptions" :series="overviewCategorySeries" />
        </ChartCard>
        <ChartCard
          :title="`Despesas por tipo em ${monthName}`"
          :subtitle="overviewRecurrenceTotal ? formatCurrency(overviewRecurrenceTotal) : undefined"
          :loading="overviewLoading"
          :empty="!overviewLoading && overviewRecurrenceTotal === 0"
          empty-message="Nenhuma despesa neste mês."
        >
          <apexchart type="donut" height="280" :options="overviewRecurrenceOptions" :series="overviewRecurrenceSeries" />
        </ChartCard>
      </div>

      <!-- Receitas -->
      <div v-else-if="activeSection === 'income'" :class="chartGridClass">
        <ChartCard
          title="Receitas por mês"
          :subtitle="incomeMonthTotal ? `${formatCurrency(incomeMonthTotal)} em ${monthName}` : undefined"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && incomeTrendIsEmpty"
          empty-message="Nenhuma receita nos últimos 6 meses."
        >
          <apexchart type="bar" height="280" :options="incomeTrendOptions" :series="incomeTrendSeries" />
        </ChartCard>
        <ChartCard
          :title="`De onde veio em ${monthName}`"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && incomeByCategory.length === 0"
          empty-message="Nenhuma receita neste mês."
        >
          <apexchart type="bar" height="280" :options="incomeByCategoryOptions" :series="incomeByCategorySeries" />
        </ChartCard>
      </div>

      <!-- Compromissos futuros (parcelas e fixas já lançadas) -->
      <div v-else-if="activeSection === 'commitments'" :class="chartGridClass">
        <ChartCard
          title="Já comprometido nos próximos meses"
          :subtitle="commitmentsTotal ? `${formatCurrency(commitmentsTotal)} em 6 meses` : undefined"
          :loading="commitmentsLoading"
          :empty="!commitmentsLoading && commitmentsTotal === 0"
          empty-message="Nenhuma despesa pendente nos próximos meses."
        >
          <apexchart type="bar" height="280" :options="commitmentsOptions" :series="commitmentsSeries" />
        </ChartCard>
        <ChartCard
          title="Parcelamentos em aberto"
          subtitle="quanto falta pagar"
          :loading="commitmentsLoading"
          :empty="!commitmentsLoading && openInstallments.length === 0"
          empty-message="Nenhum parcelamento em aberto."
        >
          <apexchart type="bar" height="280" :options="openInstallmentsOptions" :series="openInstallmentsSeries" />
        </ChartCard>
      </div>

      <!-- Metas -->
      <div v-else-if="activeSection === 'goals'" class="grid grid-cols-1 gap-6">
        <ChartCard
          title="Progresso das metas"
          :subtitle="goalsProgress.length ? `${goalsDoneCount} de ${goalsProgress.length} concluídas` : undefined"
          :loading="goalsLoading"
          :empty="!goalsLoading && goalsProgress.length === 0"
          empty-message="Nenhuma meta cadastrada."
        >
          <apexchart type="bar" :height="goalsChartHeight" :options="goalsOptions" :series="goalsSeries" />
        </ChartCard>
      </div>

      <!-- Dívidas (A pagar) -->
      <div v-else-if="activeSection === 'debts'" :class="chartGridClass">
        <ChartCard
          title="Evolução das dívidas por tipo"
          :subtitle="debtsLoaded ? `hoje ${formatCurrency(debtsTotal)}` : undefined"
          :loading="debtsLoading"
          :empty="!debtsLoading && debtsRanking.length === 0"
          empty-message="Nenhuma dívida em aberto."
        >
          <DebtEvolutionChart :payables="debtsData" :today="todayKey" />
        </ChartCard>
        <ChartCard
          title="A pagar por mês"
          subtitle="próximos 12 meses"
          :loading="debtsLoading"
          :empty="!debtsLoading && debtsRanking.length === 0"
          empty-message="Nada a vencer."
        >
          <DebtUpcomingChart :payables="debtsData" :today="todayKey" />
        </ChartCard>
        <ChartCard
          v-for="f in debtsFinancings"
          :key="f.id"
          :title="`Juros × amortização · ${f.description ? `${f.creditor} · ${f.description}` : f.creditor}`"
          subtitle="parcela sem seguro e taxa"
          :loading="debtsLoading"
        >
          <FinancingSplitChart :payable="f" :today="todayKey" />
        </ChartCard>
        <ChartCard
          title="Maiores dívidas"
          subtitle="saldo hoje"
          :loading="debtsLoading"
          :empty="!debtsLoading && debtsRanking.length === 0"
          empty-message="Nenhuma dívida em aberto."
        >
          <apexchart type="bar" :height="debtsRankingHeight" :options="debtsRankingOptions" :series="debtsRankingSeries" />
        </ChartCard>
      </div>

      <!-- A receber -->
      <div v-else-if="activeSection === 'receivables'" :class="chartGridClass">
        <ChartCard
          title="Falta receber por pessoa"
          :subtitle="receivablesTotal ? formatCurrency(receivablesTotal) : undefined"
          :loading="receivablesLoading"
          :empty="!receivablesLoading && receivablesByPerson.length === 0"
          empty-message="Nada a receber."
        >
          <apexchart type="bar" height="280" :options="receivablesByPersonOptions" :series="receivablesByPersonSeries" />
        </ChartCard>
        <ChartCard
          title="Recebido por mês"
          :subtitle="receivedMonthTotal ? `${formatCurrency(receivedMonthTotal)} em ${monthName}` : undefined"
          :loading="receivablesLoading"
          :empty="!receivablesLoading && receivedByMonth.every((v) => v === 0)"
          empty-message="Nenhum recebimento nesse período."
        >
          <apexchart type="bar" height="280" :options="receivedByMonthOptions" :series="receivedByMonthSeries" />
        </ChartCard>
      </div>

      <!-- Cartão -->
      <div v-else-if="activeSection === 'cards'" :class="chartGridClass">
        <ChartCard
          title="Gasto no cartão por mês"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && cardsTrendIsEmpty"
          empty-message="Nenhuma compra no cartão nos últimos 6 meses."
        >
          <apexchart type="bar" height="280" :options="cardsInvoiceTrendOptions" :series="cardsInvoiceTrendSeries" />
        </ChartCard>
        <ChartCard
          title="Limite usado por cartão"
          subtitle="inclui parcelas futuras"
          :loading="cardsLimitLoading"
          :empty="!cardsLimitLoading && cardsLimitUsage.length === 0"
          empty-message="Nenhum cartão cadastrado."
        >
          <apexchart type="bar" height="280" :options="cardsLimitOptions" :series="cardsLimitSeries" />
        </ChartCard>
      </div>

      <!-- Contas -->
      <div v-else-if="activeSection === 'accounts'" :class="chartGridClass">
        <ChartCard
          title="Saldo total no fim de cada mês"
          :subtitle="accountsExcludedCount ? `sem ${accountsExcludedCount} ${accountsExcludedCount === 1 ? 'conta fora dos totais' : 'contas fora dos totais'}` : undefined"
          :loading="accountsLoading"
        >
          <apexchart type="line" height="280" :options="accountsBalanceTrendOptions" :series="accountsBalanceTrendSeries" />
        </ChartCard>
        <ChartCard
          title="Onde está o dinheiro"
          :loading="accountsLoading"
          :empty="!accountsLoading && accountsBalanceDist.length === 0"
          empty-message="Nenhuma conta com saldo pra mostrar."
        >
          <apexchart type="donut" height="280" :options="accountsBalanceDistOptions" :series="accountsBalanceDistSeries" />
        </ChartCard>
        <ChartCard
          title="Saldo por tipo de conta"
          :loading="accountsLoading"
          :empty="!accountsLoading && accountsBalanceByType.length === 0"
          empty-message="Nenhuma conta com saldo pra mostrar."
        >
          <apexchart type="bar" height="220" :options="accountsBalanceByTypeOptions" :series="accountsBalanceByTypeSeries" />
        </ChartCard>
      </div>

      <!-- Assinaturas -->
      <div v-else-if="activeSection === 'subscriptions'" :class="chartGridClass">
        <ChartCard
          title="Gasto mensal com assinaturas"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && subsTrendIsEmpty"
          empty-message="Nenhuma assinatura lançada nos últimos 6 meses."
        >
          <apexchart type="bar" height="280" :options="subsMonthlyOptions" :series="subsMonthlySeries" />
        </ChartCard>
        <ChartCard
          title="Assinaturas ativas mais caras"
          :subtitle="subsActiveTotal ? `${formatCurrency(subsActiveTotal)} por mês` : undefined"
          :loading="subsRankingLoading"
          :empty="!subsRankingLoading && subsRanking.length === 0"
          empty-message="Nenhuma assinatura ativa."
        >
          <apexchart type="bar" height="280" :options="subsRankingOptions" :series="subsRankingSeries" />
        </ChartCard>
        <ChartCard
          title="Assinaturas por categoria"
          :loading="subsRankingLoading"
          :empty="!subsRankingLoading && subsByCategory.length === 0"
          empty-message="Nenhuma assinatura ativa."
        >
          <apexchart type="donut" height="280" :options="subsByCategoryOptions" :series="subsByCategorySeries" />
        </ChartCard>
      </div>

      <!-- Orçamentos -->
      <div v-else-if="activeSection === 'budgets'" :class="chartGridClass">
        <ChartCard
          :title="`Gasto × orçado em ${monthName}`"
          :subtitle="budgetsOverCount ? `${budgetsOverCount} acima do orçado` : undefined"
          :loading="budgetsLoading"
          :empty="!budgetsLoading && budgetsSnapshot.length === 0"
          empty-message="Nenhum orçamento de despesa por categoria."
        >
          <apexchart type="bar" :height="budgetsChartHeight" :options="budgetsSnapshotOptions" :series="budgetsSnapshotSeries" />
        </ChartCard>
        <ChartCard
          title="% do orçamento usado por mês"
          :loading="budgetsLoading"
          :empty="!budgetsLoading && budgetsSnapshot.length === 0"
          empty-message="Nenhum orçamento de despesa por categoria."
        >
          <apexchart type="line" height="280" :options="budgetsTrendOptions" :series="budgetsTrendSeries" />
        </ChartCard>
      </div>

      <!-- Tags -->
      <div v-else-if="activeSection === 'tags'" :class="chartGridClass">
        <ChartCard
          title="Gasto por tag nos últimos 6 meses"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && tagsRanking.length === 0"
          empty-message="Nenhuma despesa com tag nesse período."
        >
          <apexchart type="bar" height="280" :options="tagsRankingOptions" :series="tagsRankingSeries" />
        </ChartCard>
        <ChartCard
          title="Evolução das 5 maiores tags"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && tagsRanking.length === 0"
          empty-message="Nenhuma despesa com tag nesse período."
        >
          <apexchart type="line" height="280" :options="tagsTrendOptions" :series="tagsTrendSeries" />
        </ChartCard>
      </div>

      <!-- Categorias -->
      <div v-else-if="activeSection === 'categories'" :class="chartGridClass">
        <ChartCard
          :title="`Gasto por categoria em ${monthName}`"
          :subtitle="categoriesMonthTotal ? formatCurrency(categoriesMonthTotal) : undefined"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && categoriesCurrentMonth.length === 0"
          empty-message="Nenhuma despesa nesse mês."
        >
          <apexchart type="bar" height="280" :options="categoriesCurrentMonthOptions" :series="categoriesCurrentMonthSeries" />
        </ChartCard>
        <ChartCard
          title="Evolução das 5 maiores categorias"
          :loading="sixMonthTxLoading"
          :empty="!sixMonthTxLoading && categoriesTop5.length === 0"
          empty-message="Nenhuma despesa nesse período."
        >
          <apexchart type="line" height="280" :options="categoriesTrendOptions" :series="categoriesTrendSeries" />
        </ChartCard>
      </div>
      </div>
      </div>
    </PageCard>

    <ActionSheet :show="showSectionSheet" title="Gráficos" @close="showSectionSheet = false">
      <div class="flex flex-col gap-4 pb-2">
        <div v-for="group in sectionGroups" :key="group.title" class="flex flex-col gap-1.5">
          <span class="px-1 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">{{ group.title }}</span>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="option in group.items"
              :key="option.value"
              type="button"
              class="flex h-11 items-center gap-2 rounded-xl border px-4 text-sm transition-colors"
              :class="activeSection === option.value
                ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-700 dark:text-brand-300'
                : 'border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300'"
              @click="activeSection = option.value; showSectionSheet = false"
            >
              <VIcon :name="option.icon" class="h-3.5 w-3.5 shrink-0 opacity-70" />
              {{ option.label }}
            </button>
          </div>
        </div>
      </div>
    </ActionSheet>
  </AdminLayout>
</template>

<script setup lang="ts">
// Gráficos. Regras de dado:
// - Pagamento de fatura (categorias "Pagamento Cartão"/"Pagamento
//   Antecipado") não é gasto nem entrada: a compra no cartão já conta. Sem
//   esse filtro o gasto do mês saía dobrado.
// - Estorno no cartão abate o gasto do cartão, mas não é "entrada" de dinheiro.
// - Limite usado soma todas as faturas não pagas (abertas e fechadas), já que
//   parcelas futuras ocupam limite.
// - Totais de contas ignoram as marcadas "fora dos totais" e arquivadas.
// Visual: tema e paleta validados em @/utils/chartTheme.
import { ref, computed, watch } from "vue";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import { monthRange } from "@/utils/dateRange";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import ChartCard from "@/components/common/ChartCard.vue";
import DebtEvolutionChart from "@/components/payables/DebtEvolutionChart.vue";
import DebtUpcomingChart from "@/components/payables/DebtUpcomingChart.vue";
import FinancingSplitChart from "@/components/payables/FinancingSplitChart.vue";
import { loadChartPayables } from "@/components/payables/chartData";
import { KIND_GROUPS, currentBalances, type ChartPayable } from "@/utils/payableCharts";
import MonthCarousel from "@/components/common/MonthCarousel.vue";
import PageCard from "@/components/ui/PageCard.vue";
import ActionSheet from "@/components/common/ActionSheet.vue";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { storeToRefs } from "pinia";
import {
  CRITICAL_COLOR,
  OTHER_COLOR,
  SERIES_COLORS,
  baseChartOptions,
  donutOptions,
  foldSlices,
  formatCurrency,
  formatCurrencyShort,
  lineOptions,
  shortMonthLabel,
} from "@/utils/chartTheme";

/* eslint-disable @typescript-eslint/no-explicit-any -- linhas cruas do Supabase (sem tipos gerados) */

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { error } = useNotification();

type Section = "overview" | "income" | "commitments" | "cards" | "accounts" | "subscriptions" | "budgets" | "goals" | "tags" | "categories" | "debts" | "receivables";

const activeSection = ref<Section>("overview");
const showSectionSheet = ref(false);

// Menu lateral recolhido (só ícones) — lembrado neste navegador.
const RAIL_KEY = "domus.graphs.railCollapsed";
const readRail = () => {
  try {
    return localStorage.getItem(RAIL_KEY) === "1";
  } catch {
    return false;
  }
};
const railCollapsed = ref(readRail());
const toggleRail = () => {
  railCollapsed.value = !railCollapsed.value;
  try {
    localStorage.setItem(RAIL_KEY, railCollapsed.value ? "1" : "0");
  } catch {
    // sem armazenamento (aba anônima etc.): vale só nesta visita
  }
};
// Com o menu recolhido sobra largura para 2 colunas já em telas médias.
const chartGridClass = computed(() => ["grid grid-cols-1 gap-6", railCollapsed.value ? "lg:grid-cols-2" : "xl:grid-cols-2"]);
const sectionOptions: { value: Section; label: string; icon: string }[] = [
  { value: "overview", label: "Resumo", icon: "md-dashboard" },
  { value: "income", label: "Receitas", icon: "fa-plus-circle" },
  { value: "commitments", label: "Compromissos", icon: "fa-clipboard-list" },
  { value: "cards", label: "Cartão", icon: "fa-credit-card" },
  { value: "accounts", label: "Contas", icon: "fa-university" },
  { value: "subscriptions", label: "Assinaturas", icon: "fa-sync-alt" },
  { value: "budgets", label: "Orçamentos", icon: "fa-chart-pie" },
  { value: "goals", label: "Metas", icon: "fa-flag" },
  { value: "tags", label: "Tags", icon: "fa-tag" },
  { value: "categories", label: "Categorias", icon: "fa-folder" },
  { value: "debts", label: "Dívidas", icon: "md-requestquote" },
  { value: "receivables", label: "A receber", icon: "md-handshake" },
];

// Menu agrupado (lateral no computador, folha no celular).
const SECTION_GROUPS: { title: string; items: Section[] }[] = [
  { title: "Visão geral", items: ["overview", "commitments"] },
  { title: "Dinheiro do mês", items: ["income", "categories", "tags"] },
  { title: "Contas e cartões", items: ["accounts", "cards"] },
  { title: "Planejamento", items: ["budgets", "goals", "subscriptions", "debts", "receivables"] },
];
const optionByValue = Object.fromEntries(sectionOptions.map((o) => [o.value, o])) as Record<Section, (typeof sectionOptions)[number]>;
const sectionGroups = SECTION_GROUPS.map((g) => ({ title: g.title, items: g.items.map((v) => optionByValue[v]) }));
const activeOption = computed(() => optionByValue[activeSection.value]);
const activeGroup = computed(() => sectionGroups.find((g) => g.items.some((o) => o.value === activeSection.value)) ?? sectionGroups[0]);

// Pernas do pagamento de fatura (e da entrada do parcelamento de fatura).
const CARD_PAYMENT_CATEGORIES = new Set(["Pagamento Cartão", "Pagamento Antecipado"]);
const isCardPaymentLeg = (tx: any) => CARD_PAYMENT_CATEGORIES.has(tx.categories?.name);

// Últimos 6 meses terminando no mês selecionado (incluindo ele), do mais
// antigo pro mais recente.
const selectedMonth = ref(new Date());
const monthName = computed(() => selectedMonth.value.toLocaleString("pt-BR", { month: "long" }));

const monthBuckets = computed(() => {
  const ref_ = selectedMonth.value;
  const keys: string[] = [];
  const labels: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(ref_.getFullYear(), ref_.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    labels.push(shortMonthLabel(d));
  }
  return { keys, labels };
});

const emptyBuckets = () => Object.fromEntries(monthBuckets.value.keys.map((k) => [k, 0])) as Record<string, number>;

// Barras verticais por mês (uma ou duas séries).
const monthColumnsOptions = (colors: string[]) => {
  const base = baseChartOptions();
  return {
    ...base,
    plotOptions: { bar: { borderRadius: 4, borderRadiusApplication: "end" as const, columnWidth: "55%" } },
    colors,
    xaxis: { categories: monthBuckets.value.labels, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { formatter: (v: number) => formatCurrencyShort(v) } },
    legend: { ...base.legend, position: "top" as const, horizontalAlign: "left" as const },
  };
};

// Barras horizontais (ranking), cor por item.
const rankingOptions = (labels: string[], colors: string[]) => {
  const base = baseChartOptions();
  return {
    ...base,
    plotOptions: { bar: { horizontal: true, borderRadius: 4, borderRadiusApplication: "end" as const, barHeight: "62%", distributed: true } },
    colors,
    xaxis: { categories: labels, labels: { formatter: (v: string) => formatCurrencyShort(Number(v)) }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { maxWidth: 140 } },
    legend: { show: false },
  };
};

// ============================================================================
// Dataset compartilhado: transações dos últimos 6 meses — alimenta Resumo
// (entradas e saídas), Cartão, Assinaturas, Tags e Categorias.
// ============================================================================
const sixMonthTx = ref<any[]>([]);
const sixMonthTxLoading = ref(false);
const sixMonthTxLoaded = ref(false);

const fetchSixMonthTx = async () => {
  if (!currentWorkspace.value || sixMonthTxLoaded.value) return;
  sixMonthTxLoading.value = true;
  try {
    const ref_ = selectedMonth.value;
    const first = new Date(ref_.getFullYear(), ref_.getMonth() - 5, 1);
    const start = monthRange(first.getFullYear(), first.getMonth()).start;
    const end = monthRange(ref_.getFullYear(), ref_.getMonth()).end;
    const { data, error: err } = await supabase
      .from("transactions")
      .select("amount, fees, type, date, credit_card_id, subscription_id, categories:category_resolved(id, name, color), transaction_tags ( tags (id, name, color) )")
      .eq("workspace_id", currentWorkspace.value.id)
      .gte("date", start)
      .lte("date", end)
      .order("date", { ascending: true });
    if (err) throw err;
    sixMonthTx.value = (data || []).filter((tx: any) => !isCardPaymentLeg(tx));
    sixMonthTxLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar as transações.");
  } finally {
    sixMonthTxLoading.value = false;
  }
};

const expenseValue = (tx: any) => Math.abs(Number(tx.amount) || 0) + Math.abs(Number(tx.fees) || 0);
const incomeValue = (tx: any) => Math.abs(Number(tx.amount) || 0) - Math.abs(Number(tx.fees) || 0);
const monthKeyOf = (tx: any) => String(tx.date || "").slice(0, 7);

// ============================================================================
// Resumo
// ============================================================================
const overviewCategoryRanking = ref<{ name: string; color: string; total: number }[]>([]);
const overviewBalance = ref(0);
const overviewRecurrence = ref({ fixa: 0, parcelada: 0, variavel: 0 });
const overviewLoading = ref(false);
const overviewLoaded = ref(false);

const fetchOverviewCharts = async () => {
  if (!currentWorkspace.value || overviewLoaded.value) return;
  overviewLoading.value = true;
  try {
    const wsId = currentWorkspace.value.id;
    const ref_ = selectedMonth.value;
    const range = monthRange(ref_.getFullYear(), ref_.getMonth());
    const monthParam = `${ref_.getFullYear()}-${String(ref_.getMonth() + 1).padStart(2, "0")}-01`;

    const [categorySpendingRes, categoriesRes, txRes, balancesRes, accountsRes] = await Promise.all([
      supabase.rpc("get_monthly_category_spending", { p_workspace_id: wsId, p_month: monthParam }),
      supabase.from("categories_resolved").select("id, name, color, type").eq("workspace_id", wsId),
      supabase
        .from("transactions")
        .select("amount, fees, type, installment_group_id, recurrence_id, subscription_id, categories:category_resolved(name)")
        .eq("workspace_id", wsId)
        .eq("type", "expense")
        .gte("date", range.start)
        .lte("date", range.end),
      supabase.rpc("get_balances_for_month", { p_month: monthParam, p_workspace_id: wsId }),
      supabase.from("accounts").select("id, exclude_from_totals, archived").eq("workspace_id", wsId),
    ]);
    if (categorySpendingRes.error) throw categorySpendingRes.error;
    if (categoriesRes.error) throw categoriesRes.error;
    if (txRes.error) throw txRes.error;
    if (balancesRes.error) throw balancesRes.error;
    if (accountsRes.error) throw accountsRes.error;

    const categoriesById: Record<string, any> = {};
    (categoriesRes.data || []).forEach((c: any) => {
      categoriesById[c.id] = c;
    });
    overviewCategoryRanking.value = (categorySpendingRes.data || [])
      .map((item: any) => {
        const cat = categoriesById[item.category_id];
        if (!cat || cat.type === "income" || CARD_PAYMENT_CATEGORIES.has(cat.name)) return null;
        return { name: cat.name, color: cat.color || OTHER_COLOR, total: Number(item.total_amount) || 0 };
      })
      .filter((c: any) => c && c.total > 0)
      .sort((a: any, b: any) => b.total - a.total)
      .slice(0, 6);

    const recurrence = { fixa: 0, parcelada: 0, variavel: 0 };
    (txRes.data || []).forEach((tx: any) => {
      if (isCardPaymentLeg(tx)) return;
      const value = expenseValue(tx);
      if (tx.installment_group_id) recurrence.parcelada += value;
      else if (tx.subscription_id || tx.recurrence_id) recurrence.fixa += value;
      else recurrence.variavel += value;
    });
    overviewRecurrence.value = recurrence;

    const included = new Set((accountsRes.data || []).filter((a: any) => !a.exclude_from_totals && !a.archived).map((a: any) => a.id));
    overviewBalance.value = (balancesRes.data || [])
      .filter((r: any) => included.has(r.account_id))
      .reduce((s: number, r: any) => s + (Number(r.saldo_atual) || 0), 0);
    overviewLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar o resumo.");
  } finally {
    overviewLoading.value = false;
  }
};

// Entradas (só dinheiro que entrou em conta) × saídas (despesas de conta e
// cartão), 6 meses.
const cashFlowSeries = computed(() => {
  const incomes = emptyBuckets();
  const expenses = emptyBuckets();
  sixMonthTx.value.forEach((tx: any) => {
    const key = monthKeyOf(tx);
    if (!(key in incomes)) return;
    if (tx.type === "income" && !tx.credit_card_id) incomes[key] += incomeValue(tx);
    else if (tx.type === "expense") expenses[key] += expenseValue(tx);
  });
  const { keys } = monthBuckets.value;
  return [
    { name: "Entradas", data: keys.map((k) => incomes[k]) },
    { name: "Saídas", data: keys.map((k) => expenses[k]) },
  ];
});
const cashFlowIsEmpty = computed(() => cashFlowSeries.value.every((s) => s.data.every((v) => v === 0)));
const cashFlowOptions = computed(() => monthColumnsOptions([SERIES_COLORS[2], SERIES_COLORS[1]]));

const overviewCategorySeries = computed(() => [{ name: "Gasto", data: overviewCategoryRanking.value.map((c) => c.total) }]);
const overviewCategoryOptions = computed(() =>
  rankingOptions(overviewCategoryRanking.value.map((c) => c.name), overviewCategoryRanking.value.map((c) => c.color))
);

const overviewRecurrenceTotal = computed(() => overviewRecurrence.value.fixa + overviewRecurrence.value.parcelada + overviewRecurrence.value.variavel);
const overviewRecurrenceSeries = computed(() => [overviewRecurrence.value.variavel, overviewRecurrence.value.fixa, overviewRecurrence.value.parcelada]);
const overviewRecurrenceOptions = computed(() => ({
  ...donutOptions(),
  labels: ["Variáveis", "Fixas e assinaturas", "Parceladas"],
  colors: [SERIES_COLORS[0], SERIES_COLORS[1], SERIES_COLORS[2]],
  plotOptions: { pie: { donut: { size: "68%" } } },
}));

// ============================================================================
// Receitas (dinheiro que entrou em conta; estorno de cartão não conta)
// ============================================================================
const isAccountIncome = (tx: any) => tx.type === "income" && !tx.credit_card_id;

const incomeTrendSeries = computed(() => [{ name: "Receitas", data: cashFlowSeries.value[0].data }]);
const incomeTrendIsEmpty = computed(() => incomeTrendSeries.value[0].data.every((v) => v === 0));
const incomeMonthTotal = computed(() => incomeTrendSeries.value[0].data[incomeTrendSeries.value[0].data.length - 1] || 0);
const incomeTrendOptions = computed(() => ({ ...monthColumnsOptions([SERIES_COLORS[2]]), legend: { show: false } }));

const incomeByCategory = computed(() => {
  const currentKey = monthBuckets.value.keys[monthBuckets.value.keys.length - 1];
  const totals: Record<string, { name: string; color: string; value: number }> = {};
  sixMonthTx.value.forEach((tx: any) => {
    if (!isAccountIncome(tx) || monthKeyOf(tx) !== currentKey) return;
    const cat = tx.categories;
    const id = cat?.id || "sem-categoria";
    if (!totals[id]) totals[id] = { name: cat?.name || "Sem categoria", color: cat?.color || OTHER_COLOR, value: 0 };
    totals[id].value += incomeValue(tx);
  });
  return foldSlices(Object.values(totals).filter((c) => c.value > 0), 6);
});
const incomeByCategorySeries = computed(() => [{ name: "Recebido", data: incomeByCategory.value.map((c) => c.value) }]);
const incomeByCategoryOptions = computed(() =>
  rankingOptions(incomeByCategory.value.map((c) => c.name), incomeByCategory.value.map((c) => c.color || OTHER_COLOR))
);

// ============================================================================
// Compromissos: despesas pendentes do mês escolhido em diante (6 meses)
// ============================================================================
const commitmentsRows = ref<any[]>([]);
const commitmentsLoading = ref(false);
const commitmentsLoaded = ref(false);

const forwardBuckets = computed(() => {
  const ref_ = selectedMonth.value;
  const keys: string[] = [];
  const labels: string[] = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(ref_.getFullYear(), ref_.getMonth() + i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    labels.push(shortMonthLabel(d));
  }
  return { keys, labels };
});

const fetchCommitments = async () => {
  if (!currentWorkspace.value || commitmentsLoaded.value) return;
  commitmentsLoading.value = true;
  try {
    const ref_ = selectedMonth.value;
    const last = new Date(ref_.getFullYear(), ref_.getMonth() + 5, 1);
    const { data, error: err } = await supabase
      .from("transactions")
      .select("amount, fees, date, merchant_name, recurrence_id, installment_group_id, installment_number, installment_total, subscription_id, categories:category_resolved(name)")
      .eq("workspace_id", currentWorkspace.value.id)
      .eq("type", "expense")
      .eq("done", false)
      .gte("date", monthRange(ref_.getFullYear(), ref_.getMonth()).start)
      .lte("date", monthRange(last.getFullYear(), last.getMonth()).end);
    if (err) throw err;
    commitmentsRows.value = (data || []).filter((tx: any) => !isCardPaymentLeg(tx));
    commitmentsLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os compromissos.");
  } finally {
    commitmentsLoading.value = false;
  }
};

const commitmentsSeries = computed(() => {
  const { keys } = forwardBuckets.value;
  const make = () => Object.fromEntries(keys.map((k) => [k, 0])) as Record<string, number>;
  const installments = make();
  const fixed = make();
  const others = make();
  commitmentsRows.value.forEach((tx: any) => {
    const key = monthKeyOf(tx);
    if (!(key in installments)) return;
    const value = expenseValue(tx);
    if (tx.installment_group_id) installments[key] += value;
    else if (tx.recurrence_id || tx.subscription_id) fixed[key] += value;
    else others[key] += value;
  });
  return [
    { name: "Parcelas", data: keys.map((k) => installments[k]) },
    { name: "Fixas e assinaturas", data: keys.map((k) => fixed[k]) },
    { name: "Avulsas pendentes", data: keys.map((k) => others[k]) },
  ];
});
const commitmentsTotal = computed(() => commitmentsSeries.value.reduce((sum, s) => sum + s.data.reduce((a, b) => a + b, 0), 0));
const commitmentsOptions = computed(() => {
  const base = monthColumnsOptions([SERIES_COLORS[0], SERIES_COLORS[1], "#71717a"]);
  return {
    ...base,
    chart: { ...base.chart, stacked: true },
    xaxis: { ...base.xaxis, categories: forwardBuckets.value.labels },
  };
});

// Quanto falta de cada parcelamento (pendentes na janela), 8 maiores.
const openInstallments = computed(() => {
  const byGroup: Record<string, { name: string; value: number; left: number; total: number | null }> = {};
  commitmentsRows.value.forEach((tx: any) => {
    if (!tx.installment_group_id) return;
    const g = byGroup[tx.installment_group_id] ?? { name: tx.merchant_name || "Sem descrição", value: 0, left: 0, total: tx.installment_total };
    g.value += expenseValue(tx);
    g.left += 1;
    byGroup[tx.installment_group_id] = g;
  });
  return Object.values(byGroup).sort((a, b) => b.value - a.value).slice(0, 8);
});
const openInstallmentsSeries = computed(() => [{ name: "Falta pagar", data: openInstallments.value.map((g) => g.value) }]);
const openInstallmentsOptions = computed(() => {
  const base = rankingOptions(
    openInstallments.value.map((g) => `${g.name} (${g.left}×)`),
    openInstallments.value.map(() => SERIES_COLORS[0])
  );
  return base;
});

// ============================================================================
// Metas: barra = quanto já tem; traço = a meta
// ============================================================================
const goalsProgress = ref<{ name: string; current: number; target: number }[]>([]);
const goalsLoading = ref(false);
const goalsLoaded = ref(false);

const fetchGoals = async () => {
  if (!currentWorkspace.value || goalsLoaded.value) return;
  goalsLoading.value = true;
  try {
    const wsId = currentWorkspace.value.id;
    const now = new Date();
    const monthParam = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    const [{ data: goals, error: goalsErr }, { data: balances, error: balErr }] = await Promise.all([
      supabase.from("goals").select("id, name, mode, account_id, initial_balance, target_amount").eq("workspace_id", wsId),
      supabase.rpc("get_balances_for_month", { p_month: monthParam, p_workspace_id: wsId }),
    ]);
    if (goalsErr) throw goalsErr;
    if (balErr) throw balErr;
    const ids = (goals || []).map((g: any) => g.id);
    const { data: deposits, error: depErr } = ids.length
      ? await supabase.from("goal_deposits").select("goal_id, amount, is_withdrawal").in("goal_id", ids)
      : { data: [], error: null };
    if (depErr) throw depErr;
    const balanceByAccount: Record<string, number> = {};
    (balances || []).forEach((r: any) => { balanceByAccount[r.account_id] = Number(r.saldo_atual) || 0; });
    const depositTotals: Record<string, number> = {};
    (deposits || []).forEach((d: any) => {
      depositTotals[d.goal_id] = (depositTotals[d.goal_id] || 0) + (d.is_withdrawal ? -Number(d.amount) : Number(d.amount));
    });
    goalsProgress.value = (goals || [])
      .map((g: any) => ({
        name: g.name,
        target: Number(g.target_amount) || 0,
        current: g.mode === "account"
          ? (g.account_id ? balanceByAccount[g.account_id] || 0 : 0)
          : Number(g.initial_balance || 0) + (depositTotals[g.id] || 0),
      }))
      .sort((a, b) => (b.target ? b.current / b.target : 0) - (a.target ? a.current / a.target : 0));
    goalsLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar as metas.");
  } finally {
    goalsLoading.value = false;
  }
};

const goalsDoneCount = computed(() => goalsProgress.value.filter((g) => g.target > 0 && g.current >= g.target).length);
const goalsChartHeight = computed(() => Math.max(200, goalsProgress.value.length * 44 + 70));
const goalsSeries = computed(() => [
  {
    name: "Já tem",
    data: goalsProgress.value.map((g) => ({
      x: g.name,
      y: Math.max(0, g.current),
      goals: [{ name: "Meta", value: g.target, strokeWidth: 3, strokeHeight: 14, strokeColor: "#e4e4e7" }],
    })),
  },
]);
const goalsOptions = computed(() => {
  const base = baseChartOptions();
  return {
    ...base,
    plotOptions: { bar: { horizontal: true, borderRadius: 4, borderRadiusApplication: "end" as const, barHeight: "56%" } },
    colors: [SERIES_COLORS[2]],
    xaxis: { labels: { formatter: (v: string) => formatCurrencyShort(Number(v)) }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { maxWidth: 160 } },
    legend: {
      ...base.legend,
      show: true,
      position: "top" as const,
      horizontalAlign: "left" as const,
      customLegendItems: ["Já tem", "Meta"],
      markers: { fillColors: [SERIES_COLORS[2], "#e4e4e7"] },
    },
    tooltip: {
      theme: "dark" as const,
      y: {
        formatter: (v: number, opts: { dataPointIndex: number }) => {
          const g = goalsProgress.value[opts.dataPointIndex];
          const pct = g && g.target > 0 ? Math.round((g.current / g.target) * 100) : 0;
          return `${formatCurrency(v)} (${pct}% da meta)`;
        },
      },
    },
  };
});

// ============================================================================
// Cartão
// ============================================================================
// Compras no cartão menos estornos, por mês da compra.
const cardsInvoiceTrendSeries = computed(() => {
  const totals = emptyBuckets();
  sixMonthTx.value.forEach((tx: any) => {
    if (!tx.credit_card_id) return;
    const key = monthKeyOf(tx);
    if (!(key in totals)) return;
    totals[key] += tx.type === "expense" ? expenseValue(tx) : -Math.abs(Number(tx.amount) || 0);
  });
  return [{ name: "Gasto no cartão", data: monthBuckets.value.keys.map((k) => Math.max(0, totals[k])) }];
});
const cardsTrendIsEmpty = computed(() => cardsInvoiceTrendSeries.value[0].data.every((v) => v === 0));
const cardsInvoiceTrendOptions = computed(() => ({ ...monthColumnsOptions([SERIES_COLORS[0]]), legend: { show: false } }));

const cardsLimitUsage = ref<{ name: string; used: number; available: number }[]>([]);
const cardsLimitLoading = ref(false);
const cardsLimitLoaded = ref(false);

const fetchCardsLimitUsage = async () => {
  if (!currentWorkspace.value || cardsLimitLoaded.value) return;
  cardsLimitLoading.value = true;
  try {
    const wsId = currentWorkspace.value.id;
    const [cardsRes, invoicesRes] = await Promise.all([
      // Cartão de benefício não tem limite (é saldo pré-pago) — fora do gráfico.
      supabase.from("credit_cards").select("id, name, limit_amount").eq("workspace_id", wsId).eq("archived", false).neq("card_type", "benefit").order("name"),
      // Tudo que ainda não foi pago ocupa limite (inclusive faturas futuras de parcelas).
      supabase.from("invoices").select("credit_card_id, total_amount").eq("workspace_id", wsId).in("status", ["open", "closed"]),
    ]);
    if (cardsRes.error) throw cardsRes.error;
    if (invoicesRes.error) throw invoicesRes.error;
    const unpaidByCard: Record<string, number> = {};
    (invoicesRes.data || []).forEach((inv: any) => {
      unpaidByCard[inv.credit_card_id] = (unpaidByCard[inv.credit_card_id] || 0) + Math.max(0, Number(inv.total_amount) || 0);
    });
    cardsLimitUsage.value = (cardsRes.data || []).map((c: any) => {
      const limit = Number(c.limit_amount) || 0;
      const used = Math.min(unpaidByCard[c.id] || 0, limit || Infinity);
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
  { name: "Livre", data: cardsLimitUsage.value.map((c) => c.available) },
]);
const cardsLimitOptions = computed(() => {
  const base = baseChartOptions();
  return {
    ...base,
    chart: { ...base.chart, stacked: true },
    plotOptions: { bar: { horizontal: true, borderRadius: 4, borderRadiusApplication: "end" as const, barHeight: "55%" } },
    colors: [SERIES_COLORS[0], "#3f3f46"],
    xaxis: {
      categories: cardsLimitUsage.value.map((c) => c.name),
      labels: { formatter: (v: string) => formatCurrencyShort(Number(v)) },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    legend: { ...base.legend, position: "top" as const, horizontalAlign: "left" as const },
  };
});

// ============================================================================
// Contas
// ============================================================================
const accountTypeLabels: Record<string, string> = { checking: "Corrente", investment: "Investimento", cash: "Dinheiro" };

const accountsBalanceTrend = ref<{ labels: string[]; data: number[] }>({ labels: [], data: [] });
const accountsBalanceDist = ref<{ name: string; value: number; color?: string }[]>([]);
const accountsBalanceByType = ref<{ name: string; value: number }[]>([]);
const accountsExcludedCount = ref(0);
const accountsLoading = ref(false);
const accountsLoaded = ref(false);

const fetchAccountsCharts = async () => {
  if (!currentWorkspace.value || accountsLoaded.value) return;
  accountsLoading.value = true;
  try {
    const wsId = currentWorkspace.value.id;
    const { keys, labels } = monthBuckets.value;
    const [{ data: accs, error: accsErr }, ...results] = await Promise.all([
      supabase.from("accounts").select("id, name, type, exclude_from_totals").eq("workspace_id", wsId).eq("archived", false),
      ...keys.map((k) => supabase.rpc("get_balances_for_month", { p_month: `${k}-01`, p_workspace_id: wsId })),
    ]);
    if (accsErr) throw accsErr;
    results.forEach((r) => {
      if (r.error) throw r.error;
    });

    const included = (accs || []).filter((a: any) => !a.exclude_from_totals);
    accountsExcludedCount.value = (accs || []).length - included.length;
    const includedIds = new Set(included.map((a: any) => a.id));

    const totals = results.map((r) =>
      (r.data || []).filter((row: any) => includedIds.has(row.account_id)).reduce((s: number, row: any) => s + (Number(row.saldo_atual) || 0), 0)
    );
    accountsBalanceTrend.value = { labels, data: totals };

    const balanceMap: Record<string, number> = {};
    (results[results.length - 1]?.data || []).forEach((r: any) => {
      balanceMap[r.account_id] = Number(r.saldo_atual) || 0;
    });
    accountsBalanceDist.value = foldSlices(
      included.map((a: any) => ({ name: a.name, value: balanceMap[a.id] || 0 })).filter((a: any) => a.value > 0),
      4
    );

    const byType: Record<string, number> = {};
    included.forEach((a: any) => {
      const key = a.type || "checking";
      byType[key] = (byType[key] || 0) + (balanceMap[a.id] || 0);
    });
    accountsBalanceByType.value = Object.entries(byType)
      .map(([type, value]) => ({ name: accountTypeLabels[type] || type, value }))
      .filter((t) => t.value > 0)
      .sort((a, b) => b.value - a.value);
    accountsLoaded.value = true;
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os saldos das contas.");
  } finally {
    accountsLoading.value = false;
  }
};

const accountsBalanceTrendSeries = computed(() => [{ name: "Saldo total", data: accountsBalanceTrend.value.data }]);
const accountsBalanceTrendOptions = computed(() => ({
  ...lineOptions(),
  colors: [SERIES_COLORS[0]],
  xaxis: { categories: accountsBalanceTrend.value.labels, axisBorder: { show: false }, axisTicks: { show: false } },
  yaxis: { labels: { formatter: (v: number) => formatCurrencyShort(v) } },
  annotations: { yaxis: [{ y: 0, borderColor: "#52525b", strokeDashArray: 0 }] },
}));

const accountsBalanceDistSeries = computed(() => accountsBalanceDist.value.map((a) => a.value));
const accountsBalanceDistOptions = computed(() => ({
  ...donutOptions(),
  labels: accountsBalanceDist.value.map((a) => a.name),
  colors: accountsBalanceDist.value.map((a, i) => a.color || SERIES_COLORS[i]),
  plotOptions: { pie: { donut: { size: "68%" } } },
}));

const accountsBalanceByTypeSeries = computed(() => [{ name: "Saldo", data: accountsBalanceByType.value.map((t) => t.value) }]);
const accountsBalanceByTypeOptions = computed(() =>
  rankingOptions(accountsBalanceByType.value.map((t) => t.name), SERIES_COLORS.slice(0, accountsBalanceByType.value.length))
);

// ============================================================================
// Assinaturas
// ============================================================================
const subsMonthlySeries = computed(() => {
  const totals = emptyBuckets();
  sixMonthTx.value.forEach((tx: any) => {
    if (!tx.subscription_id) return;
    const key = monthKeyOf(tx);
    if (key in totals) totals[key] += expenseValue(tx);
  });
  return [{ name: "Assinaturas", data: monthBuckets.value.keys.map((k) => totals[k]) }];
});
const subsTrendIsEmpty = computed(() => subsMonthlySeries.value[0].data.every((v) => v === 0));
const subsMonthlyOptions = computed(() => ({ ...monthColumnsOptions([SERIES_COLORS[0]]), legend: { show: false } }));

const subsActive = ref<{ name: string; amount: number; categories: { name: string; color: string | null } | null }[]>([]);
const subsRankingLoading = ref(false);
const subsRankingLoaded = ref(false);

const fetchSubsRanking = async () => {
  if (!currentWorkspace.value || subsRankingLoaded.value) return;
  subsRankingLoading.value = true;
  try {
    const { data, error: err } = await supabase
      .from("subscriptions")
      .select("name, amount, categories:category_resolved(name, color)")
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

const subsActiveTotal = computed(() => subsActive.value.reduce((sum, s) => sum + (Number(s.amount) || 0), 0));
const subsRanking = computed(() => subsActive.value.slice(0, 8));
const subsRankingSeries = computed(() => [{ name: "Mensalidade", data: subsRanking.value.map((s) => Number(s.amount) || 0) }]);
const subsRankingOptions = computed(() =>
  rankingOptions(subsRanking.value.map((s) => s.name), subsRanking.value.map(() => SERIES_COLORS[0]))
);

const subsByCategory = computed(() => {
  const totals: Record<string, { name: string; color: string; value: number }> = {};
  subsActive.value.forEach((s) => {
    const cat = s.categories;
    const key = cat?.name || "Sem categoria";
    if (!totals[key]) totals[key] = { name: key, color: cat?.color || OTHER_COLOR, value: 0 };
    totals[key].value += Number(s.amount) || 0;
  });
  return foldSlices(Object.values(totals).filter((c) => c.value > 0), 4);
});
const subsByCategorySeries = computed(() => subsByCategory.value.map((c) => c.value));
const subsByCategoryOptions = computed(() => ({
  ...donutOptions(),
  labels: subsByCategory.value.map((c) => c.name),
  colors: subsByCategory.value.map((c, i) => c.color || SERIES_COLORS[i]),
  plotOptions: { pie: { donut: { size: "68%" } } },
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

    const expenseCategoryRows = (rows: any[] | null) => (rows || []).filter((b: any) => b.type === "category" && b.category_type === "expense");
    budgetsSnapshot.value = expenseCategoryRows(results[results.length - 1]?.data)
      .sort((a: any, b: any) => (Number(b.amount_limit) || 0) - (Number(a.amount_limit) || 0));

    const pct = results.map((r) => {
      const rows = expenseCategoryRows(r.data);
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

// Barra = gasto; traço claro = orçado (gráfico de marcador). Acima do orçado
// fica em vermelho e o subtítulo diz quantas.
const budgetsOverCount = computed(() => budgetsSnapshot.value.filter((b) => (Number(b.current_spent) || 0) > (Number(b.amount_limit) || 0)).length);
const budgetsChartHeight = computed(() => Math.max(220, budgetsSnapshot.value.length * 44 + 70));
const budgetsSnapshotSeries = computed(() => [
  {
    name: "Gasto",
    data: budgetsSnapshot.value.map((b) => {
      const spent = Number(b.current_spent) || 0;
      const limit = Number(b.amount_limit) || 0;
      return {
        x: b.name,
        y: spent,
        fillColor: spent > limit ? CRITICAL_COLOR : SERIES_COLORS[0],
        goals: [{ name: "Orçado", value: limit, strokeWidth: 3, strokeHeight: 14, strokeColor: "#e4e4e7" }],
      };
    }),
  },
]);
const budgetsSnapshotOptions = computed(() => {
  const base = baseChartOptions();
  return {
    ...base,
    plotOptions: { bar: { horizontal: true, borderRadius: 4, borderRadiusApplication: "end" as const, barHeight: "56%" } },
    colors: [SERIES_COLORS[0]],
    xaxis: { labels: { formatter: (v: string) => formatCurrencyShort(Number(v)) }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { maxWidth: 140 } },
    legend: {
      ...base.legend,
      show: true,
      position: "top" as const,
      horizontalAlign: "left" as const,
      customLegendItems: ["Gasto", "Acima do orçado", "Orçado"],
      markers: { fillColors: [SERIES_COLORS[0], CRITICAL_COLOR, "#e4e4e7"] },
    },
  };
});

const budgetsTrendSeries = computed(() => [{ name: "% do orçamento usado", data: budgetsTrend.value.data.map((v) => Math.round(v * 10) / 10) }]);
const budgetsTrendOptions = computed(() => ({
  ...lineOptions(),
  colors: [SERIES_COLORS[0]],
  xaxis: { categories: budgetsTrend.value.labels, axisBorder: { show: false }, axisTicks: { show: false } },
  yaxis: { min: 0, max: Math.max(120, ...budgetsTrend.value.data.map((v) => Math.ceil(v / 20) * 20)), labels: { formatter: (v: number) => `${v.toFixed(0)}%` } },
  tooltip: { theme: "dark" as const, y: { formatter: (v: number) => `${v.toFixed(1)}%` } },
  annotations: {
    yaxis: [{
      y: 100,
      borderColor: "#71717a",
      strokeDashArray: 0,
      label: { text: "100% do orçado", borderWidth: 0, style: { background: "transparent", color: "#a1a1aa", fontSize: "11px" } },
    }],
  },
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
      if (!totals[tag.id]) totals[tag.id] = { id: tag.id, name: tag.name, color: tag.color || OTHER_COLOR, value: 0 };
      totals[tag.id].value += expenseValue(tx);
    });
  });
  return Object.values(totals)
    .filter((t) => t.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
});

const tagsRankingSeries = computed(() => [{ name: "Gasto", data: tagsRanking.value.map((t) => t.value) }]);
const tagsRankingOptions = computed(() => rankingOptions(tagsRanking.value.map((t) => `#${t.name}`), tagsRanking.value.map((t) => t.color)));

const tagsTrendSeries = computed(() => {
  const { keys } = monthBuckets.value;
  return tagsRanking.value.slice(0, 5).map((t) => {
    const monthTotals = emptyBuckets();
    sixMonthTx.value.forEach((tx: any) => {
      if (tx.type !== "expense") return;
      const key = monthKeyOf(tx);
      if (!(key in monthTotals)) return;
      if ((tx.transaction_tags || []).some((tt: any) => tt.tags?.id === t.id)) monthTotals[key] += expenseValue(tx);
    });
    return { name: `#${t.name}`, data: keys.map((k) => monthTotals[k]) };
  });
});

const tagsTrendOptions = computed(() => {
  const base = lineOptions();
  return {
    ...base,
    colors: tagsRanking.value.slice(0, 5).map((t) => t.color),
    xaxis: { categories: monthBuckets.value.labels, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { formatter: (v: number) => formatCurrencyShort(v) } },
    legend: { ...base.legend, position: "top" as const, horizontalAlign: "left" as const },
  };
});

// ============================================================================
// Categorias
// ============================================================================
const categoriesCurrentMonthAll = computed(() => {
  const currentKey = monthBuckets.value.keys[monthBuckets.value.keys.length - 1];
  const totals: Record<string, { name: string; color: string; value: number }> = {};
  sixMonthTx.value.forEach((tx: any) => {
    if (tx.type !== "expense" || monthKeyOf(tx) !== currentKey) return;
    const cat = tx.categories;
    const id = cat?.id || "sem-categoria";
    if (!totals[id]) totals[id] = { name: cat?.name || "Sem categoria", color: cat?.color || OTHER_COLOR, value: 0 };
    totals[id].value += expenseValue(tx);
  });
  return Object.values(totals).filter((c) => c.value > 0);
});
const categoriesMonthTotal = computed(() => categoriesCurrentMonthAll.value.reduce((sum, c) => sum + c.value, 0));
// Barra horizontal (rosca com 15 fatias não se lê): 7 maiores + "Demais (N)".
const categoriesCurrentMonth = computed(() => foldSlices(categoriesCurrentMonthAll.value, 7));
const categoriesCurrentMonthSeries = computed(() => [{ name: "Gasto", data: categoriesCurrentMonth.value.map((c) => c.value) }]);
const categoriesCurrentMonthOptions = computed(() =>
  rankingOptions(categoriesCurrentMonth.value.map((c) => c.name), categoriesCurrentMonth.value.map((c) => c.color || OTHER_COLOR))
);

const categoriesTop5 = computed(() => {
  const totals: Record<string, { id: string; name: string; color: string; value: number }> = {};
  sixMonthTx.value.forEach((tx: any) => {
    if (tx.type !== "expense") return;
    const cat = tx.categories;
    const id = cat?.id || "sem-categoria";
    if (!totals[id]) totals[id] = { id, name: cat?.name || "Sem categoria", color: cat?.color || OTHER_COLOR, value: 0 };
    totals[id].value += expenseValue(tx);
  });
  return Object.values(totals)
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);
});

const categoriesTrendSeries = computed(() => {
  const { keys } = monthBuckets.value;
  return categoriesTop5.value.map((c) => {
    const monthTotals = emptyBuckets();
    sixMonthTx.value.forEach((tx: any) => {
      if (tx.type !== "expense") return;
      const key = monthKeyOf(tx);
      if (key in monthTotals && (tx.categories?.id || "sem-categoria") === c.id) monthTotals[key] += expenseValue(tx);
    });
    return { name: c.name, data: keys.map((k) => monthTotals[k]) };
  });
});

const categoriesTrendOptions = computed(() => {
  const base = lineOptions();
  return {
    ...base,
    colors: categoriesTop5.value.map((c) => c.color),
    xaxis: { categories: monthBuckets.value.labels, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { formatter: (v: number) => formatCurrencyShort(v) } },
    legend: { ...base.legend, position: "top" as const, horizontalAlign: "left" as const },
  };
});

// ============================================================================
// Dívidas (A pagar): evolução por tipo, a vencer por mês, juros × amortização
// dos financiamentos e ranking. Sempre "hoje" (não depende do mês escolhido).
// ============================================================================
const todayKey = new Date().toLocaleDateString("sv-SE");
const debtsData = ref<ChartPayable[]>([]);
const debtsLoading = ref(false);
const debtsLoaded = ref(false);

const fetchDebts = async () => {
  if (!currentWorkspace.value || debtsLoaded.value) return;
  debtsLoading.value = true;
  try {
    debtsData.value = await loadChartPayables(currentWorkspace.value.id);
    debtsLoaded.value = true;
  } catch (err) {
    console.error("Erro ao carregar dívidas:", err);
    error("Erro", "Não deu pra carregar as dívidas.");
  } finally {
    debtsLoading.value = false;
  }
};

const debtsRanking = computed(() => currentBalances(debtsData.value, todayKey));
const debtsTotal = computed(() => debtsRanking.value.reduce((s, r) => s + r.value, 0));
const debtsFinancings = computed(() => debtsData.value.filter((p) => p.kind === "financing" && p.financing));
// Top 8 dívidas; cor pelo tipo (a cor segue o tipo, não a posição no ranking).
const debtsRankingTop = computed(() => debtsRanking.value.slice(0, 8));
const debtsRankingHeight = computed(() => Math.max(200, debtsRankingTop.value.length * 44 + 70));
const groupColor = (key: string) => {
  const idx = KIND_GROUPS.find((g) => g.key === key)?.colorIndex;
  return idx == null ? OTHER_COLOR : SERIES_COLORS[idx];
};
const debtsRankingSeries = computed(() => [{ name: "Saldo", data: debtsRankingTop.value.map((r) => r.value) }]);
const debtsRankingOptions = computed(() => {
  const opts = rankingOptions(debtsRankingTop.value.map((r) => r.name), debtsRankingTop.value.map((r) => groupColor(r.group)));
  return {
    ...opts,
    tooltip: {
      ...opts.tooltip,
      y: {
        formatter: (v: number, o: any) => {
          const r = debtsRankingTop.value[o?.dataPointIndex ?? -1];
          const label = r ? KIND_GROUPS.find((g) => g.key === r.group)?.label : "";
          return `${formatCurrency(v)}${label ? ` · ${label}` : ""}`;
        },
      },
    },
  };
});

// ============================================================================
// A receber: quanto falta por pessoa e quanto entrou por mês (6 meses até o
// mês escolhido).
// ============================================================================
const receivablesRows = ref<any[]>([]);
const receivablesLoading = ref(false);
const receivablesLoaded = ref(false);

const fetchReceivables = async () => {
  if (!currentWorkspace.value || receivablesLoaded.value) return;
  receivablesLoading.value = true;
  try {
    const { data, error: err } = await supabase
      .from("receivables")
      .select("id, person, total_amount, closed_at, receivable_payments(amount, received_at)")
      .eq("workspace_id", currentWorkspace.value.id);
    if (err) throw err;
    receivablesRows.value = data || [];
    receivablesLoaded.value = true;
  } catch (err) {
    console.error("Erro ao carregar a receber:", err);
    error("Erro", "Não deu pra carregar o a receber.");
  } finally {
    receivablesLoading.value = false;
  }
};

// Pessoa pelo nome sem diferença de maiúscula/espaço; 5 maiores + "Demais".
const receivablesByPerson = computed(() => {
  const byPerson = new Map<string, { name: string; value: number }>();
  receivablesRows.value.filter((r: any) => !r.closed_at).forEach((r: any) => {
    const received = (r.receivable_payments || []).reduce((s: number, p: any) => s + Number(p.amount), 0);
    const remaining = Math.max(0, Number(r.total_amount) - received);
    if (remaining <= 0.005) return;
    const key = String(r.person).trim().toLowerCase();
    const cur = byPerson.get(key) ?? { name: String(r.person).trim(), value: 0 };
    cur.value += remaining;
    byPerson.set(key, cur);
  });
  return foldSlices([...byPerson.values()], 5);
});
const receivablesTotal = computed(() => receivablesByPerson.value.reduce((s, r) => s + r.value, 0));
const receivablesByPersonSeries = computed(() => [{ name: "Falta receber", data: receivablesByPerson.value.map((r) => Math.round(r.value * 100) / 100) }]);
const receivablesByPersonOptions = computed(() => rankingOptions(
  receivablesByPerson.value.map((r) => r.name),
  receivablesByPerson.value.map((r, i) => (r.isRest ? OTHER_COLOR : SERIES_COLORS[i % SERIES_COLORS.length])),
));

const receivedByMonth = computed(() => {
  const buckets = emptyBuckets();
  receivablesRows.value.forEach((r: any) => (r.receivable_payments || []).forEach((p: any) => {
    const key = String(p.received_at).slice(0, 7);
    if (key in buckets) buckets[key] += Number(p.amount);
  }));
  return monthBuckets.value.keys.map((k) => Math.round(buckets[k] * 100) / 100);
});
const receivedMonthTotal = computed(() => receivedByMonth.value[receivedByMonth.value.length - 1] ?? 0);
const receivedByMonthSeries = computed(() => [{ name: "Recebido", data: receivedByMonth.value }]);
const receivedByMonthOptions = computed(() => monthColumnsOptions([SERIES_COLORS[2]]));

// ============================================================================
// Carrega os dados da aba na primeira vez que ela é aberta (cada seção tem
// seu flag "loaded" pra não refazer a mesma query ao voltar para a aba).
// ============================================================================
const loadSection = (section: Section) => {
  if (!currentWorkspace.value) return;
  if (section === "overview") {
    void fetchOverviewCharts();
    void fetchSixMonthTx();
  } else if (section === "income") {
    void fetchSixMonthTx();
  } else if (section === "commitments") {
    void fetchCommitments();
  } else if (section === "goals") {
    void fetchGoals();
  } else if (section === "cards") {
    void fetchSixMonthTx();
    void fetchCardsLimitUsage();
  } else if (section === "accounts") {
    void fetchAccountsCharts();
  } else if (section === "subscriptions") {
    void fetchSixMonthTx();
    void fetchSubsRanking();
  } else if (section === "budgets") {
    void fetchBudgetsCharts();
  } else if (section === "tags" || section === "categories") {
    void fetchSixMonthTx();
  } else if (section === "debts") {
    void fetchDebts();
  } else if (section === "receivables") {
    void fetchReceivables();
  }
};

watch([activeSection, currentWorkspace], ([section]) => loadSection(section), { immediate: true });

// Mês trocado — invalida o cache das seções que dependem do mês (limite de
// cartão e assinaturas ativas são "agora") e recarrega a aba aberta.
watch(selectedMonth, () => {
  sixMonthTxLoaded.value = false;
  accountsLoaded.value = false;
  budgetsLoaded.value = false;
  overviewLoaded.value = false;
  commitmentsLoaded.value = false;
  loadSection(activeSection.value);
});
/* eslint-enable @typescript-eslint/no-explicit-any */
</script>
