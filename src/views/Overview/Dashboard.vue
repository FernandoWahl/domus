<template>
  <AdminLayout>
    <div class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h2 class="text-xl font-semibold text-gray-800 dark:text-white/90">Resumo</h2>
      <MonthCarousel v-model="selectedMonth" full-width />
    </div>

    <DashboardInsights class="mb-6" />

    <LoadingSpinner v-if="loading" />

    <div v-else class="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <!-- Coluna principal -->
      <div class="xl:col-span-2 space-y-6">
        <!-- Card Saldo -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 class="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-white mb-4">
            <span class="flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-2M11 12h9m0 0l-3-3m3 3l-3 3" /></svg>
              Saldo
            </span>
            <button
              v-if="!showBalances"
              @click="toggleBalanceReveal('saldo')"
              class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors"
              :title="isBalanceRevealed('saldo') ? 'Ocultar saldo' : 'Exibir saldo'"
            >
              <VIcon :name="isBalanceRevealed('saldo') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </h3>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <span class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Saldo Inicial</span>
              <p class="text-xl font-bold text-gray-800 dark:text-white mt-1">{{ isBalanceRevealed('saldo') ? formatCurrency(saldoInicial) : '••••••' }}</p>
            </div>
            <div>
              <span class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Saldo Atual</span>
              <p class="text-xl font-bold mt-1" :class="balanceColorClass(saldoAtual)">{{ isBalanceRevealed('saldo') ? formatCurrency(saldoAtual) : '••••••' }}</p>
            </div>
            <div>
              <span class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Saldo Previsto</span>
              <p class="text-xl font-bold mt-1" :class="balanceColorClass(saldoPrevisto)">{{ isBalanceRevealed('saldo') ? formatCurrency(saldoPrevisto) : '••••••' }}</p>
            </div>
          </div>
        </div>

        <!-- Visão Geral -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 class="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-white mb-4">
            <span class="flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h7" /></svg>
              Visão Geral
            </span>
            <button
              v-if="!showBalances"
              @click="toggleBalanceReveal('visao-geral')"
              class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors"
              :title="isBalanceRevealed('visao-geral') ? 'Ocultar saldo' : 'Exibir saldo'"
            >
              <VIcon :name="isBalanceRevealed('visao-geral') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </h3>
          <div class="space-y-3">
            <div class="flex items-center justify-between text-sm">
              <span class="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                <span class="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
                </span>
                Contas
              </span>
              <span class="font-semibold" :class="balanceColorClass(saldoAtual)">{{ isBalanceRevealed('visao-geral') ? formatCurrency(saldoAtual) : '••••••' }}</span>
            </div>
            <div class="flex items-center justify-between text-sm">
              <span class="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                <span class="w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m0 0l-6-6m6 6l6-6" /></svg>
                </span>
                Receitas
              </span>
              <span class="font-semibold text-emerald-600 dark:text-emerald-400">{{ isBalanceRevealed('visao-geral') ? formatCurrency(totalRecebido) : '••••••' }}</span>
            </div>
            <div class="flex items-center justify-between text-sm">
              <span class="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                <span class="w-6 h-6 rounded-full bg-red-100 dark:bg-red-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-3.5 h-3.5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 20V4m0 0l-6 6m6-6l6 6" /></svg>
                </span>
                Despesas
              </span>
              <span class="font-semibold text-red-600 dark:text-red-400">{{ isBalanceRevealed('visao-geral') ? formatCurrency(totalGasto) : '••••••' }}</span>
            </div>
            <div class="flex items-center justify-between text-sm">
              <span class="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                <span class="w-6 h-6 rounded-full bg-sky-100 dark:bg-sky-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4M16 17H4m0 0l4 4m-4-4l4-4" /></svg>
                </span>
                Balanço de Transferência
              </span>
              <span class="font-semibold" :class="balanceColorClass(balancoTransferencia)">{{ isBalanceRevealed('visao-geral') ? formatCurrency(balancoTransferencia) : '••••••' }}</span>
            </div>
            <div class="flex items-center justify-between text-sm border-t border-gray-100 dark:border-gray-700 pt-3">
              <span class="flex items-center gap-2 text-gray-700 dark:text-gray-300 font-medium">
                <span class="w-6 h-6 rounded-full bg-amber-100 dark:bg-amber-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                </span>
                Economia mensal
              </span>
              <span class="font-bold" :class="balanceColorClass(economiaMensal)">{{ isBalanceRevealed('visao-geral') ? formatCurrency(economiaMensal) : '••••••' }}</span>
            </div>
            <div class="flex items-center justify-between text-sm">
              <span class="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                <span class="w-6 h-6 rounded-full bg-purple-100 dark:bg-purple-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h4M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                </span>
                Cartões de crédito
              </span>
              <span class="font-semibold text-red-600 dark:text-red-400">{{ isBalanceRevealed('visao-geral') ? formatCurrency(totalFaturas) : '••••••' }}</span>
            </div>
          </div>
        </div>

        <!-- Visão geral (cards) -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-white dark:bg-gray-800 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-gray-700">
            <div class="flex items-center justify-between mb-1">
              <div class="flex items-center gap-2">
                <div class="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-4 h-4 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
                </div>
                <span class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Saldo nas contas</span>
              </div>
              <button v-if="!showBalances" @click="toggleBalanceReveal('saldo-contas')" class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors shrink-0">
                <VIcon :name="isBalanceRevealed('saldo-contas') ? 'fa-eye' : 'fa-eye-slash'" class="size-3.5" />
              </button>
            </div>
            <p class="text-lg font-bold mt-1" :class="balanceColorClass(saldoAtual)">{{ isBalanceRevealed('saldo-contas') ? formatCurrency(saldoAtual) : '••••••' }}</p>
            <p class="text-xs mt-1" :class="trendClass(saldoAtualChange, true)">{{ trendLabel(saldoAtualChange) }} vs mês anterior</p>
          </div>
          <div class="bg-white dark:bg-gray-800 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-gray-700">
            <div class="flex items-center justify-between mb-1">
              <div class="flex items-center gap-2">
                <div class="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m0 0l-6-6m6 6l6-6" /></svg>
                </div>
                <span class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Total recebido</span>
              </div>
              <button v-if="!showBalances" @click="toggleBalanceReveal('total-recebido')" class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors shrink-0">
                <VIcon :name="isBalanceRevealed('total-recebido') ? 'fa-eye' : 'fa-eye-slash'" class="size-3.5" />
              </button>
            </div>
            <p class="text-lg font-bold mt-1 text-emerald-600 dark:text-emerald-400">{{ isBalanceRevealed('total-recebido') ? formatCurrency(totalRecebido) : '••••••' }}</p>
            <p class="text-xs mt-1" :class="trendClass(totalRecebidoChange, true)">{{ trendLabel(totalRecebidoChange) }} vs mês anterior</p>
          </div>
          <div class="bg-white dark:bg-gray-800 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-gray-700">
            <div class="flex items-center justify-between mb-1">
              <div class="flex items-center gap-2">
                <div class="w-7 h-7 rounded-full bg-red-100 dark:bg-red-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-4 h-4 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 20V4m0 0l-6 6m6-6l6 6" /></svg>
                </div>
                <span class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Total gasto</span>
              </div>
              <button v-if="!showBalances" @click="toggleBalanceReveal('total-gasto')" class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors shrink-0">
                <VIcon :name="isBalanceRevealed('total-gasto') ? 'fa-eye' : 'fa-eye-slash'" class="size-3.5" />
              </button>
            </div>
            <p class="text-lg font-bold mt-1 text-red-600 dark:text-red-400">{{ isBalanceRevealed('total-gasto') ? formatCurrency(totalGasto) : '••••••' }}</p>
            <p class="text-xs mt-1" :class="trendClass(totalGastoChange, false)">{{ trendLabel(totalGastoChange) }} vs mês anterior</p>
          </div>
          <div class="bg-white dark:bg-gray-800 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-gray-700">
            <div class="flex items-center justify-between mb-1">
              <div class="flex items-center gap-2">
                <div class="w-7 h-7 rounded-full bg-purple-100 dark:bg-purple-500/20 flex items-center justify-center shrink-0">
                  <svg class="w-4 h-4 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h4M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                </div>
                <span class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Total faturas</span>
              </div>
              <button v-if="!showBalances" @click="toggleBalanceReveal('total-faturas-mini')" class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors shrink-0">
                <VIcon :name="isBalanceRevealed('total-faturas-mini') ? 'fa-eye' : 'fa-eye-slash'" class="size-3.5" />
              </button>
            </div>
            <p class="text-lg font-bold mt-1 text-gray-800 dark:text-white">{{ isBalanceRevealed('total-faturas-mini') ? formatCurrency(totalFaturas) : '••••••' }}</p>
            <p class="text-xs mt-1" :class="trendClass(totalFaturasChange, false)">{{ trendLabel(totalFaturasChange) }} vs mês anterior</p>
          </div>
        </div>

        <!-- Ranking categorias -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 class="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-white mb-4">
            <span class="flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
              Ranking categorias
            </span>
            <button
              v-if="!showBalances"
              @click="toggleBalanceReveal('ranking')"
              class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors"
              :title="isBalanceRevealed('ranking') ? 'Ocultar saldo' : 'Exibir saldo'"
            >
              <VIcon :name="isBalanceRevealed('ranking') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </h3>
          <div v-if="categoryRanking.length > 0">
            <apexchart type="bar" height="220" :options="categoryChartOptions" :series="categoryChartSeries" />
          </div>
          <p v-else class="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">Nenhum gasto categorizado neste mês.</p>
        </div>

        <!-- Tabela Contas -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 sm:p-6 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 class="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-white mb-5">
            <span class="flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 21h18M4 18h16M6 18v-7m4 7v-7m4 7v-7m4 7v-7M4 11l8-6 8 6" /></svg>
              Contas
            </span>
            <button
              v-if="!showBalances"
              @click="toggleBalanceReveal('contas-tabela')"
              class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors"
              :title="isBalanceRevealed('contas-tabela') ? 'Ocultar saldo' : 'Exibir saldo'"
            >
              <VIcon :name="isBalanceRevealed('contas-tabela') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </h3>
          <div v-if="accounts.length > 0" class="overflow-x-auto -mx-1 px-1">
            <table class="w-full min-w-[36rem] text-sm">
              <thead>
                <tr class="text-left text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider border-b border-gray-100 dark:border-gray-700">
                  <th class="pb-3 pr-6 font-medium whitespace-nowrap">Descrição</th>
                  <th class="pb-3 px-3 font-medium text-right whitespace-nowrap">Receitas</th>
                  <th class="pb-3 px-3 font-medium text-right whitespace-nowrap">Despesas</th>
                  <th class="pb-3 px-3 font-medium text-right whitespace-nowrap">Saldo</th>
                  <th class="pb-3 pl-3 font-medium text-right whitespace-nowrap">Previsto</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="account in accounts"
                  :key="account.id"
                  class="border-b border-gray-100 dark:border-gray-700/60"
                >
                  <td class="py-3.5 pr-6">
                    <div class="flex items-center gap-3 min-w-[10rem]">
                      <div class="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center shrink-0">
                        <img
                          v-if="account.institutions?.logo_base64"
                          :src="account.institutions.logo_base64"
                          alt=""
                          class="w-5 h-5 rounded object-cover"
                        />
                        <svg v-else class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                        </svg>
                      </div>
                      <span class="text-gray-800 dark:text-white font-medium">{{ account.name }}</span>
                    </div>
                  </td>
                  <td class="py-3.5 px-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{{ isBalanceRevealed('contas-tabela') ? formatCurrency(accountBalances[account.id]?.receitas || 0) : '••••••' }}</td>
                  <td class="py-3.5 px-3 text-right tabular-nums text-red-600 dark:text-red-400 whitespace-nowrap">{{ isBalanceRevealed('contas-tabela') ? formatCurrency(accountBalances[account.id]?.despesas || 0) : '••••••' }}</td>
                  <td class="py-3.5 px-3 text-right tabular-nums font-medium whitespace-nowrap" :class="balanceColorClass(accountBalances[account.id]?.saldo_atual || 0)">{{ isBalanceRevealed('contas-tabela') ? formatCurrency(accountBalances[account.id]?.saldo_atual || 0) : '••••••' }}</td>
                  <td class="py-3.5 pl-3 text-right tabular-nums text-gray-500 dark:text-gray-400 whitespace-nowrap">{{ isBalanceRevealed('contas-tabela') ? formatCurrency(accountPrevisto[account.id] || 0) : '••••••' }}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr class="font-semibold text-gray-800 dark:text-white border-t border-gray-200 dark:border-gray-600">
                  <td class="pt-4 pr-6">Total</td>
                  <td class="pt-4 px-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">{{ isBalanceRevealed('contas-tabela') ? formatCurrency(totalReceitasContas) : '••••••' }}</td>
                  <td class="pt-4 px-3 text-right tabular-nums text-red-600 dark:text-red-400 whitespace-nowrap">{{ isBalanceRevealed('contas-tabela') ? formatCurrency(totalDespesasContas) : '••••••' }}</td>
                  <td class="pt-4 px-3 text-right tabular-nums whitespace-nowrap" :class="balanceColorClass(saldoAtual)">{{ isBalanceRevealed('contas-tabela') ? formatCurrency(saldoAtual) : '••••••' }}</td>
                  <td class="pt-4 pl-3 text-right tabular-nums whitespace-nowrap" :class="balanceColorClass(saldoPrevisto)">{{ isBalanceRevealed('contas-tabela') ? formatCurrency(saldoPrevisto) : '••••••' }}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p v-else class="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">Nenhuma conta cadastrada.</p>
        </div>
      </div>

      <!-- Coluna lateral -->
      <div class="space-y-6">
        <!-- Fluxo de caixa -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 class="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-white mb-4">
            <span class="flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4M16 17H4m0 0l4 4m-4-4l4-4" /></svg>
              Fluxo de caixa
            </span>
            <button
              v-if="!showBalances"
              @click="toggleBalanceReveal('fluxo')"
              class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors"
              :title="isBalanceRevealed('fluxo') ? 'Ocultar saldo' : 'Exibir saldo'"
            >
              <VIcon :name="isBalanceRevealed('fluxo') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </h3>
          <div v-if="hasCashFlowSummary">
            <apexchart type="bar" height="220" :options="cashFlowSummaryChartOptions" :series="cashFlowSummaryChartSeries" />
          </div>
          <p v-else class="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">Nenhuma movimentação neste mês.</p>
        </div>

        <!-- Orçamentos de despesas -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 class="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-white mb-4">
            <span class="flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Orçamentos de despesas
            </span>
            <button
              v-if="!showBalances"
              @click="toggleBalanceReveal('orcamentos')"
              class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors"
              :title="isBalanceRevealed('orcamentos') ? 'Ocultar saldo' : 'Exibir saldo'"
            >
              <VIcon :name="isBalanceRevealed('orcamentos') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </h3>
          <div v-if="budgets.length > 0" class="space-y-4">
            <div v-for="budget in budgets" :key="budget.budget_id" class="flex items-center gap-3">
              <div
                class="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                :style="{ backgroundColor: (budget.color || '#6b7280') + '33' }"
              >
                <VIcon :name="budgetIconSlug(budget)" class="w-4 h-4" :style="{ color: budget.color || '#6b7280' }" />
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between mb-1.5 text-sm">
                  <span class="text-gray-700 dark:text-gray-300 truncate">{{ budget.name }}</span>
                  <span class="text-gray-500 dark:text-gray-400 shrink-0 ml-2">{{ isBalanceRevealed('orcamentos') ? formatCurrency(budget.current_spent) : '••••••' }}</span>
                </div>
                <ProgressBar :value="budgetUsagePercentage(budget)" :show-label="false" />
              </div>
            </div>
          </div>
          <p v-else class="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">Nenhum orçamento cadastrado ainda.</p>
        </div>

        <!-- Despesas por recorrência -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 class="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-white mb-4">
            <span class="flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
              Despesas por recorrência
            </span>
            <button
              v-if="!showBalances"
              @click="toggleBalanceReveal('recorrencia')"
              class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors"
              :title="isBalanceRevealed('recorrencia') ? 'Ocultar saldo' : 'Exibir saldo'"
            >
              <VIcon :name="isBalanceRevealed('recorrencia') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </h3>
          <div v-if="recurrenceTotal > 0" class="recurrence-donut">
            <apexchart type="donut" height="240" :options="recurrenceChartOptions" :series="recurrenceChartSeries" />
          </div>
          <p v-else class="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">Nenhuma despesa neste mês.</p>
        </div>

        <!-- Cartões -->
        <div class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 class="flex items-center justify-between text-sm font-semibold text-gray-800 dark:text-white mb-4">
            <span class="flex items-center gap-2">
              <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h4M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
              Cartões
            </span>
            <button
              v-if="!showBalances"
              @click="toggleBalanceReveal('cartoes')"
              class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg transition-colors"
              :title="isBalanceRevealed('cartoes') ? 'Ocultar saldo' : 'Exibir saldo'"
            >
              <VIcon :name="isBalanceRevealed('cartoes') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </h3>
          <div v-if="creditCards.length > 0">
            <div class="space-y-3">
              <div class="flex items-center justify-between text-sm">
                <span class="text-gray-500 dark:text-gray-400">Limite total</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ isBalanceRevealed('cartoes') ? formatCurrency(cardsLimitTotal) : '••••••' }}</span>
              </div>
              <div class="flex items-center justify-between text-sm">
                <span class="text-gray-500 dark:text-gray-400">Total faturas a pagar</span>
                <span class="font-medium text-red-600 dark:text-red-400">{{ isBalanceRevealed('cartoes') ? formatCurrency(totalFaturas) : '••••••' }}</span>
              </div>
              <div class="flex items-center justify-between text-sm">
                <span class="text-gray-500 dark:text-gray-400">Limite total disponível</span>
                <span class="font-medium text-emerald-600 dark:text-emerald-400">{{ isBalanceRevealed('cartoes') ? formatCurrency(cardsLimitDisponivel) : '••••••' }}</span>
              </div>
            </div>

            <div class="border-t border-gray-100 dark:border-gray-700 mt-4 pt-4 flex items-center justify-between">
              <div>
                <p class="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Fatura total</p>
                <p class="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{{ currentMonthLabel }}</p>
              </div>
              <p class="text-xl font-bold text-gray-800 dark:text-white">{{ isBalanceRevealed('cartoes') ? formatCurrency(totalFaturas) : '••••••' }}</p>
            </div>
          </div>
          <p v-else class="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">Nenhum cartão cadastrado.</p>
        </div>
      </div>
    </div>
  </AdminLayout>

  <!-- Menu flutuante de ação rápida — dentro do app nativo (embed) a
       WebView já termina exatamente acima da bottom nav do shell Flutter,
       sem barra de gestos do sistema pra evitar ali; somar
       env(safe-area-inset-bottom) nesse caso conta o inset errado (do
       Android, não da WebView) e empurra o FAB pra cima à toa. -->
  <div
    class="fixed right-6 flex flex-col items-end space-y-4 z-[99999]"
    :style="isEmbedded ? 'bottom: 1.5rem' : 'bottom: max(1.5rem, calc(env(safe-area-inset-bottom, 0px) + 1rem))'"
    v-click-outside="() => showFabMenu = false"
  >
    <Transition
      enter-active-class="transition-all duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-4 scale-95"
      enter-to-class="opacity-100 translate-y-0 scale-100"
      leave-active-class="transition-all duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0 scale-100"
      leave-to-class="opacity-0 translate-y-4 scale-95"
    >
      <div v-if="showFabMenu" class="flex flex-col items-end space-y-3 mb-2 relative z-50">
        <!-- Grupo Cartão — cor roxa + ícone de cartão em ambos, pra ficar
             visualmente separado do grupo Conta (vermelho/verde/azul) mesmo
             sem ler o rótulo. -->
        <span class="text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 pr-1">Cartão</span>

        <!-- Estorno de Cartão -->
        <button @click="openNewCardTransaction('income')" class="flex items-center gap-3 group mr-2">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Estorno de Cartão</span>
          <div class="relative w-11 h-11 bg-blue-light-500 hover:bg-blue-light-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
            <span class="absolute -bottom-1 -right-1 w-4 h-4 bg-emerald-500 rounded-full flex items-center justify-center ring-2 ring-white dark:ring-gray-900">
              <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
            </span>
          </div>
        </button>

        <!-- Despesa de Cartão -->
        <button @click="openNewCardTransaction('expense')" class="flex items-center gap-3 group mr-2">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Despesa de Cartão</span>
          <div class="relative w-11 h-11 bg-blue-light-500 hover:bg-blue-light-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
            <span class="absolute -bottom-1 -right-1 w-4 h-4 bg-rose-500 rounded-full flex items-center justify-center ring-2 ring-white dark:ring-gray-900">
              <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" /></svg>
            </span>
          </div>
        </button>

        <!-- Divisor entre grupo Cartão e grupo Conta -->
        <div class="w-full flex items-center gap-2 py-0.5">
          <span class="flex-1 border-t border-gray-200 dark:border-gray-700"></span>
        </div>

        <!-- Grupo Conta -->
        <span class="text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 pr-1">Conta</span>

        <!-- Nova Transferência -->
        <button @click="openNewTransaction('transfer')" class="flex items-center gap-3 group mr-2">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Nova Transferência</span>
          <div class="w-11 h-11 bg-blue-500 hover:bg-blue-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"></path></svg>
          </div>
        </button>

        <!-- Nova Despesa -->
        <button @click="openNewTransaction('expense')" class="flex items-center gap-3 group mr-2">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Nova Despesa</span>
          <div class="w-11 h-11 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" /></svg>
          </div>
        </button>

        <!-- Nova Receita -->
        <button @click="openNewTransaction('income')" class="flex items-center gap-3 group mr-2">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Nova Receita</span>
          <div class="w-11 h-11 bg-green-500 hover:bg-green-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
          </div>
        </button>
      </div>
    </Transition>

    <!-- Main FAB -->
    <button
      @click="toggleFabMenu"
      class="w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50 transform"
      :class="{ 'rotate-45': showFabMenu }"
      title="Nova Transação"
    >
      <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
      </svg>
    </button>

    <!-- Backdrop for mobile/click-outside -->
    <div v-if="showFabMenu" class="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40" @click="showFabMenu = false"></div>
  </div>

  <!-- Nova Receita/Despesa/Transferência -->
  <Teleport to="body">
    <TransactionModal
      :is-open="showTransactionModal"
      :initial-type="transactionModalType"
      :allowed-methods="['account']"
      @close="closeTransactionModal"
      @save="handleTransactionSaved"
    />
  </Teleport>

  <!-- Despesa/Estorno de Cartão -->
  <Teleport to="body">
    <CardTransactionModal
      :is-open="showCardTransactionModal"
      :initial-type="cardTransactionType"
      @close="closeCardTransactionModal"
      @save="handleCardTransactionSaved"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useEmbedded } from '@/composables/useEmbedded';
import { monthRange } from '@/utils/dateRange';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import DashboardInsights from '@/components/common/DashboardInsights.vue';
import ProgressBar from '@/components/ui/ProgressBar.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import vClickOutside from '@/components/common/v-click-outside.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { showBalances } = useBalanceVisibility();
const { isEmbedded } = useEmbedded();

const loading = ref(false);
const selectedMonth = ref(new Date());

// Menu flutuante de ação rápida (mesmo padrão de Transactions.vue/
// CreditCards.vue) — na home, junta num só lugar as 5 formas de lançar
// dinheiro: conta (receita/despesa/transferência) e cartão (despesa/estorno).
const showFabMenu = ref(false);
const showTransactionModal = ref(false);
const transactionModalType = ref<'income' | 'expense' | 'transfer'>('expense');
const showCardTransactionModal = ref(false);
const cardTransactionType = ref<'expense' | 'income'>('expense');

const toggleFabMenu = () => {
  showFabMenu.value = !showFabMenu.value;
};

const openNewTransaction = (type: 'income' | 'expense' | 'transfer') => {
  showFabMenu.value = false;
  transactionModalType.value = type;
  showTransactionModal.value = true;
};

const closeTransactionModal = () => {
  showTransactionModal.value = false;
};

const handleTransactionSaved = () => {
  showTransactionModal.value = false;
  fetchAll();
};

const openNewCardTransaction = (type: 'expense' | 'income') => {
  showFabMenu.value = false;
  cardTransactionType.value = type;
  showCardTransactionModal.value = true;
};

const closeCardTransactionModal = () => {
  showCardTransactionModal.value = false;
};

const handleCardTransactionSaved = () => {
  showCardTransactionModal.value = false;
  fetchAll();
};

const accounts = ref<any[]>([]);
const accountBalances = ref<Record<string, any>>({});
const accountPrevisto = ref<Record<string, number>>({});

const saldoAtualPrev = ref(0);
const categoryRanking = ref<{ name: string; color: string; total: number }[]>([]);
const budgets = ref<any[]>([]);

const totalRecebido = ref(0);
const totalGasto = ref(0);
const totalRecebidoPrev = ref(0);
const totalGastoPrev = ref(0);
const totalFaturas = ref(0);
const totalFaturasPrev = ref(0);
const balancoTransferencia = ref(0);

const recurrenceTotals = ref({ fixa: 0, parcelada: 0, variavel: 0 });

const creditCards = ref<any[]>([]);
const cardsLimitTotal = ref(0);

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
};

// Revelação individual por quadro quando a preferência global está oculta —
// não persiste, só enquanto a tela estiver aberta (mesmo padrão de
// Accounts.vue/CreditCards.vue).
const revealedBalances = ref<Record<string, boolean>>({});
const isBalanceRevealed = (key: string) => showBalances.value || !!revealedBalances.value[key];
const toggleBalanceReveal = (key: string) => {
  revealedBalances.value[key] = !revealedBalances.value[key];
};

const balanceColorClass = (value: number) => {
  if (value > 0) return 'text-emerald-600 dark:text-emerald-400';
  if (value < 0) return 'text-red-600 dark:text-red-400';
  return 'text-gray-800 dark:text-white';
};

const pctChange = (curr: number, prev: number) => {
  if (prev === 0) return curr === 0 ? 0 : 100;
  return ((curr - prev) / Math.abs(prev)) * 100;
};

// upIsGood=true: subir é bom (saldo/recebido) -> verde. upIsGood=false: subir é ruim (gasto/faturas) -> vermelho.
const trendClass = (change: number, upIsGood: boolean) => {
  const isUp = change >= 0;
  const good = isUp === upIsGood;
  return good ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
};

const trendLabel = (change: number) => {
  const sign = change >= 0 ? '▲' : '▼';
  return `${sign} ${Math.abs(Math.round(change))}%`;
};

const saldoAtual = computed(() => {
  return accounts.value.reduce((sum, acc) => sum + (accountBalances.value[acc.id]?.saldo_atual || 0), 0);
});

const saldoInicial = computed(() => {
  return accounts.value.reduce((sum, acc) => sum + (accountBalances.value[acc.id]?.initial_balance || 0), 0);
});

const saldoPrevisto = computed(() => {
  return accounts.value.reduce((sum, acc) => sum + (accountPrevisto.value[acc.id] || 0), 0);
});

const totalReceitasContas = computed(() => {
  return accounts.value.reduce((sum, acc) => sum + (accountBalances.value[acc.id]?.receitas || 0), 0);
});

const totalDespesasContas = computed(() => {
  return accounts.value.reduce((sum, acc) => sum + (accountBalances.value[acc.id]?.despesas || 0), 0);
});

const saldoAtualChange = computed(() => pctChange(saldoAtual.value, saldoAtualPrev.value));
const totalRecebidoChange = computed(() => pctChange(totalRecebido.value, totalRecebidoPrev.value));
const totalGastoChange = computed(() => pctChange(totalGasto.value, totalGastoPrev.value));
const totalFaturasChange = computed(() => pctChange(totalFaturas.value, totalFaturasPrev.value));

const budgetUsagePercentage = (budget: any) => {
  const limit = Number(budget.amount_limit) || 0;
  const spent = Number(budget.current_spent) || 0;
  if (limit === 0) return 0;
  return Math.round((spent / limit) * 100);
};

// budget.icon vem de coalesce(icon_slug da categoria/orçamento, nome da tag) — só é um slug
// válido do oh-vue-icons (VIcon) quando tem hífen; senão cai no ícone padrão.
const budgetIconSlug = (budget: any) => {
  const icon = budget.icon;
  return typeof icon === 'string' && icon.includes('-') ? icon : 'md-category';
};

const categoryChartOptions = computed(() => {
  // Lê isBalanceRevealed aqui pra virar dependência reativa do computed — os
  // formatters abaixo só rodam quando o ApexCharts redesenha, então sem
  // isso o gráfico não reagiria ao toggle de exibir/ocultar saldo.
  const revealed = isBalanceRevealed('ranking');
  const fmt = (val: number) => revealed ? formatCurrency(val) : '••••••';
  return {
  chart: { toolbar: { show: false }, zoom: { enabled: false }, fontFamily: 'inherit' },
  plotOptions: { bar: { horizontal: true, borderRadius: 4, distributed: true } },
  colors: categoryRanking.value.map(c => c.color || '#6b7280'),
  dataLabels: {
    enabled: true,
    formatter: (val: number) => fmt(val),
    style: { fontSize: '11px' }
  },
  xaxis: {
    categories: categoryRanking.value.map(c => c.name),
    labels: { formatter: (val: number) => fmt(Number(val)) }
  },
  legend: { show: false },
  tooltip: { y: { formatter: (val: number) => fmt(val) } }
  };
});

const categoryChartSeries = computed(() => [
  { name: 'Gasto', data: categoryRanking.value.map(c => c.total) }
]);

const recurrenceTotal = computed(() => recurrenceTotals.value.fixa + recurrenceTotals.value.parcelada + recurrenceTotals.value.variavel);

const recurrenceChartOptions = computed(() => {
  const revealed = isBalanceRevealed('recorrencia');
  const fmt = (val: number) => revealed ? formatCurrency(val) : '••••••';
  return {
  chart: { fontFamily: 'inherit', foreColor: '#9ca3af' },
  labels: ['Fixas', 'Parceladas', 'Variáveis'],
  colors: ['#3b82f6', '#f59e0b', '#ef4444'],
  legend: { position: 'bottom', labels: { colors: '#9ca3af' } },
  dataLabels: {
    formatter: (val: number) => `${Math.round(val)}%`,
    style: { colors: ['#ffffff'] },
    dropShadow: { enabled: true, top: 0, left: 0, blur: 2, opacity: 0.45 }
  },
  plotOptions: {
    pie: {
      donut: {
        labels: {
          show: true,
          total: { show: true, label: 'Total', color: '#9ca3af', formatter: () => fmt(recurrenceTotal.value) },
          value: { color: '#e5e7eb', formatter: (val: string) => fmt(Number(val)) }
        }
      }
    }
  },
  tooltip: { y: { formatter: (val: number) => fmt(val) } }
  };
});

const recurrenceChartSeries = computed(() => [
  recurrenceTotals.value.fixa,
  recurrenceTotals.value.parcelada,
  recurrenceTotals.value.variavel
]);

const hasCashFlowSummary = computed(() => totalRecebido.value !== 0 || totalGasto.value !== 0 || saldoAtual.value !== 0);

const cashFlowSummaryChartOptions = computed(() => {
  const revealed = isBalanceRevealed('fluxo');
  const fmt = (val: number) => revealed ? formatCurrency(val) : '••••••';
  return {
  chart: { toolbar: { show: false }, zoom: { enabled: false }, fontFamily: 'inherit' },
  plotOptions: { bar: { borderRadius: 4, distributed: true, columnWidth: '50%' } },
  colors: ['#10b981', '#ef4444', saldoAtual.value >= 0 ? '#10b981' : '#ef4444'],
  dataLabels: {
    enabled: true,
    formatter: (val: number) => fmt(val),
    style: { fontSize: '12px', colors: ['#ffffff'] },
    dropShadow: { enabled: true, top: 0, left: 0, blur: 2, opacity: 0.45 }
  },
  xaxis: {
    categories: ['Entradas', 'Saídas', 'Saldo Atual']
  },
  // Sem eixo Y — as 3 barras já mostram o valor exato no dataLabel; o eixo
  // só ocupava espaço horizontal ("R$ 20.000,00") deixando as barras
  // espremidas no card estreito da coluna lateral.
  yaxis: {
    labels: { show: false }
  },
  grid: { show: false, padding: { top: 20 } },
  legend: { show: false },
  tooltip: { y: { formatter: (val: number) => fmt(val) } }
  };
});

const cashFlowSummaryChartSeries = computed(() => [
  { name: 'Valor', data: [totalRecebido.value, totalGasto.value, saldoAtual.value] }
]);

const economiaMensal = computed(() => totalRecebido.value - totalGasto.value);

const cardsLimitDisponivel = computed(() => cardsLimitTotal.value - totalFaturas.value);

const currentMonthLabel = computed(() => {
  const label = selectedMonth.value.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
});

const toMonthParam = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}-01`;
};

const fetchAll = async () => {
  if (!currentWorkspace.value) return;
  const workspaceId = currentWorkspace.value.id;

  loading.value = true;
  try {
    const selMonth = selectedMonth.value;
    const currentMonthStart = new Date(selMonth.getFullYear(), selMonth.getMonth(), 1);
    const prevMonthDate = new Date(selMonth.getFullYear(), selMonth.getMonth() - 1, 1);
    // Filtros em `date` (efetivação, dia puro em 00:00 UTC) usam limites UTC.
    const curRange = monthRange(currentMonthStart.getFullYear(), currentMonthStart.getMonth());
    const prevRange = monthRange(prevMonthDate.getFullYear(), prevMonthDate.getMonth());

    const currentMonth = selMonth.getMonth() + 1;
    const currentYear = selMonth.getFullYear();
    const prevMonth = prevMonthDate.getMonth() + 1;
    const prevYear = prevMonthDate.getFullYear();

    const [
      accountsRes,
      balancesRes,
      prevBalancesRes,
      categorySpendingRes,
      categoriesRes,
      budgetsRes,
      tagSpendingRes,
      currentTxRes,
      prevTxRes,
      invoicesRes,
      prevInvoicesRes,
      creditCardsRes,
      transfersRes
    ] = await Promise.all([
      supabase.from('accounts').select('*, institutions (name, slug, logo_base64)').eq('workspace_id', workspaceId).eq('archived', false).order('is_default', { ascending: false }).order('name', { ascending: true }),
      supabase.rpc('get_balances_for_month', { p_month: toMonthParam(currentMonthStart), p_workspace_id: workspaceId }),
      supabase.rpc('get_balances_for_month', { p_month: toMonthParam(prevMonthDate), p_workspace_id: workspaceId }),
      supabase.rpc('get_monthly_category_spending', { p_workspace_id: workspaceId, p_month: toMonthParam(currentMonthStart) }),
      supabase.from('categories').select('id, name, color, type').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`),
      // get_budget_status trava o "gasto atual" no mês corrente (view usa now()) — busca os orçamentos crus
      // aqui e recalcula o gasto pro mês selecionado a partir do categorySpendingRes/tagSpendingRes abaixo.
      supabase.from('budgets').select('id, category_id, tag_id, amount_limit, icon_slug, color, categories (name, icon_slug, color), tags (name, color)').eq('workspace_id', workspaceId),
      supabase.from('transaction_tags').select('tag_id, transactions!inner (amount, type, date, workspace_id)')
        .eq('transactions.workspace_id', workspaceId).eq('transactions.type', 'expense')
        .gte('transactions.date', curRange.start).lte('transactions.date', curRange.end),
      supabase.from('transactions').select('amount, type, date, installment_group_id, recurrence_id, subscription_id').eq('workspace_id', workspaceId).in('type', ['income', 'expense'])
        .gte('date', curRange.start).lte('date', curRange.end),
      supabase.from('transactions').select('amount, type').eq('workspace_id', workspaceId).in('type', ['income', 'expense'])
        .gte('date', prevRange.start).lte('date', prevRange.end),
      supabase.from('invoices').select('total_amount').eq('workspace_id', workspaceId).eq('month', currentMonth).eq('year', currentYear),
      supabase.from('invoices').select('total_amount').eq('workspace_id', workspaceId).eq('month', prevMonth).eq('year', prevYear),
      supabase.from('credit_cards').select('id, limit_amount').eq('workspace_id', workspaceId).eq('archived', false),
      supabase.from('transactions').select('amount').eq('workspace_id', workspaceId).eq('type', 'transfer')
        .gte('date', curRange.start).lte('date', curRange.end)
    ]);

    accounts.value = accountsRes.data || [];

    // Saldos por conta (mês atual) — mesmo padrão de Accounts.vue: mapeia chaves da RPC (en) pra pt.
    const balances: Record<string, any> = {};
    const currentKey = toMonthParam(currentMonthStart).substring(0, 7);
    accounts.value.forEach(acc => {
      balances[acc.id] = { receitas: 0, despesas: 0, saldo_atual: Number(acc.initial_balance) || 0, initial_balance: Number(acc.initial_balance) || 0 };
    });
    (balancesRes.data || []).forEach((item: any) => {
      const itemKey = String(item.month).substring(0, 7);
      const parsed = {
        receitas: Number(item.income || 0),
        despesas: Number(item.expenses || 0),
        saldo_atual: Number(item.saldo_atual || 0),
        initial_balance: Number(item.initial_balance || 0)
      };
      balances[item.account_id] = itemKey === currentKey ? parsed : { ...parsed, receitas: 0, despesas: 0 };
    });
    accountBalances.value = balances;

    // Saldo total do mês anterior (só o agregado, pra badge de tendência).
    saldoAtualPrev.value = (prevBalancesRes.data || []).reduce((sum: number, item: any) => sum + Number(item.saldo_atual || 0), 0);

    // Previsto por conta = saldo atual (só efetivadas) + pendentes até o fim do
    // mês, já com taxas — vem pronto da RPC (regra única, ver migration
    // 20260924150000). Antes era somado aqui em cima de um saldo_atual que já
    // incluía as pendentes, contando-as 2×.
    const previsto: Record<string, number> = {};
    (balancesRes.data || []).forEach((item: any) => {
      previsto[item.account_id] = Number(item.saldo_previsto ?? item.saldo_atual ?? 0);
    });
    accounts.value.forEach(acc => {
      if (previsto[acc.id] === undefined) previsto[acc.id] = balances[acc.id]?.saldo_atual || 0;
    });
    accountPrevisto.value = previsto;

    // Ranking categorias: RPC devolve total só da category_id do lançamento (sem rollup pai←filho).
    const categoriesById: Record<string, any> = {};
    (categoriesRes.data || []).forEach((c: any) => { categoriesById[c.id] = c; });
    const ranking = (categorySpendingRes.data || [])
      .map((item: any) => {
        const cat = categoriesById[item.category_id];
        if (!cat || cat.type === 'income') return null;
        return { name: cat.name, color: cat.color, total: Number(item.total_amount || 0) };
      })
      .filter((c: any) => c && c.total > 0)
      .sort((a: any, b: any) => b.total - a.total)
      .slice(0, 5);
    categoryRanking.value = ranking as any;

    // Gasto por categoria (mesmo mapa da ranking; chave = category_id exata) e por tag, pro mês selecionado.
    const categorySpendingById: Record<string, number> = {};
    (categorySpendingRes.data || []).forEach((item: any) => { categorySpendingById[item.category_id] = Number(item.total_amount || 0); });
    const tagSpendingById: Record<string, number> = {};
    (tagSpendingRes.data || []).forEach((row: any) => {
      const amount = Number(row.transactions?.amount || 0);
      tagSpendingById[row.tag_id] = (tagSpendingById[row.tag_id] || 0) + amount;
    });

    // Orçamentos: top 4 por % de uso. get_budget_status trava o gasto no mês corrente (view usa now()),
    // então recalcula aqui a partir dos mapas acima pra respeitar o mês selecionado no carrossel.
    budgets.value = (budgetsRes.data || [])
      .map((b: any) => ({
        budget_id: b.id,
        name: b.categories?.name || b.tags?.name || 'Orçamento',
        icon: b.icon_slug || b.categories?.icon_slug || null,
        color: b.color || b.categories?.color || b.tags?.color || null,
        amount_limit: Number(b.amount_limit) || 0,
        current_spent: b.category_id ? (categorySpendingById[b.category_id] || 0) : (tagSpendingById[b.tag_id] || 0)
      }))
      .sort((a: any, b: any) => budgetUsagePercentage(b) - budgetUsagePercentage(a))
      .slice(0, 4);

    // Total recebido/gasto do mês + classificação por recorrência — uma query só reaproveitada nos 2.
    let recebido = 0;
    let gasto = 0;
    const recurrence = { fixa: 0, parcelada: 0, variavel: 0 };

    (currentTxRes.data || []).forEach((tx: any) => {
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'income') {
        recebido += amount;
      } else if (tx.type === 'expense') {
        gasto += amount;
        if (tx.installment_group_id) recurrence.parcelada += amount;
        else if (tx.subscription_id || tx.recurrence_id) recurrence.fixa += amount; // assinatura ou fixa mensal
        else recurrence.variavel += amount;
      }
    });
    totalRecebido.value = recebido;
    totalGasto.value = gasto;
    recurrenceTotals.value = recurrence;

    let recebidoPrev = 0;
    let gastoPrev = 0;
    (prevTxRes.data || []).forEach((tx: any) => {
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'income') recebidoPrev += amount;
      else if (tx.type === 'expense') gastoPrev += amount;
    });
    totalRecebidoPrev.value = recebidoPrev;
    totalGastoPrev.value = gastoPrev;

    totalFaturas.value = (invoicesRes.data || []).reduce((sum: number, inv: any) => sum + Number(inv.total_amount || 0), 0);
    totalFaturasPrev.value = (prevInvoicesRes.data || []).reduce((sum: number, inv: any) => sum + Number(inv.total_amount || 0), 0);

    creditCards.value = creditCardsRes.data || [];
    cardsLimitTotal.value = creditCards.value.reduce((sum: number, c: any) => sum + (Number(c.limit_amount) || 0), 0);

    balancoTransferencia.value = (transfersRes.data || []).reduce((sum: number, tx: any) => sum + Number(tx.amount || 0), 0);
  } catch (err) {
    console.error('Erro ao carregar resumo:', err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  if (currentWorkspace.value) fetchAll();
});

watch(currentWorkspace, (newWorkspace) => {
  if (newWorkspace) fetchAll();
});

watch(selectedMonth, () => {
  fetchAll();
});
</script>

<style>
/* src/assets/main.css força .apexcharts-text pra dark:!fill-gray-400 (!important) globalmente,
   deixando o texto do centro do donut com pouco contraste no card escuro. Sobrescreve só aqui
   com especificidade maior (classe repetida) pra vencer independente da ordem de carga do CSS. */
.recurrence-donut.recurrence-donut .apexcharts-text {
  fill: #374151 !important;
}
.dark .recurrence-donut.recurrence-donut .apexcharts-text {
  fill: #f3f4f6 !important;
}
</style>
