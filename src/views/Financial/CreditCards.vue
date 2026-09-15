<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <!-- Header com busca -->
      <div class="mb-6 space-y-4">
        <div class="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie seus cartões de crédito, limites e faturas.
          </p>

          <!-- Busca + Toggle Ativos/Arquivados -->
          <div class="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:max-w-md">
            <div class="relative flex-1">
              <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Buscar cartão..."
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
              :title="statusFilter === 'archived' ? 'Mostrando arquivados — clique para ver ativos' : 'Ver cartões arquivados'"
            >
              <ArchiveIcon class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <!-- Mês Carousel -->
      <div class="mb-6">
        <MonthCarousel v-model="selectedMonth" full-width bordered />
      </div>

      <!-- Loading -->
      <LoadingSpinner v-if="loading" />

      <!-- Grid de Cartões -->
      <CardGrid v-else-if="filteredCards.length > 0">
        <div
          v-for="card in filteredCards"
          :key="card.id"
          @click="openViewModal(card)"
          class="relative bg-gradient-to-br from-gray-900 to-gray-800 rounded-2xl p-6 text-white shadow-xl hover:shadow-2xl transition-all duration-300 cursor-pointer"
        >
          <!-- Header do Cartão -->
          <div class="flex items-start justify-between mb-6">
            <div class="flex items-center gap-3">
              <div class="w-12 h-12 shrink-0 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center overflow-hidden">
                <img
                  v-if="getSelectedAccount(card.default_payment_account_id)?.institutions?.logo_base64"
                  :src="getSelectedAccount(card.default_payment_account_id).institutions.logo_base64"
                  alt=""
                  class="w-full h-full rounded-xl object-cover"
                />
                <CardBrandIcon v-else :brand="card.brand" class="w-8 h-8 text-white" />
              </div>
              <div class="min-w-0">
                <h3 class="text-base font-bold text-white truncate">{{ card.name }}</h3>
                <div class="flex items-center gap-2 mt-0.5">
                  <CardBrandIcon :brand="card.brand" class="w-5 h-5 shrink-0 text-white/70" />
                  <p class="text-sm text-white/70 truncate">{{ brandLabel(card.brand) }}</p>
                  <div
                    v-if="card.is_main"
                    class="px-2 py-0.5 bg-green-500/20 text-green-300 text-[10px] font-bold uppercase tracking-wider rounded-md border border-green-500/30 shrink-0"
                  >
                    Principal
                  </div>
                </div>
              </div>
            </div>
            
            <!-- Menu de Ações -->
            <div class="flex items-center gap-2">
              <!-- Dropdown Adicionar -->
              <div class="relative" v-click-outside="closeAddDropdown">
                <button
                  @click.stop="toggleAddDropdown(card.id)"
                  class="p-2 text-white/60 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                  title="Adicionar transação"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                </button>
                
                <!-- Dropdown Menu Adicionar -->
                <div
                  v-if="activeAddDropdown === card.id"
                  class="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-10"
                >
                  <button
                    @click.stop="addExpense(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-t-lg flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                    </svg>
                    Adicionar Despesa
                  </button>
                  <button
                    @click.stop="addRefund(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-b-lg flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                    </svg>
                    Adicionar Estorno
                  </button>
                </div>
              </div>
              
              <!-- Botão Extrato -->
              <button
                @click.stop="goToStatement(card)"
                class="p-2 text-white/60 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                title="Ver extrato"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </button>
              
              <!-- Dropdown Ações -->
              <div class="relative" v-click-outside="closeActionsDropdown">
                <button
                  @click.stop="toggleActionsDropdown(card.id)"
                  class="p-2 text-white/60 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                  title="Mais ações"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                  </svg>
                </button>
                
                <!-- Dropdown Menu Ações -->
                <div
                  v-if="activeActionsDropdown === card.id"
                  class="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-10 overflow-hidden"
                >
                  <button
                    @click.stop="openViewModal(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Ver Detalhes
                  </button>
                  <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                  <template v-if="!card.archived">
                  <button
                    @click.stop="openRegisterPayment(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Registrar Pagamento
                  </button>
                  <button
                    @click.stop="adjustInvoice(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    Reajustar Fatura
                  </button>
                  <button
                    @click.stop="installInvoice(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                    Parcelar Fatura
                  </button>
                  <button
                    @click.stop="invoiceHistory(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Histórico de Faturas
                  </button>
                  <!-- Gráficos: ainda não implementado, escondido por enquanto
                  <button
                    @click="showCharts(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                    Gráficos
                  </button>
                  -->
                  <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                  <button
                    @click.stop="openEditModal(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                    Editar
                  </button>
                  <button
                    @click.stop="confirmArchive(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <ArchiveIcon class="w-4 h-4" />
                    Arquivar
                  </button>
                  <button
                    @click.stop="confirmDelete(card)"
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
                    @click.stop="unarchiveCard(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <ArchiveIcon class="w-4 h-4" />
                    Desarquivar
                  </button>
                </div>
              </div>
            </div>
          </div>

          <template v-if="!card.archived">
          <!-- Informações Financeiras -->
          <div class="grid grid-cols-3 gap-4 mb-4">
            <div>
              <p class="text-xs text-white/60 mb-1">Limite</p>
              <p class="text-sm font-semibold text-white">{{ isBalanceRevealed(card.id) ? formatCurrency(card.limit_amount) : '••••••' }}</p>
            </div>
            <div>
              <p class="text-xs text-white/60 mb-1">Em aberto</p>
              <p class="text-sm font-semibold text-orange-300">{{ isBalanceRevealed(card.id) ? formatCurrency(card.invoices?.[0]?.total_amount || 0) : '••••••' }}</p>
            </div>
            <div>
              <p class="text-xs text-white/60 mb-1">Disponível</p>
              <p class="text-sm font-semibold text-green-300">{{ isBalanceRevealed(card.id) ? formatCurrency((card.limit_amount || 0) - (card.invoices?.[0]?.total_amount || 0)) : '••••••' }}</p>
            </div>
          </div>

          <!-- Barra de Progresso do Limite -->
          <div class="mb-6">
            <ProgressBar :value="getLimitUsagePercentage(card)" size="lg" label-position="inside" track-class="bg-gray-300" />
          </div>

          <!-- Detalhes da Conta -->
          <div class="grid grid-cols-3 gap-4 mb-6 text-xs">
            <div>
              <p class="text-white/60 mb-1">Conta</p>
              <button
                v-if="getAccountName(card.default_payment_account_id)"
                @click.stop="goToAccount(card.default_payment_account_id)"
                class="text-white font-medium hover:text-blue-300 underline transition-colors text-left"
              >
                {{ getAccountName(card.default_payment_account_id) }}
              </button>
              <p v-else class="text-white font-medium">A definir</p>
            </div>
            <div>
              <p class="text-white/60 mb-1">Fechamento</p>
              <p class="text-white font-medium">
                {{ card.is_closing_date_dynamic 
                  ? `${card.closing_days_buffer}d antes` 
                  : `${String(card.closing_day).padStart(2, '0')}/${getMonthName(card.invoices?.[0]?.month)}` 
                }}
              </p>
            </div>
            <div>
              <p class="text-white/60 mb-1">Vencimento</p>
              <p class="text-white font-medium">{{ String(card.due_day).padStart(2, '0') }}/{{ getMonthName(card.invoices?.[0]?.month) }}</p>
            </div>
          </div>

          <!-- Seção da Fatura -->
          <div class="border-t border-white/20 pt-4">
            <div class="flex items-center justify-between mb-1">
              <span class="text-sm font-medium text-white">Fatura</span>
              <div class="flex items-center gap-2">
                <span class="text-lg font-bold text-white">{{ isBalanceRevealed(card.id) ? formatCurrency(card.invoices?.[0]?.total_amount || 0) : '••••••' }}</span>
                <button
                  v-if="!showBalances"
                  @click.stop="toggleBalanceReveal(card.id)"
                  class="p-1 text-white/60 hover:text-white rounded-lg transition-colors"
                  :title="isBalanceRevealed(card.id) ? 'Ocultar saldo' : 'Exibir saldo'"
                >
                  <VIcon :name="isBalanceRevealed(card.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
                </button>
              </div>
            </div>
            <div v-if="isBalanceRevealed(card.id) && (getInvoiceBreakdown(card.invoices?.[0]?.id).refunded > 0.005 || getInvoiceBreakdown(card.invoices?.[0]?.id).paid > 0.005)" class="flex items-center justify-end gap-3 mb-3 text-xs">
              <span v-if="getInvoiceBreakdown(card.invoices?.[0]?.id).refunded > 0.005" class="text-amber-300">
                Estornos: {{ formatCurrency(getInvoiceBreakdown(card.invoices?.[0]?.id).refunded) }}
              </span>
              <span v-if="getInvoiceBreakdown(card.invoices?.[0]?.id).paid > 0.005" class="text-emerald-300">
                Pago: {{ formatCurrency(getInvoiceBreakdown(card.invoices?.[0]?.id).paid) }}
              </span>
            </div>
            <div v-else class="mb-3"></div>

            <div v-if="card.pluggy_account_id" class="flex items-center justify-between mb-3 text-xs">
              <span class="text-white/50">Saldo no Open Finance (acumulado, referência)</span>
              <span class="text-white/70">{{ formatCurrency(card.pluggy_synced_balance ? Math.abs(card.pluggy_synced_balance) : 0) }}</span>
            </div>

            <div class="flex items-center justify-between">
              <button
                @click.stop="openRegisterPayment(card.id)"
                class="flex items-center gap-2 text-blue-300 hover:text-blue-200 text-sm font-medium underline transition-colors"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Registrar pagamento
              </button>
              
              <span 
                :class="[
                  'flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full',
                  getInvoiceStatusClass(card.invoices?.[0]?.status)
                ]"
              >
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path 
                    stroke-linecap="round" 
                    stroke-linejoin="round" 
                    stroke-width="2" 
                    :d="getInvoiceStatusIcon(card.invoices?.[0]?.status)"
                  />
                </svg>
                {{ getInvoiceStatusText(card.invoices?.[0]?.status) }}
              </span>
            </div>
          </div>
          </template>

          <!-- Estado Arquivado -->
          <div v-else class="border-t border-white/20 pt-4 flex items-center justify-between">
            <div class="flex items-center gap-2 text-white/60">
              <ArchiveIcon class="w-4 h-4" />
              <span class="text-sm">Arquivado em {{ formatArchivedDate(card.archived_at) }}</span>
            </div>
            <button
              @click.stop="unarchiveCard(card)"
              class="px-3 py-1.5 text-sm font-medium text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors"
            >
              Desarquivar
            </button>
          </div>
        </div>
      </CardGrid>

      <!-- Empty State -->
      <EmptyState
        v-else
        title="Nenhum cartão encontrado"
        :description="searchQuery ? 'Tente ajustar a busca' : 'Crie seu primeiro cartão'"
      />
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="lg" :title="modal.isEdit ? 'Editar Cartão' : 'Novo Cartão'" @close="closeModal" :footer-close="false">

        <form id="credit-card-form" @submit.prevent="saveCard" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta para Pagamento</label>
            <div class="relative">
              <input
                v-model="accountSearch"
                @focus="showAccountDropdown = true; filterAccounts()"
                @blur="hideAccountDropdown"
                @input="filterAccounts"
                type="text"
                placeholder="Buscar conta..."
                class="h-11 w-full appearance-none rounded-lg border border-gray-300 px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              <span class="absolute left-0 top-1/2 flex h-11 w-[46px] -translate-y-1/2 items-center justify-center border-r border-gray-200 dark:border-gray-800">
                <div v-if="modal.form.default_payment_account_id" class="w-5 h-5 flex items-center justify-center">
                  <img 
                    v-if="getSelectedAccount(modal.form.default_payment_account_id)?.institutions?.logo_base64" 
                    :src="getSelectedAccount(modal.form.default_payment_account_id).institutions.logo_base64" 
                    alt="" 
                    class="w-5 h-5 rounded object-cover" 
                  />
                  <VIcon 
                    v-else 
                    :name="getAccountTypeIcon(getSelectedAccount(modal.form.default_payment_account_id)?.type || 'checking')" 
                    class="w-5 h-5 text-gray-600 dark:text-gray-300" 
                  />
                </div>
                <VIcon v-else name="fa-university" class="w-5 h-5 text-gray-400" />
              </span>
              
              <!-- Dropdown -->
              <div
                v-if="showAccountDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  @mousedown="selectAccount(null)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 mr-3 flex items-center justify-center">
                    <VIcon name="fa-ban" class="w-6 h-6 text-gray-400" />
                  </div>
                  <span class="text-gray-500 dark:text-gray-400">Nenhuma conta</span>
                </div>
                <div
                  v-for="account in filteredAccounts"
                  :key="account.id"
                  @mousedown="selectAccount(account)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 mr-3 flex items-center justify-center">
                    <img 
                      v-if="account.institutions?.logo_base64" 
                      :src="account.institutions.logo_base64" 
                      alt="" 
                      class="w-6 h-6 rounded-lg object-cover" 
                    />
                    <VIcon 
                      v-else 
                      :name="getAccountTypeIcon(account.type)" 
                      class="w-6 h-6 text-gray-600 dark:text-gray-300" 
                    />
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ account.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome do Cartão</label>
            <input
              v-model="modal.form.name"
              type="text"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Bandeira</label>
            <div class="relative">
              <input
                v-model="brandSearch"
                @focus="showBrandDropdown = true"
                @blur="hideBrandDropdown"
                @input="filterBrands"
                type="text"
                placeholder="Buscar bandeira..."
                class="h-11 w-full appearance-none rounded-lg border border-gray-300 px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              <span class="absolute left-0 top-1/2 flex h-11 w-[46px] -translate-y-1/2 items-center justify-center border-r border-gray-200 dark:border-gray-800">
                <VIcon 
                  :name="modal.form.brand ? getBrandIcon(modal.form.brand) : 'fa-credit-card'" 
                  class="w-5 h-5 text-gray-600 dark:text-gray-300" 
                />
              </span>
              
              <!-- Dropdown -->
              <div
                v-if="showBrandDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  v-for="brand in filteredBrands"
                  :key="brand.name"
                  @mousedown="selectBrand(brand)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 mr-3 flex items-center justify-center">
                    <VIcon :name="brand.icon" class="w-6 h-6 text-gray-600 dark:text-gray-300" />
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ brand.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Limite</label>
            <CurrencyInput v-model="modal.form.limit_amount" required />
          </div>

          <div v-if="!modal.isEdit">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Saldo Inicial da Fatura</label>
            <CurrencyInput v-model="modal.form.initial_balance" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="flex items-center gap-2">
              <CheckboxSingle
                v-model="modal.form.adjust_due_date_to_business_day"
                id="adjust_due_date"
                label="Ajustar vencimento para dia útil"
              />
            </div>
            <div class="flex items-center gap-2">
              <CheckboxSingle
                v-model="modal.form.is_closing_date_dynamic"
                id="dynamic_closing"
                label="Fechamento dinâmico"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {{ modal.form.is_closing_date_dynamic ? 'Dias antes do vencimento' : 'Dia Fechamento' }}
              </label>
              <input
                v-if="modal.form.is_closing_date_dynamic"
                v-model.number="modal.form.closing_days_buffer"
                type="number"
                min="1"
                max="30"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
              <input
                v-else
                v-model.number="modal.form.closing_day"
                type="number"
                min="1"
                max="31"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Dia Vencimento</label>
              <input
                v-model.number="modal.form.due_day"
                type="number"
                min="1"
                max="31"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Últimos 4 Dígitos</label>
            <div class="relative">
              <input
                v-model="newDigits"
                @keydown.enter.prevent="addDigitsFromInput"
                type="text"
                maxlength="4"
                pattern="[0-9]{4}"
                placeholder="Digite 4 dígitos e pressione Enter"
                class="h-11 w-full rounded-lg border border-gray-300 py-3 pl-4 pr-[90px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              <button
                @click.prevent="addDigitsFromInput"
                type="button"
                class="absolute right-0 top-1/2 inline-flex -translate-y-1/2 cursor-pointer items-center gap-1 border-l border-gray-200 py-3 pl-3.5 pr-3 text-sm font-medium text-gray-700 dark:border-gray-800 dark:text-gray-400"
              >
                <VIcon name="fa-plus" class="w-4 h-4" />
                <div>Add</div>
              </button>
            </div>
            <div v-if="last4DigitsArray.length > 0" class="mt-3 space-y-2">
              <div v-for="(digits, index) in last4DigitsArray" :key="index" class="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-800 rounded-lg" v-show="digits && digits.trim()">
                <span class="font-mono text-sm text-gray-600 dark:text-gray-300">{{ digits }}</span>
                <button
                  @click.prevent="removeDigits(index)"
                  type="button"
                  class="p-1 text-red-500 hover:text-red-700"
                >
                  <VIcon name="fa-trash" class="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <CheckboxSingle
              v-model="modal.form.is_main"
              id="is_main"
              label="Cartão principal"
            />
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="credit-card-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Detalhes do Cartão -->
    <BaseModal :show="viewModal.show" size="lg" title="Detalhes do Cartão" @close="closeViewModal">
      <div v-if="viewModal.card" class="space-y-4">
        <!-- Header com Icone e Nome -->
        <div class="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
          <div class="w-12 h-12 rounded-lg bg-white dark:bg-gray-700 flex items-center justify-center shadow-sm shrink-0 overflow-hidden">
            <img
              v-if="getSelectedAccount(viewModal.card.default_payment_account_id)?.institutions?.logo_base64"
              :src="getSelectedAccount(viewModal.card.default_payment_account_id).institutions.logo_base64"
              alt=""
              class="w-full h-full object-cover"
            />
            <CardBrandIcon v-else :brand="viewModal.card.brand" class="w-7 h-7 text-gray-400" />
          </div>
          <div class="min-w-0">
            <h2 class="text-lg font-bold text-gray-900 dark:text-white truncate">{{ viewModal.card.name }}</h2>
            <div class="flex items-center gap-2 mt-0.5">
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-brand-100 text-brand-800 dark:bg-brand-900/30 dark:text-brand-300">
                {{ brandLabel(viewModal.card.brand) }}
              </span>
              <span v-if="viewModal.card.is_main" class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
                Principal
              </span>
            </div>
          </div>
        </div>

        <!-- Grid de Informações Financeiras — um card só, com divisores internos -->
        <div class="grid grid-cols-2 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800/30">
          <div class="border-b border-r border-gray-100 dark:border-gray-800 p-3">
            <p class="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Limite</p>
            <p class="text-base font-bold text-gray-900 dark:text-white">
              {{ formatCurrency(viewModal.card.limit_amount || 0) }}
            </p>
          </div>
          <div class="border-b border-gray-100 dark:border-gray-800 p-3">
            <p class="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Fatura Atual</p>
            <div class="flex items-center gap-1.5">
              <p class="text-base font-bold text-orange-500">
                {{ isBalanceRevealed(viewModal.card.id) ? formatCurrency(viewModal.card.invoices?.[0]?.total_amount || 0) : '••••••' }}
              </p>
              <button
                v-if="!showBalances"
                @click.stop="toggleBalanceReveal(viewModal.card.id)"
                class="p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded transition-colors"
                :title="isBalanceRevealed(viewModal.card.id) ? 'Ocultar saldo' : 'Exibir saldo'"
              >
                <VIcon :name="isBalanceRevealed(viewModal.card.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-3" />
              </button>
            </div>
          </div>
          <div class="border-r border-gray-100 dark:border-gray-800 p-3">
            <p class="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Disponível</p>
            <p class="text-sm font-semibold text-green-500">
              {{ formatCurrency((viewModal.card.limit_amount || 0) - (viewModal.card.invoices?.[0]?.total_amount || 0)) }}
            </p>
          </div>
          <div class="p-3">
            <p class="text-xs text-gray-500 dark:text-gray-400 mb-0.5">Uso do Limite</p>
            <p class="text-sm font-semibold text-gray-900 dark:text-white">{{ getLimitUsagePercentage(viewModal.card) }}%</p>
          </div>
        </div>

        <!-- Detalhes Adicionais -->
        <div class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
          <div class="flex justify-between items-center px-3 py-2.5">
            <span class="text-sm text-gray-500 dark:text-gray-400">Conta de Pagamento</span>
            <button
              v-if="getAccountName(viewModal.card.default_payment_account_id)"
              @click="closeViewModal(); goToAccount(viewModal.card.default_payment_account_id)"
              class="text-sm font-medium text-brand-600 dark:text-brand-400 hover:underline"
            >
              {{ getAccountName(viewModal.card.default_payment_account_id) }}
            </button>
            <span v-else class="text-sm font-medium text-gray-900 dark:text-white">A definir</span>
          </div>
          <div class="flex justify-between items-center px-3 py-2.5">
            <span class="text-sm text-gray-500 dark:text-gray-400">Fechamento</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white">
              {{ viewModal.card.is_closing_date_dynamic
                ? `${viewModal.card.closing_days_buffer}d antes do vencimento`
                : `Dia ${String(viewModal.card.closing_day).padStart(2, '0')}` }}
            </span>
          </div>
          <div class="flex justify-between items-center px-3 py-2.5">
            <span class="text-sm text-gray-500 dark:text-gray-400">Vencimento</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white">Dia {{ String(viewModal.card.due_day).padStart(2, '0') }}</span>
          </div>
          <div v-if="viewModal.card.last_4_digits" class="flex justify-between items-center px-3 py-2.5">
            <span class="text-sm text-gray-500 dark:text-gray-400">Últimos Dígitos</span>
            <span class="text-sm font-medium text-gray-900 dark:text-white font-mono">
              •••• {{ Array.isArray(viewModal.card.last_4_digits) ? viewModal.card.last_4_digits.join(', ') : viewModal.card.last_4_digits }}
            </span>
          </div>
          <div v-if="viewModal.card.invoices?.[0]" class="flex justify-between items-center px-3 py-2.5">
            <span class="text-sm text-gray-500 dark:text-gray-400">Situação da Fatura</span>
            <span
              :class="['flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full', getInvoiceStatusClass(viewModal.card.invoices?.[0]?.status)]"
            >
              <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="getInvoiceStatusIcon(viewModal.card.invoices?.[0]?.status)" />
              </svg>
              {{ viewModal.card.invoices[0].status }}
            </span>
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
            <Button variant="outline" size="sm" icon="view" :on-click="() => { closeViewModal(); goToStatement(viewModal.card); }">Ver Extrato</Button>
            <Button variant="primary" size="sm" icon="edit" :on-click="editFromViewModal">Editar Cartão</Button>
          </div>
        </div>
      </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Cartão"
      :message="`Tem certeza que deseja excluir o cartão: &quot;${deleteModal.card?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteCard"
    >
      <template #extra>
        <p class="text-sm text-red-600 dark:text-red-400 mt-2">
          <strong>Atenção:</strong> Isso apagará o cartão e TODAS as faturas e transações dele.
        </p>
      </template>
    </ConfirmModal>

    <!-- Modal de Confirmação de Arquivamento -->
    <ConfirmModal
      :show="archiveModal.show"
      title="Arquivar Cartão"
      variant="default"
      :message="`Tem certeza que deseja arquivar o cartão: &quot;${archiveModal.card?.name}&quot;`"
      confirm-label="Arquivar"
      confirming-label="Arquivando..."
      :loading="archiveModal.loading"
      @cancel="closeArchiveModal"
      @confirm="archiveCard"
    >
      <template #extra>
        <p class="text-sm text-gray-500 dark:text-gray-400 mt-2">Ele some da lista principal e das opções de nova despesa, mas faturas e transações já lançadas continuam intactas. Você pode desarquivar quando quiser.</p>
      </template>
    </ConfirmModal>
  </AdminLayout>

  <!-- Floating Action Menu -->
  <div class="fixed bottom-6 right-6 flex flex-col items-end space-y-4 z-[99999]" v-click-outside="() => showFabMenu = false">
    <Transition
      enter-active-class="transition-all duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-4 scale-95"
      enter-to-class="opacity-100 translate-y-0 scale-100"
      leave-active-class="transition-all duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0 scale-100"
      leave-to-class="opacity-0 translate-y-4 scale-95"
    >
      <div v-if="showFabMenu" class="flex flex-col items-end space-y-3 mb-2 relative z-50">
        <!-- Novo Cartão -->
        <button @click="openCreateModal" class="flex items-center gap-3 group mr-2">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Novo Cartão</span>
          <div class="w-10 h-10 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
          </div>
        </button>

        <!-- Despesa de Cartão -->
        <button @click="openNewCardTransaction('expense')" class="flex items-center gap-3 group mr-2">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Despesa de Cartão</span>
          <div class="w-10 h-10 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" /></svg>
          </div>
        </button>

        <!-- Estorno de Cartão -->
        <button @click="openNewCardTransaction('income')" class="flex items-center gap-3 group mr-2">
          <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Estorno de Cartão</span>
          <div class="w-10 h-10 bg-green-500 hover:bg-green-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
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

  <!-- Modal de Despesa/Estorno de Cartão -->
  <Teleport to="body">
    <CardTransactionModal
      :is-open="showCardTransactionModal"
      :initial-type="cardTransactionType"
      :preset-credit-card-id="cardTransactionPresetId"
      :initial-amount="cardTransactionPrefilledAmount"
      :initial-description="cardTransactionPrefilledDescription"
      @close="closeCardTransactionModal"
      @save="handleCardTransactionSaved"
    />
  </Teleport>

  <!-- Reajustar Fatura -->
  <BalanceAdjustmentModal
    :show="adjustInvoiceModal.show"
    title="Reajustar Fatura"
    :entity-name="adjustInvoiceModal.card?.name || ''"
    entity-subtitle="Fatura do mês selecionado"
    :current-balance="adjustInvoiceCurrent"
    :loading="adjustInvoiceLoading"
    balance-label="Total da fatura atual"
    :show-transfer-option="false"
    :show-initial-option="false"
    @close="closeAdjustInvoiceModal"
    @save="handleAdjustInvoiceSave"
  />

  <!-- Registrar Pagamento -->
  <RegisterInvoicePaymentModal
    :show="registerPaymentModal.show"
    :card="registerPaymentModal.card"
    :invoice="registerPaymentModal.invoice"
    @close="closeRegisterPaymentModal"
    @save="handleRegisterPaymentSaved"
    @parcelar="handleGoToParcelarFromPayment"
  />

  <!-- Parcelar Fatura -->
  <ParcelarFaturaModal
    :show="parcelarFaturaModal.show"
    :card="parcelarFaturaModal.card"
    :invoice="parcelarFaturaModal.invoice"
    @close="closeParcelarFaturaModal"
    @save="handleParcelarFaturaSaved"
  />
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue';
import PageCard from '@/components/ui/PageCard.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ProgressBar from '@/components/ui/ProgressBar.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';
import CardBrandIcon from '@/components/financial/CardBrandIcon.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { storeToRefs } from 'pinia';
import vClickOutside from '@/components/common/v-click-outside.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import { ArchiveIcon } from '@/icons';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import BalanceAdjustmentModal, { type BalanceAdjustmentPayload } from '@/components/financial/BalanceAdjustmentModal.vue';
import RegisterInvoicePaymentModal from '@/components/financial/RegisterInvoicePaymentModal.vue';
import ParcelarFaturaModal from '@/components/financial/ParcelarFaturaModal.vue';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';

const route = useRoute();
const router = useRouter();
const currentPageTitle = ref('Cartões de Crédito');
const workspaceStore = useWorkspaceStore();
// const { user } = useAuth(); // Unused
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success: toastSuccess, error: toastError } = useToast();
const { showBalances } = useBalanceVisibility();

// Revelação individual quando a preferência global está oculta — não
// persiste, só enquanto a tela estiver aberta (mesmo padrão de Accounts.vue).
const revealedBalances = ref<Record<string, boolean>>({});
const isBalanceRevealed = (id: string) => showBalances.value || !!revealedBalances.value[id];
const toggleBalanceReveal = (id: string) => {
  revealedBalances.value[id] = !revealedBalances.value[id];
};

const loading = ref(false);
const cards = ref<any[]>([]);
const invoiceBreakdown = ref<Record<string, { paid: number; refunded: number }>>({});
const institutions = ref<any[]>([]);
const accounts = ref<any[]>([]);
const searchQuery = ref('');
const statusFilter = ref<'active' | 'archived'>('active');
const activeAddDropdown = ref<string | null>(null);
const activeActionsDropdown = ref<string | null>(null);
const showFabMenu = ref(false);
const showCardTransactionModal = ref(false);
const cardTransactionType = ref<'expense' | 'income'>('expense');
const cardTransactionPresetId = ref<string | undefined>(undefined);
const cardTransactionPrefilledAmount = ref<number | undefined>(undefined);
const cardTransactionPrefilledDescription = ref<string | undefined>(undefined);

// Reajustar Fatura (BalanceAdjustmentModal — mesmo componente do "Reajustar
// Saldo" de Accounts.vue, sem a opção de transferência, que não existe pra
// cartão).
const adjustInvoiceModal = ref<{ show: boolean; card: any }>({ show: false, card: null });
const adjustInvoiceLoading = ref(false);
const adjustInvoiceCurrent = computed(() => adjustInvoiceModal.value.card?.invoices?.[0]?.total_amount || 0);

// Registrar Pagamento / Parcelar Fatura
const registerPaymentModal = ref<{ show: boolean; card: any; invoice: any }>({ show: false, card: null, invoice: null });
const parcelarFaturaModal = ref<{ show: boolean; card: any; invoice: any }>({ show: false, card: null, invoice: null });

const closeAddDropdown = () => {
  activeAddDropdown.value = null;
};

const closeActionsDropdown = () => {
  activeActionsDropdown.value = null;
};

const deleteModal = ref({
  show: false,
  loading: false,
  card: null as any
});

const archiveModal = ref<{ show: boolean; loading: boolean; card: any }>({
  show: false,
  loading: false,
  card: null
});

const viewModal = ref<{ show: boolean; card: any }>({
  show: false,
  card: null
});

const openViewModal = (card: any) => {
  viewModal.value = { show: true, card };
  activeActionsDropdown.value = null;
};

const closeViewModal = () => {
  viewModal.value.show = false;
  viewModal.value.card = null;
};

const editFromViewModal = () => {
  const card = viewModal.value.card;
  closeViewModal();
  if (card) openEditModal(card);
};

const deleteFromViewModal = () => {
  const card = viewModal.value.card;
  closeViewModal();
  if (card) confirmDelete(card);
};

const selectedMonth = ref(new Date());


// Estados para modal
interface CreditCardForm {
  name: string;
  institution_id: string | null;
  limit_amount: number;
  closing_day: number;
  due_day: number;
  last_4_digits: string | string[];
  brand?: string;
  is_main: boolean;
  default_payment_account_id?: string | null;
  color?: string;
  adjust_due_date_to_business_day: boolean;
  is_closing_date_dynamic: boolean;
  closing_days_buffer: number | null;
  initial_balance: number;
}

const modal = ref<{
  show: boolean;
  loading: boolean;
  isEdit: boolean;
  cardId: string | null;
  form: CreditCardForm;
}>({
  show: false,
  loading: false,
  isEdit: false,
  cardId: null,
  form: {
    name: '',
    institution_id: null,
    limit_amount: 0,
    closing_day: 1,
    due_day: 1,
    last_4_digits: [''],
    brand: '',
    is_main: false,
    default_payment_account_id: null,
    color: '#000000',
    adjust_due_date_to_business_day: true,
    is_closing_date_dynamic: false,
    closing_days_buffer: null,
    initial_balance: 0
  }
});

// Estados para dropdown customizado de instituições
const showInstitutionDropdown = ref(false);
const institutionSearch = ref('');
const filteredInstitutions = ref<any[]>([]);

// Estados para dropdown customizado de bandeiras
const showBrandDropdown = ref(false);
const brandSearch = ref('');
const filteredBrands = ref<any[]>([]);

// Estados para dropdown customizado de contas
const showAccountDropdown = ref(false);
const accountSearch = ref('');
const filteredAccounts = ref<any[]>([]);

// Estado para input de novos dígitos
const newDigits = ref('');

const brands = [
  { name: 'Visa', icon: 'fa-cc-visa' },
  { name: 'Mastercard', icon: 'fa-cc-mastercard' },
  { name: 'Elo', icon: 'fa-credit-card' },
  { name: 'American Express', icon: 'fa-cc-amex' },
  { name: 'Hipercard', icon: 'fa-credit-card' }
];

// card.brand vem sem padronização de caixa (ex: 'mastercard') — exibe sempre
// em title case na listagem, independente de como foi salvo.
const brandLabel = (brand: string | null | undefined) => {
  if (!brand) return 'Cartão';
  return brand.trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
};

const filteredCards = computed(() => {
  let result = cards.value;

  // Filtro por busca
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase();
    result = result.filter(card => card.name.toLowerCase().includes(query));
  }

  // Ordenar: cartão principal primeiro
  result = result.sort((a, b) => {
    if (a.is_main && !b.is_main) return -1;
    if (!a.is_main && b.is_main) return 1;
    return 0;
  });

  return result;
});

const last4DigitsArray = computed({
  get: () => {
    const digits = modal.value.form.last_4_digits;
    
    // Se for string que parece JSON, fazer parse
    if (typeof digits === 'string' && digits.startsWith('[')) {
      try {
        return JSON.parse(digits);
      } catch {
        return [digits];
      }
    }
    
    // Se for array, retornar diretamente
    if (Array.isArray(digits)) {
      return digits;
    }
    
    // Se for string simples ou vazio
    return [digits || ''];
  },
  set: (value) => {
    modal.value.form.last_4_digits = value;
  }
});

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
};

const fetchCards = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    // Fatura do mês selecionado no carousel — não necessariamente a "open"
    // (mês passado pode estar 'closed'/'paid', mês futuro pode nem ter
    // invoice criada ainda). Sem "!inner" o join é left: o cartão aparece
    // mesmo sem invoice pro mês (invoices vem vazio), em vez de sumir da
    // lista.
    const month = selectedMonth.value.getMonth() + 1;
    const year = selectedMonth.value.getFullYear();

    const { data, error } = await supabase
      .from('credit_cards')
      .select(`
        *,
        institutions (
          name,
          slug,
          logo_base64
        ),
        invoices (
          id,
          total_amount,
          status,
          month,
          year,
          due_date
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('archived', statusFilter.value === 'archived')
      .eq('invoices.month', month)
      .eq('invoices.year', year)
      .order('is_main', { ascending: false })
      .order('name', { ascending: true });

    if (error) throw error;
    cards.value = data || [];
    await fetchInvoiceBreakdowns(cards.value.map((c: any) => c.invoices?.[0]?.id).filter(Boolean));
  } catch (err) {
    console.error('Erro ao buscar cartões:', err);
  } finally {
    loading.value = false;
  }
};

// Estorno e pagamento são a mesma "forma" no banco (type='income',
// credit_card_id+invoice_id) — o que diferencia é o pagamento estar linkado
// em "transfers" (perna de uma conta pagando a fatura). Sem esse link, é
// estorno de compra (CardTransactionModal.vue).
const fetchInvoiceBreakdowns = async (invoiceIds: string[]) => {
  invoiceBreakdown.value = {};
  if (!invoiceIds.length) return;

  const { data: credits, error: creditsErr } = await supabase
    .from('transactions')
    .select('id, invoice_id, amount')
    .eq('type', 'income')
    .in('invoice_id', invoiceIds);
  if (creditsErr || !credits?.length) return;

  const creditIds = credits.map((c: any) => c.id);
  const { data: transfers } = await supabase
    .from('transfers')
    .select('destination_transaction_id')
    .in('destination_transaction_id', creditIds);
  const paidTxIds = new Set((transfers || []).map((t: any) => t.destination_transaction_id));

  const breakdown: Record<string, { paid: number; refunded: number }> = {};
  for (const c of credits) {
    if (!breakdown[c.invoice_id]) breakdown[c.invoice_id] = { paid: 0, refunded: 0 };
    if (paidTxIds.has(c.id)) {
      breakdown[c.invoice_id].paid += Number(c.amount);
    } else {
      breakdown[c.invoice_id].refunded += Number(c.amount);
    }
  }
  invoiceBreakdown.value = breakdown;
};

const getInvoiceBreakdown = (invoiceId: string | undefined) =>
  (invoiceId && invoiceBreakdown.value[invoiceId]) || { paid: 0, refunded: 0 };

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

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('accounts')
      .select(`
        id,
        name,
        type,
        archived,
        is_default,
        institutions (
          name,
          logo_base64
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('is_default', { ascending: false })
      .order('name', { ascending: true });

    if (error) throw error;
    accounts.value = data || [];
    filterAccounts();
  } catch (err) {
    console.error('Erro ao buscar contas:', err);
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
  modal.value.form.institution_id = institution.id;
  institutionSearch.value = institution.name;
  
  // Se o nome estiver vazio, definir como "Cartão [Nome da Instituição]"
  if (!modal.value.form.name.trim()) {
    modal.value.form.name = `Cartão ${institution.name}`;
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

const filterBrands = () => {
  const search = brandSearch.value.toLowerCase();
  filteredBrands.value = brands.filter(brand => 
    brand.name.toLowerCase().includes(search)
  );
};

const selectBrand = (brand: any) => {
  modal.value.form.brand = brand.name;
  brandSearch.value = brand.name;
  showBrandDropdown.value = false;
};

const hideBrandDropdown = () => {
  setTimeout(() => {
    showBrandDropdown.value = false;
  }, 200);
};

const getBrandIcon = (brandName: string) => {
  const brand = brands.find(b => b.name === brandName);
  return brand?.icon || 'fa-credit-card';
};

const filterAccounts = () => {
  const search = accountSearch.value.toLowerCase();
  // Esconde contas arquivadas, exceto a já selecionada como conta padrão (edição).
  const visible = accounts.value.filter(account => !account.archived || account.id === modal.value.form.default_payment_account_id);
  filteredAccounts.value = visible.filter(account =>
    account.name.toLowerCase().includes(search)
  );
};

const selectAccount = (account: any) => {
  if (account) {
    modal.value.form.default_payment_account_id = account.id;
    accountSearch.value = account.name;
    
    // Se o nome estiver vazio, definir como "Cartão [Nome da Instituição]"
    if (!modal.value.form.name.trim() && account.institutions?.name) {
      modal.value.form.name = `Cartão ${account.institutions.name}`;
    }
  } else {
    modal.value.form.default_payment_account_id = null;
    accountSearch.value = '';
  }
  showAccountDropdown.value = false;
};

const hideAccountDropdown = () => {
  setTimeout(() => {
    showAccountDropdown.value = false;
  }, 200);
};

const getAccountName = (accountId: string | null) => {
  if (!accountId) return null;
  const account = accounts.value.find(a => a.id === accountId);
  return account?.name || null;
};

const getMonthName = (monthNumber: number) => {
  const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  return months[monthNumber - 1] || 'JAN';
};

// Mês selecionado sem invoice real (join left não achou linha): mês
// passado sintetiza como "Fechada" (ciclo já passou sem gasto, mesmo
// critério do card de faturas em Invoices.vue), mês atual/futuro como
// "Aberta" (é o que vai acontecer quando a invoice de verdade existir).
const fallbackInvoiceStatus = () => {
  const now = new Date();
  const selectedKey = selectedMonth.value.getFullYear() * 12 + selectedMonth.value.getMonth();
  const currentKey = now.getFullYear() * 12 + now.getMonth();
  return selectedKey < currentKey ? 'closed' : 'open';
};

const getInvoiceStatusText = (status: string) => {
  const statusMap: Record<string, string> = {
    'open': 'Aberta',
    'closed': 'Fechada',
    'paid': 'Paga'
  };
  return statusMap[status] || statusMap[fallbackInvoiceStatus()];
};

const getInvoiceStatusClass = (status: string) => {
  const classMap: Record<string, string> = {
    'open': 'bg-blue-500/20 text-blue-300',
    'closed': 'bg-red-500/20 text-red-300',
    'paid': 'bg-green-500/20 text-green-300'
  };
  return classMap[status] || classMap[fallbackInvoiceStatus()];
};

const getInvoiceStatusIcon = (status: string) => {
  const iconMap: Record<string, string> = {
    'open': 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z', // Relógio
    'closed': 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z', // Aviso
    'paid': 'M5 13l4 4L19 7' // Check
  };
  return iconMap[status] || iconMap[fallbackInvoiceStatus()];
};

const getLimitUsagePercentage = (card: any) => {
  const limit = card.limit_amount || 0;
  const used = card.invoices?.[0]?.total_amount || 0;
  if (limit === 0) return 0;
  return Math.round((used / limit) * 100);
};

const getLimitUsageColor = (card: any) => {
  const percentage = getLimitUsagePercentage(card);
  if (percentage >= 90) return 'bg-red-500';
  if (percentage >= 70) return 'bg-yellow-500';
  return 'bg-blue-500';
};

const getSelectedAccount = (accountId: string | null) => {
  if (!accountId) return null;
  return accounts.value.find(a => a.id === accountId);
};

const getAccountTypeIcon = (type: string) => {
  switch (type) {
    case 'checking': return 'fa-university';
    case 'investment': return 'fa-chart-line';
    case 'cash': return 'fa-money-bill';
    default: return 'fa-university';
  }
};

const addDigits = () => {
  const currentArray = Array.isArray(modal.value.form.last_4_digits) 
    ? modal.value.form.last_4_digits 
    : [modal.value.form.last_4_digits || ''];
  
  modal.value.form.last_4_digits = [...currentArray, ''];
};

const addDigitsFromInput = () => {
  if (newDigits.value && newDigits.value.length === 4 && /^\d{4}$/.test(newDigits.value)) {
    // Garantir que last_4_digits é sempre um array
    if (!Array.isArray(modal.value.form.last_4_digits)) {
      modal.value.form.last_4_digits = [];
    }
    
    // Verificar se já existe
    if (!modal.value.form.last_4_digits.includes(newDigits.value)) {
      modal.value.form.last_4_digits.push(newDigits.value);
      newDigits.value = '';
    }
  }
};

const removeDigits = (index: number) => {
  if (Array.isArray(modal.value.form.last_4_digits)) {
    modal.value.form.last_4_digits.splice(index, 1);
  }
};

const closeModal = () => {
  modal.value.show = false;
  router.push('/credit-cards');
};

// credit_cards.last_4_digits é `text` (um valor só) — mas o form/modal
// deixa adicionar "mais um dígito" e vira array por baixo (last4DigitsArray).
// Mandar esse array direto pro Supabase (RPC ou update) faz o JS
// stringificar em JSON ('["5782"]') e gravar isso como texto literal na
// coluna, em vez de "5782" — bug real que afetou cartão em produção. Sempre
// coage pro primeiro valor preenchido antes de persistir.
const normalizeLast4Digits = (value: string | string[] | null | undefined): string | null => {
  const arr = Array.isArray(value) ? value : [value];
  const first = arr.find((d) => d && String(d).trim());
  return first ? String(first).trim() : null;
};

const saveCard = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;

  try {
    const formData = modal.value.form;
    const selectedAccount = getSelectedAccount(formData.default_payment_account_id ?? null);
    const derivedInstitutionId = selectedAccount?.institution_id || null;

    // Objeto comum com os novos campos (para evitar repetição)
    const commonFields = {
      name: formData.name,
      limit_amount: formData.limit_amount,
      closing_day: formData.closing_day,
      due_day: formData.due_day,
      default_payment_account_id: formData.default_payment_account_id,
      institution_id: derivedInstitutionId,
      color: formData.color,
      brand: formData.brand,
      is_main: formData.is_main,
      last_4_digits: normalizeLast4Digits(formData.last_4_digits),
      // NOVOS CAMPOS >>>
      adjust_due_date_to_business_day: formData.adjust_due_date_to_business_day,
      is_closing_date_dynamic: formData.is_closing_date_dynamic,
      closing_days_buffer: formData.closing_days_buffer
    };

    if (modal.value.isEdit) {
      // ===========================================
      // EDIÇÃO: Update direto
      // ===========================================
      const { error } = await supabase
        .from('credit_cards')
        .update(commonFields) // Usa o objeto criado acima
        .eq('id', modal.value.cardId);

      if (error) throw error;

    } else {
      // ===========================================
      // CRIAÇÃO: Via RPC Atualizada
      // ===========================================
      const { error } = await supabase.rpc('create_credit_card_complete', {
        p_name: commonFields.name,
        p_workspace_id: currentWorkspace.value.id,
        p_institution_id: commonFields.institution_id,
        p_limit_amount: commonFields.limit_amount,
        p_closing_day: commonFields.closing_day,
        p_due_day: commonFields.due_day,
        p_default_payment_account_id: commonFields.default_payment_account_id,
        p_color: commonFields.color || '#000000',
        p_brand: commonFields.brand || 'outros',
        p_is_main: commonFields.is_main || false,
        p_last_4_digits: commonFields.last_4_digits,
        p_initial_balance: formData.initial_balance || 0,
        
        // NOVOS PARÂMETROS ENVIADOS AQUI >>>
        p_adjust_due_date_to_business_day: commonFields.adjust_due_date_to_business_day || false,
        p_is_closing_date_dynamic: commonFields.is_closing_date_dynamic || false,
        p_closing_days_buffer: commonFields.closing_days_buffer || null
      });

      if (error) throw error;
    }

    await fetchCards();
    closeModal();

  } catch (err: any) {
    console.error('Erro ao salvar cartão:', err);
    toastError('Erro ao salvar cartão: ' + (err.message || 'Erro desconhecido'));
  } finally {
    modal.value.loading = false;
  }
};

const openCreateModal = () => {
  router.push('/credit-cards/new');
};

const openEditModal = (card: any) => {
  router.push(`/credit-cards/edit/${card.id}`);
};

const goToInvoices = (cardId: string) => {
  router.push(`/credit-cards/${cardId}/invoices`);
};

const goToStatement = (card: any) => {
  const invoiceId = card?.invoices?.[0]?.id;
  if (invoiceId) {
    router.push(`/credit-cards/${card.id}/statement?invoice=${invoiceId}`);
    return;
  }
  // Sem fatura no mês do carousel — ainda assim abre o extrato no contexto
  // daquele mês/ano pra tela mostrar empty state coerente.
  const month = selectedMonth.value.getMonth() + 1;
  const year = selectedMonth.value.getFullYear();
  router.push(`/credit-cards/${card.id}/statement?month=${month}&year=${year}`);
};

const goToAccount = (accountId: string) => {
  const account = accounts.value.find(a => a.id === accountId);
  if (account) {
    router.push(`/accounts?search=${encodeURIComponent(account.name)}`);
  }
};

const toggleAddDropdown = (cardId: string) => {
  activeAddDropdown.value = activeAddDropdown.value === cardId ? null : cardId;
  activeActionsDropdown.value = null; // Fechar outro dropdown
};

const toggleActionsDropdown = (cardId: string) => {
  activeActionsDropdown.value = activeActionsDropdown.value === cardId ? null : cardId;
  activeAddDropdown.value = null; // Fechar outro dropdown
};

const addExpense = (cardId: string) => {
  activeAddDropdown.value = null;
  openCardTransactionModal('expense', cardId);
};

const addRefund = (cardId: string) => {
  activeAddDropdown.value = null;
  openCardTransactionModal('income', cardId);
};

const toggleFabMenu = () => {
  showFabMenu.value = !showFabMenu.value;
};

const openCardTransactionModal = (type: 'expense' | 'income', presetCardId?: string) => {
  showFabMenu.value = false;
  cardTransactionType.value = type;
  cardTransactionPresetId.value = presetCardId;
  showCardTransactionModal.value = true;
};

const openNewCardTransaction = (type: 'expense' | 'income') => {
  openCardTransactionModal(type);
};

const closeCardTransactionModal = () => {
  showCardTransactionModal.value = false;
  cardTransactionPresetId.value = undefined;
  cardTransactionPrefilledAmount.value = undefined;
  cardTransactionPrefilledDescription.value = undefined;
};

const handleCardTransactionSaved = () => {
  showCardTransactionModal.value = false;
  cardTransactionPresetId.value = undefined;
  cardTransactionPrefilledAmount.value = undefined;
  cardTransactionPrefilledDescription.value = undefined;
  fetchCards();
};

const adjustInvoice = (cardId: string) => {
  activeActionsDropdown.value = null;
  const card = cards.value.find((c: any) => c.id === cardId);
  if (!card) return;
  adjustInvoiceModal.value = { show: true, card };
};

const closeAdjustInvoiceModal = () => {
  adjustInvoiceModal.value = { show: false, card: null };
};

const handleAdjustInvoiceSave = async ({ option, newBalance, diff }: BalanceAdjustmentPayload) => {
  const card = adjustInvoiceModal.value.card;
  const invoice = card?.invoices?.[0];
  if (!card || !invoice) {
    toastError('Não há fatura pro mês selecionado nesta tela — mude o mês no carrossel antes de reajustar.');
    closeAdjustInvoiceModal();
    return;
  }

  // "Eu mesmo quero criar" — devolve o controle pro usuário no
  // CardTransactionModal, já com o cartão e o valor/descrição preenchidos.
  if (option === 'manual') {
    cardTransactionPresetId.value = card.id;
    cardTransactionPrefilledAmount.value = Math.abs(diff);
    cardTransactionPrefilledDescription.value = 'Ajuste de Fatura';
    cardTransactionType.value = diff >= 0 ? 'expense' : 'income';
    showCardTransactionModal.value = true;
    closeAdjustInvoiceModal();
    return;
  }

  if (Math.abs(diff) < 0.005) {
    closeAdjustInvoiceModal();
    return;
  }

  adjustInvoiceLoading.value = true;
  try {
    if (option === 'auto') {
      // Fatura devendo mais (diff >= 0) = despesa que faltou lançar;
      // devendo menos (diff < 0) = estorno que faltou lançar.
      const adjustType = diff >= 0 ? 'expense' : 'income';
      const { data: adjustCategory } = await supabase
        .from('categories')
        .select('id')
        .is('workspace_id', null)
        .eq('type', adjustType)
        .eq('name', 'Ajuste de Saldo')
        .maybeSingle();
      const { error } = await supabase.from('transactions').insert({
        workspace_id: currentWorkspace.value.id,
        credit_card_id: card.id,
        invoice_id: invoice.id,
        amount: Math.abs(diff),
        type: adjustType,
        category_id: adjustCategory?.id || null,
        merchant_name: 'Ajuste de Fatura',
        date: new Date().toISOString(),
        done: true,
      });
      if (error) throw error;
      const { error: updErr } = await supabase
        .from('invoices')
        .update({ total_amount: newBalance })
        .eq('id', invoice.id);
      if (updErr) throw updErr;
    }
    toastSuccess('Fatura reajustada com sucesso!');
    closeAdjustInvoiceModal();
    fetchCards();
  } catch (err: any) {
    toastError(err?.message || 'Erro ao reajustar fatura.');
  } finally {
    adjustInvoiceLoading.value = false;
  }
};

const openRegisterPayment = (cardId: string) => {
  activeActionsDropdown.value = null;
  const card = cards.value.find((c: any) => c.id === cardId);
  const invoice = card?.invoices?.[0];
  if (!card || !invoice) {
    toastError('Não há fatura pro mês selecionado nesta tela — mude o mês no carrossel antes de registrar pagamento.');
    return;
  }
  registerPaymentModal.value = { show: true, card, invoice };
};

const closeRegisterPaymentModal = () => {
  registerPaymentModal.value = { show: false, card: null, invoice: null };
};

const handleGoToParcelarFromPayment = () => {
  const { card, invoice } = registerPaymentModal.value;
  closeRegisterPaymentModal();
  openParcelarFatura(card, invoice);
};

const handleRegisterPaymentSaved = () => {
  closeRegisterPaymentModal();
  fetchCards();
};

const openParcelarFatura = (card: any, invoice: any) => {
  parcelarFaturaModal.value = { show: true, card, invoice };
};

const closeParcelarFaturaModal = () => {
  parcelarFaturaModal.value = { show: false, card: null, invoice: null };
};

const handleParcelarFaturaSaved = () => {
  closeParcelarFaturaModal();
  fetchCards();
};

const installInvoice = (cardId: string) => {
  activeActionsDropdown.value = null;
  const card = cards.value.find((c: any) => c.id === cardId);
  const invoice = card?.invoices?.[0];
  if (!card || !invoice) {
    toastError('Não há fatura pro mês selecionado nesta tela — mude o mês no carrossel antes de parcelar.');
    return;
  }
  openParcelarFatura(card, invoice);
};

const invoiceHistory = (cardId: string) => {
  activeActionsDropdown.value = null;
  goToInvoices(cardId);
};

// Gráficos: ainda não implementado, botão escondido por enquanto (ver template).
// const showCharts = (cardId: string) => {
//   console.log('Gráficos para cartão:', cardId);
//   activeActionsDropdown.value = null;
// };

const confirmDelete = (card: any) => {
  deleteModal.value = {
    show: true,
    loading: false,
    card
  };
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.card = null;
};

const deleteCard = async () => {
  if (!deleteModal.value.card) return;

  deleteModal.value.loading = true;
  
  try {
    // Basta deletar o cartão. O SQL cuidará do resto (faturas e transações).
    const { error } = await supabase
      .from('credit_cards')
      .delete()
      .eq('id', deleteModal.value.card.id);

    if (error) throw error;

    toastSuccess('Cartão removido com sucesso');
    closeDeleteModal();
    await fetchCards();
  } catch (error: any) {
    console.error('Erro ao excluir cartão:', error);
    toastError('Erro ao excluir cartão: ' + (error.message || 'Erro desconhecido'));
  } finally {
    deleteModal.value.loading = false;
  }
};

const confirmArchive = (card: any) => {
  archiveModal.value = {
    show: true,
    loading: false,
    card
  };
  activeActionsDropdown.value = null;
};

const closeArchiveModal = () => {
  archiveModal.value.show = false;
  archiveModal.value.card = null;
};

const archiveCard = async () => {
  if (!archiveModal.value.card) return;

  archiveModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('credit_cards')
      .update({ archived: true, archived_at: new Date().toISOString() })
      .eq('id', archiveModal.value.card.id);

    if (error) throw error;

    toastSuccess('Cartão arquivado com sucesso');
    closeArchiveModal();
    await fetchCards();
  } catch (error: any) {
    console.error('Erro ao arquivar cartão:', error);
    toastError('Erro ao arquivar cartão: ' + (error.message || 'Erro desconhecido'));
  } finally {
    archiveModal.value.loading = false;
  }
};

const unarchiveCard = async (card: any) => {
  activeActionsDropdown.value = null;
  try {
    const { error } = await supabase
      .from('credit_cards')
      .update({ archived: false, archived_at: null })
      .eq('id', card.id);

    if (error) throw error;

    toastSuccess('Cartão desarquivado com sucesso');
    await fetchCards();
  } catch (error: any) {
    console.error('Erro ao desarquivar cartão:', error);
    toastError('Erro ao desarquivar cartão: ' + (error.message || 'Erro desconhecido'));
  }
};

const formatArchivedDate = (isoDate: string | null) => {
  if (!isoDate) return '';
  return new Date(isoDate).toLocaleDateString('pt-BR');
};

onMounted(() => {
  if (currentWorkspace.value) {
    fetchCards();
    fetchInstitutions();
    fetchAccounts();
  }
  
  // Inicializar lista de bandeiras
  filteredBrands.value = brands;
  filteredAccounts.value = accounts.value;
  
  // Verificar rota inicial para abrir modal se necessário
  if (route.path === '/credit-cards/new') {
    institutionSearch.value = '';
    brandSearch.value = '';
    accountSearch.value = '';
    newDigits.value = '';
    modal.value = {
      show: true,
      loading: false,
      isEdit: false,
      cardId: null,
      form: {
        name: '',
        limit_amount: 0,
        closing_day: 1,
        due_day: 1,
        last_4_digits: '',
        brand: '',
        is_main: false,
        institution_id: null,
        default_payment_account_id: null,
        adjust_due_date_to_business_day: true,
        is_closing_date_dynamic: false,
        closing_days_buffer: null,
        initial_balance: 0
      }
    };
  } else if (route.path.startsWith('/credit-cards/edit/')) {
    const cardId = route.path.split('/').pop();
    if (cardId) {
      // Aguardar cartões serem carregados para processar edição
      setTimeout(() => {
        const card = cards.value.find(c => c.id === cardId);
        if (card) {
          const institution = institutions.value.find(i => i.id === card.institution_id);
          const account = accounts.value.find(a => a.id === card.default_payment_account_id);
          institutionSearch.value = institution?.name || '';
          brandSearch.value = card.brand || '';
          accountSearch.value = account?.name || '';
          modal.value = {
            show: true,
            loading: false,
            isEdit: true,
            cardId: card.id,
            form: {
              name: card.name,
              limit_amount: card.limit_amount,
              closing_day: card.closing_day,
              due_day: card.due_day,
              last_4_digits: (() => {
                const digits = card.last_4_digits;
                if (typeof digits === 'string' && digits.startsWith('[')) {
                  try {
                    return JSON.parse(digits);
                  } catch {
                    return [digits];
                  }
                }
                return Array.isArray(digits) ? digits : [digits || ''];
              })(),
              brand: card.brand || '',
              is_main: card.is_main,
              institution_id: card.institution_id,
              default_payment_account_id: card.default_payment_account_id,
              color: card.color || '#000000',
              adjust_due_date_to_business_day: card.adjust_due_date_to_business_day ?? true,
              is_closing_date_dynamic: card.is_closing_date_dynamic ?? false,
              closing_days_buffer: card.closing_days_buffer || null,
              initial_balance: 0
            }
          };
        }
      }, 100);
    }
  }
});

// Watcher para buscar cartões quando workspace for carregado
watch(currentWorkspace, (newWorkspace) => {
  if (newWorkspace) {
    fetchCards();
    fetchInstitutions();
    fetchAccounts();
  }
});

// Recarrega a fatura exibida quando o usuário troca de mês no carousel
watch(selectedMonth, () => {
  fetchCards();
});

watch(statusFilter, () => {
  fetchCards();
});

// Watcher para controlar modal via rotas
watch(() => route.path, (newPath) => {
  if (newPath === '/credit-cards/new') {
    institutionSearch.value = '';
    brandSearch.value = '';
    accountSearch.value = '';
    newDigits.value = '';
    modal.value = {
      show: true,
      loading: false,
      isEdit: false,
      cardId: null,
      form: {
        name: '',
        limit_amount: 0,
        closing_day: 1,
        due_day: 1,
        last_4_digits: '',
        is_main: false,
        institution_id: null,
        adjust_due_date_to_business_day: true,
        is_closing_date_dynamic: false,
        closing_days_buffer: null,
        initial_balance: 0
      }
    };
  } else if (newPath.startsWith('/credit-cards/edit/')) {
    const cardId = newPath.split('/').pop();
    if (cardId && cards.value.length > 0) {
      const card = cards.value.find(c => c.id === cardId);
      if (card) {
        const institution = institutions.value.find(i => i.id === card.institution_id);
        const brand = brands.find(b => b.name === card.brand);
        const account = accounts.value.find(a => a.id === card.default_payment_account_id);
        
        institutionSearch.value = institution?.name || '';
        brandSearch.value = brand?.name || '';
        accountSearch.value = account?.name || '';
        
        modal.value = {
          show: true,
          loading: false,
          isEdit: true,
          cardId: card.id,
          form: {
            name: card.name,
            limit_amount: card.limit_amount,
            closing_day: card.closing_day,
            due_day: card.due_day,
            last_4_digits: card.last_4_digits,
            brand: card.brand || '',
            is_main: card.is_main,
            institution_id: card.institution_id,
            default_payment_account_id: card.default_payment_account_id,
            color: card.color || '#000000',
            adjust_due_date_to_business_day: card.adjust_due_date_to_business_day ?? true,
            is_closing_date_dynamic: card.is_closing_date_dynamic ?? false,
            closing_days_buffer: card.closing_days_buffer || null,
            initial_balance: 0
          }
        };
      }
    }
  } else if (newPath === '/credit-cards') {
    modal.value.show = false;
  }
});

// Watcher para processar rota de edição quando cartões são carregados
watch(cards, async () => {
  if (route.path.startsWith('/credit-cards/edit/')) {
    const cardId = route.path.split('/').pop();
    if (cardId && cards.value.length > 0) {
      const card = cards.value.find(c => c.id === cardId);
      if (card) {
        const institution = institutions.value.find(i => i.id === card.institution_id);
        const brand = brands.find(b => b.name === card.brand);
        const account = accounts.value.find(a => a.id === card.default_payment_account_id);
        
        institutionSearch.value = institution?.name || '';
        brandSearch.value = brand?.name || '';
        accountSearch.value = account?.name || '';
        
        modal.value = {
          show: true,
          loading: false,
          isEdit: true,
          cardId: card.id,
          form: {
            name: card.name,
            limit_amount: card.limit_amount,
            closing_day: card.closing_day,
            due_day: card.due_day,
            last_4_digits: (() => {
              const digits = card.last_4_digits;
              if (typeof digits === 'string' && digits.startsWith('[')) {
                try {
                  return JSON.parse(digits);
                } catch {
                  return [digits];
                }
              }
              return Array.isArray(digits) ? digits : [digits || ''];
            })(),
            brand: card.brand || '',
            is_main: card.is_main,
            institution_id: card.institution_id,
            default_payment_account_id: card.default_payment_account_id,
            color: card.color || '#000000',
            adjust_due_date_to_business_day: card.adjust_due_date_to_business_day ?? true,
            is_closing_date_dynamic: card.is_closing_date_dynamic ?? false,
            closing_days_buffer: card.closing_days_buffer || null,
            initial_balance: 0
          }
        };
      }
    } else if (cardId && cards.value.length === 0) {
      // Aguardar cartões serem carregados
      await fetchCards();
    }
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
