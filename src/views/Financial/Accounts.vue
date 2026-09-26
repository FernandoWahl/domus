<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <!-- Header com busca e filtros -->
      <div class="mb-6 space-y-4">
        <div class="flex flex-col-reverse sm:flex-row gap-3 sm:items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie suas contas bancárias, investimentos e dinheiro.
          </p>
          <MonthCarousel v-model="selectedMonth" full-width />
          <button
            class="hidden"
          >
          </button>
        </div>

        <!-- Filtros e Busca -->
        <div class="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <!-- Filtros (Tipos de Conta) -->
          <div class="flex flex-wrap gap-2 w-full sm:w-auto">
            <button
              v-for="type in accountTypes"
              :key="type.value"
              @click="toggleFilter(type.value)"
              :class="[
                'flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-colors border flex-1 sm:flex-initial whitespace-nowrap',
                activeFilters.includes(type.value)
                  ? 'bg-brand-50, border-brand-200 text-brand-700 dark:bg-brand-900/20 dark:border-brand-800 dark:text-brand-300'
                  : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-700'
              ]"
            >
              <VIcon :name="type.icon" class="w-3.5 h-3.5" />
              {{ type.label }}
            </button>
          </div>

          <!-- Busca + Toggle Ativas/Arquivadas -->
          <div class="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:max-w-md">
            <div class="relative flex-1">
              <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Buscar conta..."
                class="w-full pl-10 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
              <button
                v-if="searchQuery"
                @click="searchQuery = ''"
                class="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                title="Limpar busca"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <button
              @click="statusFilter = statusFilter === 'active' ? 'archived' : 'active'"
              :class="statusFilter === 'archived'
                ? 'bg-brand-500 border-brand-500 text-white'
                : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'"
              class="h-11 w-11 flex items-center justify-center border rounded-lg transition-colors shrink-0"
              :title="statusFilter === 'archived' ? 'Mostrando arquivadas — clique para ver ativas' : 'Ver contas arquivadas'"
            >
              <ArchiveIcon class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <!-- Resumo: saldo somado, mês e onde está o dinheiro -->
      <section
        v-if="!loading && filteredAccounts.length > 0"
        aria-label="Resumo das contas"
        class="mb-5 grid grid-cols-1 border-y border-gray-200 dark:border-white/[0.07] sm:grid-cols-[1fr_1fr_1.6fr]"
      >
        <div class="flex flex-col gap-1 py-3 sm:gap-1.5 sm:py-4 sm:pr-6">
          <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saldo em todas as contas</span>
          <span class="flex items-center gap-2">
            <span class="text-[22px] font-semibold tabular-nums tracking-tight sm:text-2xl" :class="totalBalance < 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'">
              {{ isBalanceRevealed('total') ? formatCurrency(totalBalance) : '••••••' }}
            </span>
            <button
              v-if="!showBalances"
              type="button"
              class="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              :aria-label="isBalanceRevealed('total') ? 'Ocultar saldo' : 'Exibir saldo'"
              @click="toggleBalanceReveal('total')"
            >
              <VIcon :name="isBalanceRevealed('total') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </span>
          <span v-if="isBalanceRevealed('total') && totalProjected !== totalBalance" class="text-xs text-gray-500 dark:text-gray-400">
            Fim do mês, com pendentes: <strong class="tabular-nums text-amber-600 dark:text-amber-400">{{ formatCurrency(totalProjected) }}</strong>
          </span>
          <span v-if="excludedCount" class="text-xs text-gray-400">{{ excludedCount }} {{ excludedCount === 1 ? 'conta fora dos totais' : 'contas fora dos totais' }}</span>
        </div>

        <dl class="grid grid-cols-3 gap-2 border-t border-gray-200 py-3 text-sm tabular-nums dark:border-white/[0.07] sm:flex sm:flex-col sm:justify-center sm:gap-1.5 sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
          <div class="sm:flex sm:justify-between">
            <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Início do mês</dt>
            <dd class="text-gray-900 dark:text-white">{{ isBalanceRevealed('total') ? formatCurrency(totalStart) : '••••' }}</dd>
          </div>
          <div class="sm:flex sm:justify-between">
            <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Entrou</dt>
            <dd class="text-green-600 dark:text-green-400">+ {{ formatCurrency(totalInflow) }}</dd>
          </div>
          <div class="sm:flex sm:justify-between">
            <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saiu</dt>
            <dd class="text-red-500 dark:text-red-400">− {{ formatCurrency(totalOutflow) }}</dd>
          </div>
        </dl>

        <div v-if="balanceSlices.length" class="hidden flex-col justify-center gap-2.5 border-l border-gray-200 py-4 pl-6 dark:border-white/[0.07] sm:flex">
          <span class="text-sm text-gray-500 dark:text-gray-400">Onde está o dinheiro</span>
          <span class="flex h-2 gap-0.5 overflow-hidden rounded-full">
            <span v-for="slice in balanceSlices" :key="slice.id" :style="{ width: `${slice.pct}%`, background: slice.color }"></span>
          </span>
          <div class="flex flex-wrap gap-1.5">
            <span v-for="slice in balanceSlices" :key="slice.id" class="flex h-8 items-center gap-1.5 rounded-full border border-gray-200 px-2.5 text-xs text-gray-800 dark:border-white/[0.1] dark:text-gray-100">
              <span class="h-2 w-2 rounded-full" :style="{ background: slice.color }"></span>
              {{ slice.name }} <span class="text-gray-500 dark:text-gray-400">{{ slice.pct }}%</span>
            </span>
          </div>
        </div>
      </section>

      <!-- Carregando: linhas-esqueleto -->
      <div v-if="loading" class="space-y-3" aria-busy="true" aria-label="Carregando contas">
        <div v-for="n in 4" :key="n" class="grid grid-cols-[2.75rem_1fr_6rem] items-center gap-3 py-2">
          <span class="h-11 w-11 rounded-xl bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
          <span class="space-y-2"><span class="block h-2.5 w-1/2 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span><span class="block h-2 w-1/4 rounded bg-gray-100 dark:bg-white/[0.04]"></span></span>
          <span class="h-3 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
        </div>
      </div>

      <!-- Lista de contas -->
      <div v-else-if="filteredAccounts.length > 0">
        <div class="hidden grid-cols-[2.75rem_1.4fr_1fr_1fr_11rem_5.5rem] gap-4 border-b border-gray-200 px-1 pb-2 text-xs text-gray-500 dark:border-white/[0.07] dark:text-gray-400 md:grid">
          <span></span><span>Conta</span><span class="text-right">Entrou no mês</span><span class="text-right">Saiu no mês</span><span class="text-right">Saldo</span><span></span>
        </div>
        <div
          v-for="account in filteredAccounts"
          :key="account.id"
          role="button"
          tabindex="0"
          :aria-label="`Extrato de ${account.name}`"
          class="grid cursor-pointer grid-cols-[2.75rem_1fr_auto_auto] items-center gap-3 border-b border-gray-100 px-1 py-3.5 transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:border-white/[0.04] dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03] md:grid-cols-[2.75rem_1.4fr_1fr_1fr_11rem_5.5rem] md:gap-4"
          @click="account.archived ? openViewModal(account) : goToAccountTransactions(account, '/transactions/statement')"
          @keydown.enter="account.archived ? openViewModal(account) : goToAccountTransactions(account, '/transactions/statement')"
        >
          <span class="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-gray-100 text-base font-bold text-gray-600 dark:bg-white/[0.06] dark:text-gray-200">
            <InstitutionLogo v-if="account.institutions?.logo_base64" :src="account.institutions.logo_base64" class="h-full w-full" />
            <template v-else>{{ account.name.charAt(0).toUpperCase() }}</template>
          </span>

          <div class="min-w-0">
            <p class="flex min-w-0 items-center gap-2">
              <span class="truncate text-[15px] font-semibold text-gray-900 dark:text-white">{{ account.name }}</span>
              <span v-if="account.is_default" class="shrink-0 rounded-full bg-brand-500/10 px-2 py-px text-[11px] font-semibold text-brand-700 dark:text-brand-300">Principal</span>
            </p>
            <p class="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
              {{ getTypeLabel(account.type) }}<template v-if="account.exclude_from_totals"> · fora dos totais</template><template v-if="account.archived"> · arquivada em {{ formatArchivedDate(account.archived_at) }}</template>
            </p>
          </div>

          <span class="hidden text-right text-sm tabular-nums text-green-600 dark:text-green-400 md:block">{{ accountInflow(account.id) ? `+ ${formatCurrency(accountInflow(account.id))}` : '—' }}</span>
          <span class="hidden text-right text-sm tabular-nums text-red-500 dark:text-red-400 md:block">{{ accountOutflow(account.id) ? `− ${formatCurrency(accountOutflow(account.id))}` : '—' }}</span>

          <span class="flex flex-col items-end">
            <span class="flex items-center gap-1">
              <span class="whitespace-nowrap text-[15px] font-semibold tabular-nums sm:text-base" :class="getMonthlyBalance(account.id) < 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'">
                {{ isBalanceRevealed(account.id) ? formatCurrency(getMonthlyBalance(account.id)) : '••••••' }}
              </span>
              <button
                v-if="!showBalances"
                type="button"
                class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                :aria-label="isBalanceRevealed(account.id) ? 'Ocultar saldo' : 'Exibir saldo'"
                @click.stop="toggleBalanceReveal(account.id)"
              >
                <VIcon :name="isBalanceRevealed(account.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-3.5" />
              </button>
            </span>
            <span v-if="isBalanceRevealed(account.id) && !account.archived" class="whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">
              previsto {{ formatCurrency(getMonthlyProjected(account.id)) }}
            </span>
          </span>

          <span class="flex justify-end gap-1" @click.stop>
            <button
              v-if="!account.archived"
              type="button"
              title="Extrato"
              aria-label="Extrato"
              class="hidden h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white md:flex"
              @click="goToAccountTransactions(account, '/transactions/statement')"
            >
              <VIcon name="fa-file-alt" class="w-4 h-4" />
            </button>
              <DropdownMenu
                button-class="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                menu-class="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-10 overflow-hidden"
              >
                <template #icon>
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                  </svg>
                </template>
                <template #menu>
                  <button
                    @click.stop="openViewModal(account)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <VIcon name="fa-eye" class="w-4 h-4" />
                    Ver detalhes
                  </button>
                  <template v-if="!account.archived">
                    <button
                      @click.stop="goToAccountTransactions(account, '/transactions/statement')"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-file-alt" class="w-4 h-4" />
                      Extrato
                    </button>
                    <button
                      @click.stop="goToAccountTransactions(account, '/transactions/income')"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-plus-circle" class="w-4 h-4" />
                      Receita
                    </button>
                    <button
                      @click.stop="goToAccountTransactions(account, '/transactions/expense')"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-minus-circle" class="w-4 h-4" />
                      Despesa
                    </button>
                    <button
                      @click.stop="goToAccountTransactions(account, '/transactions/transfer')"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-share" class="w-4 h-4" />
                      Transferência
                    </button>
                    <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                    <button
                      @click.stop="openAdjustBalanceModal(account)"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-balance-scale" class="w-4 h-4" />
                      Reajustar Saldo
                    </button>
                    <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                    <button
                      @click.stop="openEditModal(account)"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                      Editar
                    </button>
                    <button
                      @click.stop="confirmArchive(account)"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <ArchiveIcon class="w-4 h-4" />
                      Arquivar
                    </button>
                    <button
                      @click.stop="confirmDelete(account)"
                      class="w-full px-4 py-2 text-left text-sm text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Excluir
                    </button>
                  </template>
                  <button
                    v-else
                    @click.stop="unarchiveAccount(account)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <ArchiveIcon class="w-4 h-4" />
                    Desarquivar
                  </button>
                </template>
              </DropdownMenu>
          </span>
        </div>
      </div>

      <!-- Nenhuma conta -->
      <EmptyState
        v-else
        title="Nenhuma conta encontrada"
        :description="searchQuery || activeFilters.length > 0 ? 'Tente ajustar os filtros' : 'Crie sua primeira conta'"
      />
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="lg" :title="modal.isEdit ? 'Editar Conta' : 'Nova Conta'" @close="closeModal" :footer-close="false">

        <form id="account-form" @submit.prevent="saveAccount" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tipo</label>
            <select
              v-model="modal.form.type"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            >
              <option value="checking">Conta Corrente</option>
              <option value="investment">Investimento</option>
              <option value="cash">Dinheiro</option>
            </select>
          </div>

          <div v-if="modal.form.type === 'checking' || modal.form.type === 'investment'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Instituição</label>
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3.5 py-3 text-gray-500 dark:border-gray-800 dark:text-gray-400">
                <div v-if="modal.form.institution_id" class="w-5 h-5 rounded overflow-hidden">
                  <InstitutionLogo v-if="getSelectedInstitution()?.logo_base64" :src="getSelectedInstitution()!.logo_base64" class="h-full w-full" />
                </div>
                <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </span>
              <input
                v-model="institutionSearch"
                @focus="showInstitutionDropdown = true"
                @blur="hideInstitutionDropdown"
                @input="filterInstitutions"
                type="text"
                placeholder="Buscar instituição..."
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              
              <!-- Dropdown -->
              <div
                v-if="showInstitutionDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  @mousedown="selectInstitution(null)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
                    <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                    </svg>
                  </div>
                  <span class="text-gray-500 dark:text-gray-400">Nenhuma instituição</span>
                </div>
                <div
                  v-for="institution in filteredInstitutions"
                  :key="institution.id"
                  @mousedown="selectInstitution(institution)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div 
                    class="w-6 h-6 rounded-lg overflow-hidden mr-3">
                    <InstitutionLogo v-if="institution.logo_base64" :src="institution.logo_base64" class="h-full w-full" />
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ institution.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
            <input
              v-model="modal.form.name"
              type="text"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Saldo Inicial</label>
            <CurrencyInput v-model="modal.form.initial_balance" />
          </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div v-if="modal.form.type === 'checking'">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Limite de Cheque Especial</label>
              <CurrencyInput v-model="modal.form.overdraft_limit" />
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Informações Adicionais</label>
            <textarea
              v-model="modal.form.additional_info"
              rows="3"
              placeholder="Agência, PIX, observações..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white resize-none"
            ></textarea>
          </div>

          <div class="col-span-2 space-y-4">
            <CheckboxSingle
              v-model="modal.form.is_default"
              id="is_default"
              label="Conta padrão"
            />

            <CheckboxSingle
              v-model="modal.form.exclude_from_totals"
              id="exclude_from_totals"
              label="Excluir dos totais"
            />
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="account-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Conta"
      :message="`Tem certeza que deseja excluir a conta: &quot;${deleteModal.account?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteAccount"
    />

    <!-- Modal de Arquivamento -->
    <ConfirmModal
      :show="archiveModal.show"
      title="Arquivar Conta"
      variant="default"
      :message="`Tem certeza que deseja arquivar a conta: &quot;${archiveModal.account?.name}&quot;`"
      confirm-label="Arquivar"
      confirming-label="Arquivando..."
      :loading="archiveModal.loading"
      @cancel="closeArchiveModal"
      @confirm="archiveAccount"
    >
      <template #extra>
        <p class="text-sm text-gray-500 dark:text-gray-400 mt-2">Ela some da lista principal e das opções de nova transação, mas as transações já lançadas continuam intactas. Você pode desarquivar quando quiser.</p>
      </template>
    </ConfirmModal>
      <!-- Modal de Visualização de Conta -->
    <BaseModal :show="viewModal.show" size="lg" title="Detalhes da Conta" @close="closeViewModal" :footer-close="false">
        <div v-if="viewModal.account" class="space-y-4">
          <!-- Header com Icone e Nome -->
          <div class="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
            <div class="w-12 h-12 rounded-lg bg-white dark:bg-gray-700 flex items-center justify-center shadow-sm shrink-0">
               <InstitutionLogo
                  v-if="viewModal.account.institutions?.logo_base64"
                  :src="viewModal.account.institutions.logo_base64"
                  class="h-full w-full rounded-lg"
                />
                <svg v-else class="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
            </div>
            <div>
              <h2 class="text-lg font-bold text-gray-900 dark:text-white">{{ viewModal.account.name }}</h2>
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-brand-100 text-brand-800 dark:bg-brand-900/30 dark:text-brand-300 mt-0.5">
                {{ getTypeLabel(viewModal.account.type) }}
              </span>
            </div>
          </div>

          <!-- Grid de Informações Financeiras — um card só, com divisores internos -->
          <div class="grid grid-cols-2 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800/30">
            <div class="border-b border-r border-gray-100 dark:border-gray-800 p-3">
              <p class="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Saldo Atual</p>
              <div class="flex items-center gap-1.5">
                <p class="text-base font-bold" :class="accountBalanceColorClassModal(viewModal.account.id)">
                  {{ isBalanceRevealed(viewModal.account.id) ? formatCurrency(getMonthlyBalance(viewModal.account.id)) : '••••••' }}
                </p>
                <button
                  v-if="!showBalances"
                  @click.stop="toggleBalanceReveal(viewModal.account.id)"
                  class="p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded transition-colors"
                  :title="isBalanceRevealed(viewModal.account.id) ? 'Ocultar saldo' : 'Exibir saldo'"
                >
                  <VIcon :name="isBalanceRevealed(viewModal.account.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-3" />
                </button>
              </div>
            </div>
            <div class="border-b border-gray-100 dark:border-gray-800 p-3">
              <p class="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Saldo Inicial</p>
              <p class="text-base font-bold text-gray-900 dark:text-white">
                 {{ formatCurrency(
                    getMonthlyData(viewModal.account.id).saldo_atual - (
                      getMonthlyData(viewModal.account.id).receitas +
                      getMonthlyData(viewModal.account.id).transf_creditadas -
                      getMonthlyData(viewModal.account.id).despesas -
                      getMonthlyData(viewModal.account.id).transf_debitadas
                    )
                  ) }}
              </p>
            </div>
            <div class="border-r border-gray-100 dark:border-gray-800 p-3">
              <p class="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Receitas (Mês)</p>
              <p class="text-sm font-semibold text-green-500">
                {{ formatCurrency(getMonthlyData(viewModal.account.id).receitas) }}
              </p>
            </div>
            <div class="p-3">
              <p class="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Despesas (Mês)</p>
              <p class="text-sm font-semibold text-red-500">
                {{ formatCurrency(getMonthlyData(viewModal.account.id).despesas) }}
              </p>
            </div>
          </div>

          <!-- Detalhes Adicionais -->
          <div class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
            <div v-if="viewModal.account.type === 'checking' && viewModal.account.id" class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Limite Cheque Especial</span>
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ formatCurrency(viewModal.account.overdraft_limit) }}</span>
            </div>

             <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Conta Padrão</span>
              <label class="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  :checked="viewModal.account.is_default"
                  @change="updateAccountFlag('is_default', ($event.target as HTMLInputElement).checked)"
                  class="sr-only peer"
                >
                <div
                  class="w-11 h-6 rounded-full transition-colors duration-200 relative peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 dark:peer-focus:ring-brand-800 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600"
                  :class="viewModal.account.is_default ? 'bg-brand-500 after:translate-x-full rtl:after:-translate-x-full after:border-white' : 'bg-gray-200 dark:bg-gray-700'"
                ></div>
              </label>
            </div>

            <div class="flex justify-between items-center px-3 py-2.5">
              <span class="text-sm text-gray-500 dark:text-gray-400">Excluir dos Totais</span>
              <label class="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  :checked="viewModal.account.exclude_from_totals"
                  @change="updateAccountFlag('exclude_from_totals', ($event.target as HTMLInputElement).checked)"
                  class="sr-only peer"
                >
                <div
                  class="w-11 h-6 rounded-full transition-colors duration-200 relative peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 dark:peer-focus:ring-brand-800 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600"
                  :class="viewModal.account.exclude_from_totals ? 'bg-brand-500 after:translate-x-full rtl:after:-translate-x-full after:border-white' : 'bg-gray-200 dark:bg-gray-700'"
                ></div>
              </label>
            </div>
          </div>

          <div v-if="viewModal.account.additional_info">
             <p class="text-xs text-gray-500 dark:text-gray-400 mb-1">Informações Adicionais</p>
             <div class="p-2.5 bg-gray-50 dark:bg-gray-800/50 rounded-lg text-sm text-gray-700 dark:text-gray-300">
               {{ viewModal.account.additional_info }}
             </div>
          </div>
        </div>

        <template #footer>
          <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
            <div class="grid grid-cols-2 sm:flex gap-3">
              <Button variant="outline" size="sm" icon="cancel" :on-click="closeViewModal">Fechar</Button>
              <Button variant="danger" size="sm" icon="delete" :on-click="deleteFromViewModal">Excluir</Button>
            </div>

            <div class="grid grid-cols-2 sm:flex gap-3">
              <Button variant="outline" size="sm" icon="view" :on-click="() => openStatementModal(viewModal.account)">Ver Extrato</Button>
              <Button variant="primary" size="sm" icon="edit" :on-click="editFromViewModal">Editar Conta</Button>
            </div>
          </div>
        </template>
    </BaseModal>

    <!-- Transaction Modal -->
    <Teleport to="body">
        <TransactionModal
            :is-open="showTransactionModal"
            :initial-type="transactionModalType"
            :initial-account-id="prefilledAccountId"
            :initial-amount="prefilledAmount"
            :initial-description="prefilledDescription"
            :allowed-methods="['account']"
            @close="handleCloseTransactionModal"
            @save="handleTransactionSaved"
            @type-change="handleTransactionTypeChange"
        />
    </Teleport>

    <!-- Modal de Reajuste de Saldo -->
    <BalanceAdjustmentModal
      :show="adjustBalanceModal.show"
      title="Reajustar Saldo"
      :entity-name="adjustBalanceModal.account?.name || ''"
      :entity-subtitle="adjustBalanceMonthLabel"
      :current-balance="adjustBalanceCurrent"
      :loading="adjustBalanceLoading"
      @close="closeAdjustBalanceModal"
      @save="handleAdjustBalanceSave"
    />
  </AdminLayout>

  <!-- Floating Action Menu -->
  <div class="fixed bottom-6 right-6 flex flex-col items-end space-y-4 z-[99999]" v-click-outside="() => showFabMenu = false">
    <!-- Menu Items -->
    <Transition
      enter-active-class="transition-all duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-4 scale-95"
      enter-to-class="opacity-100 translate-y-0 scale-100"
      leave-active-class="transition-all duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0 scale-100"
      leave-to-class="opacity-0 translate-y-4 scale-95"
    >
      <div v-if="showFabMenu" class="flex flex-col items-end space-y-3 mb-2 relative z-50">
        <!-- Nova Receita -->
        <button
          @click="openNewIncome"
          class="flex items-center gap-3 group mr-2"
        >
           <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">
            Nova Receita
          </span>
          <div class="w-10 h-10 bg-green-500 hover:bg-green-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
               <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 10l7-7m0 0l7 7m-7-7v18" />
            </svg>
          </div>
        </button>

        <!-- Nova Despesa -->
        <button
          @click="openNewExpense"
          class="flex items-center gap-3 group mr-2"
        >
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">
            Nova Despesa
          </span>
          <div class="w-10 h-10 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
               <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
          </div>
        </button>

         <!-- Nova Transferência -->
        <button
          @click="openNewTransfer"
          class="flex items-center gap-3 group mr-2"
        >
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">
            Nova Transferência
          </span>
          <div class="w-10 h-10 bg-blue-500 hover:bg-blue-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"></path></svg>
          </div>
        </button>
        
        <!-- Nova Conta -->
        <button
          @click="openCreateModal"
          class="flex items-center gap-3 group mr-2"
        >
           <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">
            Nova Conta
          </span>
          <div class="w-10 h-10 bg-blue-500 hover:bg-blue-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
               <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
          </div>
        </button>
      </div>
    </Transition>

    <!-- Main FAB -->
    <button
      @click="toggleFabMenu"
      class="w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50 transform"
      :class="{ 'rotate-45': showFabMenu }"
      title="Novo"
    >
      <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
      </svg>
    </button>
    
    <!-- Backdrop for mobile/click-outside -->
    <div 
        v-if="showFabMenu" 
        class="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40"
        @click="showFabMenu = false"
    ></div>
  </div>
</template>

<script setup lang="ts">
import InstitutionLogo from '@/components/financial/InstitutionLogo.vue';
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue';
import PageCard from '@/components/ui/PageCard.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { storeToRefs } from 'pinia';
import vClickOutside from '@/components/common/v-click-outside.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import BalanceAdjustmentModal, { type BalanceAdjustmentPayload } from '@/components/financial/BalanceAdjustmentModal.vue';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import { ArchiveIcon } from '@/icons';

defineOptions({
  name: 'AccountsList'
});

const route = useRoute();
const router = useRouter();
const currentPageTitle = ref('Contas');
const workspaceStore = useWorkspaceStore();
const { user } = useAuth();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { error: showError } = useToast();
const { showBalances } = useBalanceVisibility();

// Revelação individual de saldo quando a preferência global está oculta —
// não persiste, é só enquanto a tela estiver aberta.
const revealedBalances = ref<Record<string, boolean>>({});
const isBalanceRevealed = (id: string) => showBalances.value || !!revealedBalances.value[id];
const toggleBalanceReveal = (id: string) => {
  revealedBalances.value[id] = !revealedBalances.value[id];
};

const loading = ref(false);
const accounts = ref<any[]>([]);
const institutions = ref<any[]>([]);
const monthlyBalances = ref<Record<string, any>>({});
const searchQuery = ref('');
const statusFilter = ref<'active' | 'archived'>('active');
const activeFilters = ref<string[]>([]);
const activeActionsDropdown = ref<string | null>(null);
const showFabMenu = ref(false);
const showTransactionModal = ref(false);
const transactionModalType = ref<'income' | 'expense' | 'transfer'>('expense');
const prefilledAccountId = ref<string | undefined>(undefined);
const prefilledAmount = ref<number | undefined>(undefined);
const prefilledDescription = ref<string | undefined>(undefined);

const adjustBalanceModal = ref<{ show: boolean; account: any }>({ show: false, account: null });
const adjustBalanceLoading = ref(false);
const adjustBalanceCurrent = computed(() =>
  adjustBalanceModal.value.account ? getMonthlyBalance(adjustBalanceModal.value.account.id) : 0
);
const adjustBalanceMonthLabel = computed(() => {
  const label = selectedMonth.value.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
});

const toggleFabMenu = () => {
  showFabMenu.value = !showFabMenu.value;
};

const openNewExpense = () => {
  showFabMenu.value = false;
  router.push('/accounts/transactions/statement/expense');
};

const openNewTransfer = () => {
  showFabMenu.value = false;
  router.push('/accounts/transactions/statement/transfer');
};



const openNewIncome = () => {
    showFabMenu.value = false;
    router.push('/accounts/transactions/statement/income');
};

const handleCloseTransactionModal = () => {
    showTransactionModal.value = false;
    prefilledAccountId.value = undefined;
    prefilledAmount.value = undefined;
    prefilledDescription.value = undefined;
    // Fluxo antigo (FAB) navega pra sub-rota ao abrir — sair dela também via
    // rota. Se já estivermos em /accounts (ex: aberto via Reajustar Saldo),
    // não há navegação real a fazer.
    if (route.path !== '/accounts') {
        router.push('/accounts');
    }
};

const handleTransactionTypeChange = (type: 'income' | 'expense') => {
    router.push(`/accounts/transactions/statement/${type}`);
};

const handleTransactionSaved = () => {
    fetchAccounts();
    fetchMonthlyBalances();
};

const selectedMonth = ref(new Date());

const getMonthlyData = (accountId: string) => {
  return monthlyBalances.value[accountId] ?? {
    receitas: 0,
    transf_creditadas: 0,
    despesas: 0,
    transf_debitadas: 0,
    saldo_atual: 0,
    initial_balance: 0 // Fallback will be updated in fetch
  };
};

const getMonthlyBalance = (accountId: string) => {
  return monthlyBalances.value[accountId]?.saldo_atual ?? 0;
};

// Mesma lógica, tons -500 pro modal de detalhes (fundo claro, precisa de
// mais contraste que os cards escuros acima).
const accountBalanceColorClassModal = (accountId: string) => {
  const balance = getMonthlyBalance(accountId);
  if (balance > 0) return 'text-green-500';
  if (balance < 0) return 'text-red-500';
  return 'text-gray-900 dark:text-white';
};

const fetchMonthlyBalances = async () => {
  if (!currentWorkspace.value) return;
  
  // Start of month - ensuring UTC format YYYY-MM-01
  const d = new Date(selectedMonth.value);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  // Use simple date string which Postgres interprets as 00:00:00 of that date
  const startOfMonth = `${year}-${month}-01`;

  console.log('--- DEBUG FETCH ---');
  console.log('Selected Month:', selectedMonth.value);
  console.log('Start of Month (String):', startOfMonth);
  console.log('Accounts IDs:', accounts.value.map(a => a.id));

  try {
    // Call RPC to get smart balances (latest known balance up to this month)
    const { data, error } = await supabase
      .rpc('get_balances_for_month', {
        p_month: startOfMonth,
        p_workspace_id: currentWorkspace.value.id
      });

    console.log('RPC Error:', error);
    console.log('RPC Data:', data);

    if (error) throw error;

    const balances: Record<string, any> = {};
    
    // Helper to generate YYYY-MM key
    const getYearMonthKey = (d: Date) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        return `${y}-${m}`;
    };
    
    // Key for the selected month (Local time, as selected by user)
    const selectedDateObj = new Date(selectedMonth.value);
    const selectedKey = getYearMonthKey(selectedDateObj);

    console.log('DEBUG: Selected Key (Local):', selectedKey);

    // Populate balances
    accounts.value.forEach(acc => {
       const accDate = new Date(acc.created_at);
       const accKey = getYearMonthKey(accDate);
       
       // Simple string comparison for "before creation"
       const isBeforeCreation = selectedKey < accKey;
       const defaultBalance = isBeforeCreation ? 0 : Number(acc.initial_balance);
       
       balances[acc.id] = {
         receitas: 0,
         transf_creditadas: 0,
         transf_debitadas: 0,
         despesas: 0,
         saldo_atual: defaultBalance,
         initial_balance: defaultBalance 
       };
    });

    data?.forEach((item: any) => {
      // API returns "2025-12-01 ...". We just want the YYYY-MM part.
      // Assuming item.month is an ISO-like string YYYY-MM-DD...
      const itemKey = String(item.month).substring(0, 7);
      
      console.log(`DEBUG: Comparing Item ${itemKey} with Selected ${selectedKey}`);
      
      // Parse values to ensure math works and MAP from RPC English keys to Portuguese State keys
      const parsedItem = {
          ...item,
          receitas: Number(item.income || 0),           // RPC returns 'income'
          transf_creditadas: Number(item.transfers_in || 0), // RPC returns 'transfers_in'
          transf_debitadas: Number(item.transfers_out || 0), // RPC returns 'transfers_out'
          despesas: Number(item.expenses || 0),         // RPC returns 'expenses'
          saldo_atual: Number(item.saldo_atual || 0),
          initial_balance: Number(item.initial_balance || 0)
      };

      if (itemKey === selectedKey) {
          // Exact match
          balances[item.account_id] = parsedItem;
      } else {
          // Carry-over
          balances[item.account_id] = {
              ...parsedItem,
              receitas: 0,
              transf_creditadas: 0,
              transf_debitadas: 0,
              despesas: 0,
              // Keep saldo_atual
          };
      }
    });
    
    console.log('Final Balances Map:', balances);
    monthlyBalances.value = balances;

  } catch (err) {
    console.error('Erro ao buscar saldos mensais:', err);
  }
};

watch(selectedMonth, () => {
  fetchMonthlyBalances();
});

watch(statusFilter, () => {
  fetchAccounts();
});

watch(accounts, () => {
  if (accounts.value.length > 0) {
    fetchMonthlyBalances();
  }
});

// Inicializar busca com parâmetro da URL
onMounted(() => {
  const urlParams = new URLSearchParams(window.location.search);
  const searchParam = urlParams.get('search');
  if (searchParam) {
    searchQuery.value = decodeURIComponent(searchParam);
  }
  
  if (currentWorkspace.value) {
    fetchAccounts();
    fetchInstitutions();
  }
});

const accountTypes = [
  { value: 'checking', label: 'Corrente', icon: 'fa-university' },
  { value: 'investment', label: 'Investimento', icon: 'fa-chart-line' },
  { value: 'cash', label: 'Dinheiro', icon: 'fa-wallet' }
];

// Form padrão para reset
const getDefaultForm = () => ({
  name: '',
  type: 'checking',
  initial_balance: 0,
  overdraft_limit: 0,
  is_default: false,
  exclude_from_totals: false,
  institution_id: null as string | null,
  additional_info: ''
});

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  accountId: null as string | null,
  form: getDefaultForm()
});

const deleteModal = ref({
  show: false,
  loading: false,
  account: null as any
});

const archiveModal = ref<{ show: boolean; loading: boolean; account: any }>({
  show: false,
  loading: false,
  account: null
});

const viewModal = ref({
  show: false,
  account: null as any
});

const openStatementModal = (account: any) => {
  router.push(`/transactions/statement?account=${account.id}`);
};

const updateAccountFlag = async (field: 'is_default' | 'exclude_from_totals', value: boolean) => {
  if (!viewModal.value.account) return;
  const accountId = viewModal.value.account.id;

  try {
    const { error } = await supabase
      .from('accounts')
      .update({ [field]: value })
      .eq('id', accountId);

    if (error) throw error;

    await fetchAccounts();
    const updated = accounts.value.find(a => a.id === accountId);
    if (updated) viewModal.value.account = updated;
  } catch (err) {
    console.error(`Erro ao atualizar ${field}:`, err);
    showError('Erro ao salvar alteração. Tente novamente.');
  }
};

const goToAccountTransactions = (account: any, path: string) => {
  activeActionsDropdown.value = null;
  router.push(`${path}?account=${account.id}`);
};

const openAdjustBalanceModal = (account: any) => {
  activeActionsDropdown.value = null;
  adjustBalanceModal.value = { show: true, account };
};

const closeAdjustBalanceModal = () => {
  adjustBalanceModal.value.show = false;
  adjustBalanceModal.value.account = null;
};

const handleAdjustBalanceSave = async ({ option, newBalance, diff: rawDiff }: BalanceAdjustmentPayload) => {
  const account = adjustBalanceModal.value.account;
  if (!account || !currentWorkspace.value) return;
  // Arredonda em centavos: a diferença vem de subtração em float no front e
  // chegava ao banco como 239.0699999999997.
  const diff = Math.round(rawDiff * 100) / 100;

  // "Eu mesmo quero criar" / "Vou criar uma transferência" — devolve o
  // controle pro usuário no formulário normal de transação, já com a conta
  // selecionada. Não é o modal quem grava nada nesses 2 casos.
  if (option === 'manual' || option === 'transfer') {
    prefilledAccountId.value = account.id;
    prefilledAmount.value = Math.abs(diff);
    prefilledDescription.value = 'Ajuste de Saldo';
    transactionModalType.value = option === 'transfer' ? 'transfer' : (diff >= 0 ? 'income' : 'expense');
    showTransactionModal.value = true;
    closeAdjustBalanceModal();
    return;
  }

  if (option === 'auto' && Math.abs(diff) < 0.005) {
    closeAdjustBalanceModal();
    return;
  }

  adjustBalanceLoading.value = true;
  try {
    if (option === 'auto') {
      const adjustType = diff >= 0 ? 'income' : 'expense';
      const { data: adjustCategory } = await supabase
        .from('categories')
        .select('id')
        .is('workspace_id', null)
        .eq('type', adjustType)
        .eq('name', 'Ajuste de Saldo')
        .maybeSingle();
      const { error } = await supabase.from('transactions').insert({
        workspace_id: currentWorkspace.value.id,
        account_id: account.id,
        amount: Math.abs(diff),
        type: adjustType,
        category_id: adjustCategory?.id || null,
        merchant_name: 'Ajuste de Saldo',
        date: new Date().toISOString(),
        done: true,
      });
      if (error) throw error;
    } else if (option === 'initial') {
      // account.initial_balance é o valor real e original da conta
      // (independe do mês selecionado no carousel) — soma a diferença do
      // ajuste direto nele, sem criar transação nova.
      const newInitialBalance = account.initial_balance + diff;
      const { error } = await supabase.rpc('upsert_account', {
        p_id: account.id,
        p_name: account.name,
        p_type: account.type,
        p_initial_balance: newInitialBalance,
        p_overdraft_limit: account.overdraft_limit || 0,
        p_is_default: account.is_default,
        p_exclude_from_totals: account.exclude_from_totals,
        p_institution_id: account.institution_id,
        p_additional_info: account.additional_info,
        p_workspace_id: currentWorkspace.value.id,
      });
      if (error) throw error;
    }

    await fetchAccounts();
    await fetchMonthlyBalances();
    closeAdjustBalanceModal();
  } catch (err) {
    console.error('Erro ao reajustar saldo:', err);
    showError('Erro ao reajustar saldo. Tente novamente.');
  } finally {
    adjustBalanceLoading.value = false;
  }
};

// Deep linking for modals
const syncModalsWithRoute = () => {
    const { id } = route.params;
    const name = route.name as string;

    if (name === 'AccountsNew') {
        resetModal();
        modal.value.show = true;
        return;
    }

    if (name === 'AccountTransactionIncome') {
        transactionModalType.value = 'income';
        showTransactionModal.value = true;
        viewModal.value = { show: false, account: null };
        modal.value.show = false;
        return;
    }

    if (name === 'AccountTransactionExpense') {
        transactionModalType.value = 'expense';
        showTransactionModal.value = true;
        viewModal.value = { show: false, account: null };
        modal.value.show = false;
        return;
    }

    if (name === 'AccountTransactionTransfer') {
        transactionModalType.value = 'transfer';
        showTransactionModal.value = true;
        viewModal.value = { show: false, account: null };
        modal.value.show = false;
        return;
    }

    // Link/favorito antigo pro extrato embutido — redireciona pra tela de
    // Extrato de verdade, já filtrada por essa conta.
    if (name === 'AccountStatement' && id) {
        router.replace(`/transactions/statement?account=${id}`);
        return;
    }

    if (id) {
        if (accounts.value.length === 0) return;

        const account = accounts.value.find(a => a.id === id);
        if (account) {
            if (name === 'AccountView') {
                viewModal.value = { show: true, account };
                modal.value.show = false;
                showTransactionModal.value = false;
            } else if (name === 'AccountEdit') {
                handleFillEditModal(account);
                viewModal.value = { show: false, account: null };
            }
        }
    } else {
        viewModal.value = { show: false, account: null };
        modal.value.show = false;
        showTransactionModal.value = false;
    }
};

watch(accounts, syncModalsWithRoute);
const openViewModal = (account: any) => {
  router.push(`/accounts/${account.id}/view`);
};

const closeViewModal = () => {
    router.push('/accounts');
};

const editFromViewModal = () => {
  const account = viewModal.value.account;
  openEditModal(account);
};

const deleteFromViewModal = () => {
  const account = viewModal.value.account;
  confirmDelete(account);
};

// Estados para dropdown customizado de instituições
const showInstitutionDropdown = ref(false);
const institutionSearch = ref('');
const filteredInstitutions = ref<any[]>([]);

const filteredAccounts = computed(() => {
  let result = accounts.value;

  // Filtro por tipo
  if (activeFilters.value.length > 0) {
    result = result.filter(acc => activeFilters.value.includes(acc.type));
  }

  // Filtro por busca
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase();
    result = result.filter(acc => acc.name.toLowerCase().includes(query));
  }

  return result;
});

const toggleFilter = (type: string) => {
  const index = activeFilters.value.indexOf(type);
  if (index > -1) {
    activeFilters.value.splice(index, 1);
  } else {
    activeFilters.value.push(type);
  }
};

// Resumo: só contas que entram nos totais (exclude_from_totals fica de fora).
const accountsInTotals = computed(() => filteredAccounts.value.filter(a => !a.exclude_from_totals && !a.archived));
const excludedCount = computed(() => filteredAccounts.value.filter(a => a.exclude_from_totals && !a.archived).length);

const accountInflow = (accountId: string) => {
  const data = getMonthlyData(accountId);
  return data.receitas + data.transf_creditadas;
};
const accountOutflow = (accountId: string) => {
  const data = getMonthlyData(accountId);
  return data.despesas + data.transf_debitadas;
};
// Saldo no fim do mês contando as pendentes (saldo_previsto do RPC).
const getMonthlyProjected = (accountId: string) => {
  const data = monthlyBalances.value[accountId];
  return Number(data?.saldo_previsto ?? data?.saldo_atual ?? 0);
};

const sumAccounts = (fn: (id: string) => number) => accountsInTotals.value.reduce((sum, a) => sum + fn(a.id), 0);
const totalBalance = computed(() => sumAccounts(getMonthlyBalance));
const totalProjected = computed(() => sumAccounts(getMonthlyProjected));
const totalInflow = computed(() => sumAccounts(accountInflow));
const totalOutflow = computed(() => sumAccounts(accountOutflow));
const totalStart = computed(() => totalBalance.value - totalInflow.value + totalOutflow.value);

// "Onde está o dinheiro": as 3 contas com mais saldo + "Outras".
const SLICE_COLORS = ['#34d399', '#60a5fa', '#c084fc'];
const balanceSlices = computed(() => {
  const positive = accountsInTotals.value
    .map(a => ({ id: a.id, name: a.name, value: getMonthlyBalance(a.id) }))
    .filter(a => a.value > 0)
    .sort((a, b) => b.value - a.value);
  const total = positive.reduce((sum, a) => sum + a.value, 0);
  if (total <= 0) return [];
  const top = positive.slice(0, 3).map((a, i) => ({ ...a, color: SLICE_COLORS[i] }));
  const rest = positive.slice(3).reduce((sum, a) => sum + a.value, 0);
  if (rest > 0) top.push({ id: '__other__', name: 'Outras', value: rest, color: '#78716c' });
  return top.map(a => ({ ...a, pct: Math.max(1, Math.round((a.value / total) * 100)) }));
});


const getTypeLabel = (type: string) => {
  const typeObj = accountTypes.find(t => t.value === type);
  return typeObj?.label || type;
};

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
};

const formatArchivedDate = (isoDate: string | null) => {
  if (!isoDate) return '';
  return new Date(isoDate).toLocaleDateString('pt-BR');
};

// Funções auxiliares para modal
const resetModal = () => {
  modal.value = {
    show: false,
    loading: false,
    isEdit: false,
    accountId: null,
    form: getDefaultForm()
  };
  institutionSearch.value = '';
};


const openEditModal = (account: any) => {
  router.push(`/accounts/${account.id}/edit`);
};

const handleFillEditModal = (account: any) => {
  const institution = institutions.value.find(i => i.id === account.institution_id);
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    accountId: account.id,
    form: {
      name: account.name,
      type: account.type,
      initial_balance: account.initial_balance,
      overdraft_limit: account.overdraft_limit,
      is_default: account.is_default,
      exclude_from_totals: account.exclude_from_totals,
      institution_id: account.institution_id,
      additional_info: account.additional_info || ''
    }
  };
  institutionSearch.value = institution?.name || '';
};

// Watcher para controlar modal via rotas
watch(() => [route.params.id, route.name], syncModalsWithRoute, { immediate: true });

// Watcher para definir instituição automaticamente quando tipo for 'cash'
watch(() => modal.value.form.type, (newType) => {
  if (newType === 'cash') {
    modal.value.form.institution_id = 'b3a76cf0-a62b-4ce9-8d18-7d74dd06cd2d';
    institutionSearch.value = '';
  } else if (newType !== 'checking' && newType !== 'investment') {
    modal.value.form.institution_id = null;
    institutionSearch.value = '';
  }
});

// Watcher para processar rota de edição quando contas são carregadas

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const { data: accountsData, error: accountsError } = await supabase
      .from('accounts')
      .select(`
        *,
        institutions (
          name,
          slug,
          logo_base64
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('archived', statusFilter.value === 'archived')
      .order('is_default', { ascending: false })
      .order('name', { ascending: true });

    if (accountsError) throw accountsError;

    // Collect initial transaction IDs
    const transactionIds = accountsData
        .map(acc => acc.initial_balance_transaction_id)
        .filter(id => id !== null);
    
    // Fetch transactions if any
    const transactionsMap: Record<string, any> = {};
    if (transactionIds.length > 0) {
        const { data: transactionsData, error: transactionsError } = await supabase
            .from('transactions')
            .select('id, amount, type')
            .in('id', transactionIds);
            
        if (!transactionsError && transactionsData) {
            transactionsData.forEach(tx => {
                transactionsMap[tx.id] = tx;
            });
        }
    }

    accounts.value = (accountsData || []).map(acc => {
        let initialBalance = 0;
        const initialTx = acc.initial_balance_transaction_id ? transactionsMap[acc.initial_balance_transaction_id] : null;

        if (initialTx) {
            const amt = Number(initialTx.amount);
            initialBalance = initialTx.type === 'expense' ? -amt : amt;
        }
        
        return {
            ...acc,
            initial_balance: initialBalance,
            initial_transaction: initialTx // Keep structure consistent if used elsewhere
        };
    });
  } catch (err) {
    console.error('Erro ao buscar contas:', err);
  } finally {
    loading.value = false;
  }
};

const fetchInstitutions = async () => {
  try {
    const { data, error } = await supabase
      .from('institutions')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    institutions.value = data || [];
    // Filtrar dinheiro físico da lista inicial
    filteredInstitutions.value = (data || []).filter(inst => 
      inst.id !== 'b3a76cf0-a62b-4ce9-8d18-7d74dd06cd2d'
    );
  } catch (err) {
    console.error('Erro ao buscar instituições:', err);
  }
};

const filterInstitutions = () => {
  const search = institutionSearch.value.toLowerCase();
  filteredInstitutions.value = institutions.value.filter(inst => 
    inst.name.toLowerCase().includes(search) && 
    inst.id !== 'b3a76cf0-a62b-4ce9-8d18-7d74dd06cd2d' // Excluir dinheiro físico
  );
};

const selectInstitution = (institution: any) => {
  if (institution) {
    modal.value.form.institution_id = institution.id;
    institutionSearch.value = institution.name;
    
    // Se o nome estiver vazio, definir como "Conta [Nome da Instituição]"
    if (!modal.value.form.name.trim()) {
      modal.value.form.name = `Conta ${institution.name}`;
    }
  } else {
    modal.value.form.institution_id = null;
    institutionSearch.value = '';
  }
  showInstitutionDropdown.value = false;
};

const hideInstitutionDropdown = () => {
  setTimeout(() => {
    showInstitutionDropdown.value = false;
  }, 200);
};

const getSelectedInstitution = () => {
  return institutions.value.find(i => i.id === modal.value.form.institution_id);
};

const openCreateModal = () => {
  showFabMenu.value = false;
  router.push('/accounts/new');
};

const closeModal = () => {
  modal.value.show = false;
  router.push('/accounts');
};

const saveAccount = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;
  try {
    const { error } = await supabase.rpc('upsert_account', {
      p_id: modal.value.isEdit ? modal.value.accountId : null,
      p_name: modal.value.form.name,
      p_type: modal.value.form.type,
      p_initial_balance: Number(modal.value.form.initial_balance) || 0,
      p_overdraft_limit: Number(modal.value.form.overdraft_limit) || 0,
      p_is_default: modal.value.form.is_default,
      p_exclude_from_totals: modal.value.form.exclude_from_totals,
      p_institution_id: modal.value.form.institution_id || null,
      p_additional_info: modal.value.form.additional_info,
      p_workspace_id: currentWorkspace.value.id
    });

    if (error) throw error;

    await fetchAccounts();
    closeModal();
    
    // Update viewModal if open
    if (viewModal.value.show && viewModal.value.account) {
        const updatedAccount = accounts.value.find(a => a.id === viewModal.value.account.id);
        if (updatedAccount) {
            viewModal.value.account = updatedAccount;
        }
    }
  } catch (err: any) {
    console.error('Erro ao salvar conta:', err);
    
    // Verificar se é erro de duplicação de nome
    if (err.code === '23505' && err.message?.includes('accounts_workspace_id_name_key')) {
      showError('Já existe uma conta com este nome. Escolha um nome diferente.');
    } else {
      showError('Erro ao salvar conta. Tente novamente.');
    }
  } finally {
    modal.value.loading = false;
  }
};

const confirmDelete = (account: any) => {
  deleteModal.value = {
    show: true,
    loading: false,
    account
  };
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.account = null;
};

const deleteAccount = async () => {
  if (!deleteModal.value.account) return;

  deleteModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('accounts')
      .delete()
      .eq('id', deleteModal.value.account.id);

    if (error) throw error;

    await fetchAccounts();
    closeDeleteModal();
  } catch (err) {
    console.error('Erro ao excluir conta:', err);
  } finally {
    deleteModal.value.loading = false;
  }
};

const confirmArchive = (account: any) => {
  archiveModal.value = {
    show: true,
    loading: false,
    account
  };
  activeActionsDropdown.value = null;
};

const closeArchiveModal = () => {
  archiveModal.value.show = false;
  archiveModal.value.account = null;
};

const archiveAccount = async () => {
  if (!archiveModal.value.account) return;

  archiveModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('accounts')
      .update({ archived: true, archived_at: new Date().toISOString() })
      .eq('id', archiveModal.value.account.id);

    if (error) throw error;

    await fetchAccounts();
    closeArchiveModal();
  } catch (err) {
    console.error('Erro ao arquivar conta:', err);
    showError('Erro ao arquivar conta. Tente novamente.');
  } finally {
    archiveModal.value.loading = false;
  }
};

const unarchiveAccount = async (account: any) => {
  activeActionsDropdown.value = null;
  try {
    const { error } = await supabase
      .from('accounts')
      .update({ archived: false, archived_at: null })
      .eq('id', account.id);

    if (error) throw error;

    await fetchAccounts();
  } catch (err) {
    console.error('Erro ao desarquivar conta:', err);
    showError('Erro ao desarquivar conta. Tente novamente.');
  }
};

// Watcher para buscar contas quando workspace for carregado
watch(currentWorkspace, (newWorkspace) => {
  if (newWorkspace) {
    fetchAccounts();
    fetchInstitutions();
  }
});
</script>
<style scoped>
/* Remove incrementadores dos campos numéricos */
input[type="number"]::-webkit-outer-spin-button,
input[type="number"]::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

input[type="number"] {
  -moz-appearance: textfield;
}
</style>
