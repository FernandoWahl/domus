<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <div class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6">
      <!-- Header com busca -->
      <div class="mb-6 space-y-4">
        <div class="flex items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie seus cartões de crédito, limites e faturas.
          </p>
          
          <!-- Busca -->
          <div class="flex-1 max-w-md">
            <div class="relative">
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
          </div>
        </div>
      </div>

      <!-- Mês Carousel -->
      <div class="mb-6">
        <MonthCarousel v-model="selectedMonth" full-width bordered />
      </div>

      <!-- Loading -->
      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <!-- Grid de Cartões -->
      <div v-else-if="filteredCards.length > 0" class="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="card in filteredCards"
          :key="card.id"
          class="relative bg-gradient-to-br from-gray-900 to-gray-800 rounded-2xl p-6 text-white shadow-xl hover:shadow-2xl transition-all duration-300"
        >
          <!-- Header do Cartão -->
          <div class="flex items-start justify-between mb-6">
            <div class="flex items-center gap-3">
              <div class="w-12 h-12 shrink-0 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center">
                <img 
                  v-if="getSelectedAccount(card.default_payment_account_id)?.institutions?.logo_base64" 
                  :src="getSelectedAccount(card.default_payment_account_id).institutions.logo_base64" 
                  alt="" 
                  class="w-full h-full rounded-xl object-cover" 
                />
                <VIcon 
                  v-else-if="card.brand && brands.find(b => b.name === card.brand)?.icon" 
                  :name="brands.find(b => b.name === card.brand)?.icon" 
                  class="w-8 h-8 text-white" 
                />
                <svg v-else class="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
              </div>
              <div>
                <h3 class="text-base font-bold text-white">{{ card.name }}</h3>
                <p class="text-sm text-white/70">{{ card.brand || 'Cartão' }}</p>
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
                    @click="addExpense(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-t-lg flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                    </svg>
                    Adicionar Despesa
                  </button>
                  <button
                    @click="addRefund(card.id)"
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
                @click="goToStatement(card.id)"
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
                  class="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-10"
                >
                  <button
                    @click="adjustInvoice(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    Reajustar Fatura
                  </button>
                  <button
                    @click="installInvoice(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                    Parcelar Fatura
                  </button>
                  <button
                    @click="editClosing(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    Editar Fechamento
                  </button>
                  <button
                    @click="invoiceHistory(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Histórico de Faturas
                  </button>
                  <button
                    @click="showCharts(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                    Gráficos
                  </button>
                  <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                  <button
                    @click="openEditModal(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                    Editar
                  </button>
                  <button
                    @click="confirmDelete(card)"
                    class="w-full px-4 py-2 text-left text-sm text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-b-lg flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Excluir
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Informações Financeiras -->
          <div class="grid grid-cols-3 gap-4 mb-4">
            <div>
              <p class="text-xs text-white/60 mb-1">Limite</p>
              <p class="text-sm font-semibold text-white">{{ formatCurrency(card.limit_amount) }}</p>
            </div>
            <div>
              <p class="text-xs text-white/60 mb-1">Em aberto</p>
              <p class="text-sm font-semibold text-orange-300">{{ formatCurrency(card.invoices?.[0]?.total_amount || 0) }}</p>
            </div>
            <div>
              <p class="text-xs text-white/60 mb-1">Disponível</p>
              <p class="text-sm font-semibold text-green-300">{{ formatCurrency((card.limit_amount || 0) - (card.invoices?.[0]?.total_amount || 0)) }}</p>
            </div>
          </div>

          <!-- Barra de Progresso do Limite -->
          <div class="mb-6">
            <div class="relative">
              <div class="w-full bg-gray-300 rounded-full h-6">
                <div 
                  class="h-6 rounded-full flex items-center justify-start pl-3 text-white text-xs font-medium transition-all duration-300"
                  :class="getLimitUsageColor(card)"
                  :style="{ width: `${Math.min(getLimitUsagePercentage(card), 100)}%` }"
                >
                  {{ getLimitUsagePercentage(card) }}%
                </div>
              </div>
            </div>
          </div>

          <!-- Detalhes da Conta -->
          <div class="grid grid-cols-3 gap-4 mb-6 text-xs">
            <div>
              <p class="text-white/60 mb-1">Conta</p>
              <button
                v-if="getAccountName(card.default_payment_account_id)"
                @click="goToAccount(card.default_payment_account_id)"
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
            <div class="flex items-center justify-between mb-3">
              <span class="text-sm font-medium text-white">Fatura</span>
              <span class="text-lg font-bold text-white">{{ formatCurrency(card.invoices?.[0]?.total_amount || 0) }}</span>
            </div>

            <div class="flex items-center justify-between">
              <button
                @click="goToInvoices(card.id)"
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

          <!-- Badge Principal -->
          <div
            v-if="card.is_main"
            class="absolute top-4 right-4 px-2 py-1 bg-green-500 text-white text-xs font-medium rounded-full"
          >
            Principal
          </div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-else class="flex flex-col items-center justify-center py-12 text-center">
        <svg class="w-16 h-16 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
        </svg>
        <h3 class="text-lg font-semibold text-gray-600 dark:text-gray-300 mb-2">
          Nenhum cartão encontrado
        </h3>
        <p class="text-sm text-gray-500 dark:text-gray-400">
          {{ searchQuery ? 'Tente ajustar a busca' : 'Crie seu primeiro cartão' }}
        </p>
      </div>
    </div>

    <!-- Modal de Criação/Edição -->
    <div
      v-if="modal.show"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        @click="closeModal"
      ></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-[600px] max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            {{ modal.isEdit ? 'Editar Cartão' : 'Novo Cartão' }}
          </h3>
          <button @click="closeModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form @submit.prevent="saveCard" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta para Pagamento</label>
            <div class="relative">
              <input
                v-model="accountSearch"
                @focus="showAccountDropdown = true"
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
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3.5 py-3 text-gray-500 dark:border-gray-800 dark:text-gray-400">
                R$
              </span>
              <input
                v-model="formattedLimitAmount"
                @input="updateLimitAmount"
                type="text"
                required
                placeholder="0,00"
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] pr-[50px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              <button
                @click="openCalculator"
                type="button"
                class="absolute right-0 top-1/2 -translate-y-1/2 border-l border-gray-200 px-3.5 py-3 text-gray-500 hover:text-gray-700 dark:border-gray-800 dark:text-gray-400 dark:hover:text-gray-300"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
              </button>
            </div>
          </div>

          <div v-if="!modal.isEdit">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Saldo Inicial da Fatura</label>
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3.5 py-3 text-gray-500 dark:border-gray-800 dark:text-gray-400">
                R$
              </span>
              <input
                v-model="formattedInitialBalance"
                @input="updateInitialBalance"
                type="text"
                placeholder="0,00"
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] pr-[50px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              <button
                @click="openInitialBalanceCalculator"
                type="button"
                class="absolute right-0 top-1/2 -translate-y-1/2 border-l border-gray-200 px-3.5 py-3 text-gray-500 hover:text-gray-700 dark:border-gray-800 dark:text-gray-400 dark:hover:text-gray-300"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-4">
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

          <div class="grid grid-cols-2 gap-4">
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

          <div class="flex justify-end gap-3 pt-4">
            <button
              type="button"
              @click="closeModal"
              class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="modal.loading"
              class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50"
            >
              <svg v-if="!modal.loading" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
              </svg>
              <svg v-else class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Calculadora -->
    <Calculator
      :show="showCalculator"
      :initial-value="formattedLimitAmount"
      @close="closeCalculator"
      @confirm="confirmCalculatorValue"
    />

    <!-- Modal de Confirmação de Exclusão -->
    <div
      v-if="deleteModal.show"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999"
    >
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        @click="closeDeleteModal"
      ></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-red-600 dark:text-red-400">Excluir Cartão</h3>
          <button @click="closeDeleteModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="mb-6">
          <p class="text-gray-700 dark:text-gray-300 mb-2">Tem certeza que deseja excluir o cartão:</p>
          <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.card?.name }}"</p>
          <p class="text-sm text-red-600 dark:text-red-400 mt-2">
            <strong>Atenção:</strong> Isso apagará o cartão e TODAS as faturas e transações dele.
          </p>
        </div>

        <div class="flex justify-end gap-3">
          <button
            @click="closeDeleteModal"
            class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
          >
            Cancelar
          </button>
          <button
            @click="deleteCard"
            :disabled="deleteModal.loading"
            class="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
          >
            {{ deleteModal.loading ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>
  </AdminLayout>

  <!-- Floating Action Button -->
  <button
    @click="openCreateModal"
    class="fixed bottom-6 right-6 w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50 group"
    title="Novo Cartão"
  >
    <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
    </svg>
  </button>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import Calculator from '@/components/common/Calculator.vue';
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { storeToRefs } from 'pinia';
import vClickOutside from '@/components/common/v-click-outside.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';

const route = useRoute();
const router = useRouter();
const currentPageTitle = ref('Cartões de Crédito');
const workspaceStore = useWorkspaceStore();
// const { user } = useAuth(); // Unused
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success: toastSuccess, error: toastError } = useToast();

const loading = ref(false);
const cards = ref<any[]>([]);
const institutions = ref<any[]>([]);
const accounts = ref<any[]>([]);
const searchQuery = ref('');
const activeAddDropdown = ref<string | null>(null);
const activeActionsDropdown = ref<string | null>(null);

const closeAddDropdown = () => {
  activeAddDropdown.value = null;
};

const closeActionsDropdown = () => {
  activeActionsDropdown.value = null;
};

const deleteModal = ref({
  show: false,
  loading: false,
  card: null
});



const selectedMonth = ref(new Date());

// Formatação de moeda para limite
const formattedLimitAmount = ref('');
const formattedInitialBalance = ref('');
const showCalculator = ref(false);

const formatCurrencyInput = (value: string) => {
  // Remove tudo exceto números
  const numbers = value.replace(/\D/g, '');
  
  if (!numbers) return '';
  
  // Converte para número e divide por 100 para ter centavos
  const amount = parseInt(numbers) / 100;
  
  // Formata como moeda brasileira
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount);
};

const updateLimitAmount = (event: Event) => {
  const target = event.target as HTMLInputElement;
  const formatted = formatCurrencyInput(target.value);
  formattedLimitAmount.value = formatted;
  
  // Converte de volta para número para salvar no form
  const numbers = formatted.replace(/\D/g, '');
  modal.value.form.limit_amount = numbers ? parseInt(numbers) / 100 : 0;
};

const updateInitialBalance = (event: Event) => {
  const target = event.target as HTMLInputElement;
  const formatted = formatCurrencyInput(target.value);
  formattedInitialBalance.value = formatted;
  
  // Converte de volta para número para salvar no form
  const numbers = formatted.replace(/\D/g, '');
  modal.value.form.initial_balance = numbers ? parseInt(numbers) / 100 : 0;
};

const openInitialBalanceCalculator = () => {
  showCalculator.value = true;
};

const openCalculator = () => {
  showCalculator.value = true;
};

const closeCalculator = () => {
  showCalculator.value = false;
};

const confirmCalculatorValue = (value: number) => {
  modal.value.form.limit_amount = value;
  formattedLimitAmount.value = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
  showCalculator.value = false;
};

// Estados para modal
const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  cardId: null,
  form: {
    name: '',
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
      .eq('invoices.month', month)
      .eq('invoices.year', year)
      .order('name', { ascending: true });

    if (error) throw error;
    cards.value = data || [];
  } catch (err) {
    console.error('Erro ao buscar cartões:', err);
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

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('accounts')
      .select(`
        id, 
        name, 
        type,
        institutions (
          name,
          logo_base64
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name', { ascending: true });

    if (error) throw error;
    accounts.value = data || [];
    filteredAccounts.value = data || [];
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
  filteredAccounts.value = accounts.value.filter(account => 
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

const getInvoiceStatusText = (status: string) => {
  const statusMap = {
    'open': 'Aberta',
    'closed': 'Fechada',
    'paid': 'Paga'
  };
  return statusMap[status] || 'Aberta';
};

const getInvoiceStatusClass = (status: string) => {
  const classMap = {
    'open': 'bg-blue-500/20 text-blue-300',
    'closed': 'bg-red-500/20 text-red-300',
    'paid': 'bg-green-500/20 text-green-300'
  };
  return classMap[status] || 'bg-blue-500/20 text-blue-300';
};

const getInvoiceStatusIcon = (status: string) => {
  const iconMap = {
    'open': 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z', // Relógio
    'closed': 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z', // Aviso
    'paid': 'M5 13l4 4L19 7' // Check
  };
  return iconMap[status] || iconMap['open'];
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

const saveCard = async () => {
  if (!currentWorkspace.value) return;
  
  modal.value.loading = true;

  try {
    const formData = modal.value.form;
    const selectedAccount = getSelectedAccount(); 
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
      last_4_digits: formData.last_4_digits,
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
        p_last_4_digits: commonFields.last_4_digits || [],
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

const goToStatement = (cardId: string) => {
  router.push(`/transactions/statement?card=${cardId}`);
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
  // TODO: Implementar adição de despesa
  console.log('Adicionar despesa para cartão:', cardId);
  activeAddDropdown.value = null;
};

const addRefund = (cardId: string) => {
  // TODO: Implementar adição de estorno
  console.log('Adicionar estorno para cartão:', cardId);
  activeAddDropdown.value = null;
};

const adjustInvoice = (cardId: string) => {
  // TODO: Implementar reajuste de fatura
  console.log('Reajustar fatura para cartão:', cardId);
  activeActionsDropdown.value = null;
};

const installInvoice = (cardId: string) => {
  // TODO: Implementar parcelamento de fatura
  console.log('Parcelar fatura para cartão:', cardId);
  activeActionsDropdown.value = null;
};

const editClosing = (cardId: string) => {
  // TODO: Implementar edição de fechamento
  console.log('Editar fechamento para cartão:', cardId);
  activeActionsDropdown.value = null;
};

const invoiceHistory = (cardId: string) => {
  // TODO: Implementar histórico de faturas
  console.log('Histórico de faturas para cartão:', cardId);
  activeActionsDropdown.value = null;
};

const showCharts = (cardId: string) => {
  // TODO: Implementar gráficos
  console.log('Gráficos para cartão:', cardId);
  activeActionsDropdown.value = null;
};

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
        default_payment_account_id: null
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
              closing_days_buffer: card.closing_days_buffer || null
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

// Watcher para controlar modal via rotas
watch(() => route.path, (newPath) => {
  if (newPath === '/credit-cards/new') {
    institutionSearch.value = '';
    brandSearch.value = '';
    accountSearch.value = '';
    newDigits.value = '';
    formattedLimitAmount.value = '';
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
        institution_id: null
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
        
        // Formatar limite para exibição
        if (card.limit_amount) {
          formattedLimitAmount.value = new Intl.NumberFormat('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          }).format(card.limit_amount);
        } else {
          formattedLimitAmount.value = '';
        }
        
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
            closing_days_buffer: card.closing_days_buffer || null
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
        
        // Formatar limite para exibição
        if (card.limit_amount) {
          formattedLimitAmount.value = new Intl.NumberFormat('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          }).format(card.limit_amount);
        } else {
          formattedLimitAmount.value = '';
        }
        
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
            closing_days_buffer: card.closing_days_buffer || null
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
