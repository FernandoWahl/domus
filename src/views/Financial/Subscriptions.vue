<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <!-- Header com busca e filtros -->
      <div class="mb-6 space-y-4">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Gerencie suas assinaturas recorrentes e controle gastos mensais.
        </p>

        <!-- Filtros -->
        <div class="flex flex-col sm:flex-row gap-2">
          <!-- Busca -->
          <div class="relative flex-1">
            <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Buscar assinaturas..."
              class="h-11 w-full pl-10 pr-4 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <!-- Filtro por Status -->
          <div class="relative w-full sm:w-auto">
            <button
              @click="isStatusFilterOpen = !isStatusFilterOpen"
              class="h-11 w-full sm:w-auto flex items-center justify-between sm:justify-start gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors whitespace-nowrap"
              :class="{ 'border-brand-500 ring-1 ring-brand-500': isStatusFilterOpen || statusFilter }"
            >
              <span>{{ statusFilterLabel }}</span>
              <svg class="w-3 h-3 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
            </button>
            <div v-if="isStatusFilterOpen" class="absolute right-0 top-full mt-2 w-44 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 p-2">
              <div
                v-for="opt in [{ value: '', label: 'Todos os status' }, { value: 'active', label: 'Ativas' }, { value: 'inactive', label: 'Inativas' }]"
                :key="opt.value"
                class="flex items-center gap-2 px-2 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
                :class="{ 'bg-brand-50 dark:bg-brand-900/20': statusFilter === opt.value }"
                @click="statusFilter = opt.value; isStatusFilterOpen = false"
              >
                {{ opt.label }}
              </div>
            </div>
            <div v-if="isStatusFilterOpen" class="fixed inset-0 z-40" @click="isStatusFilterOpen = false"></div>
          </div>

          <!-- Filtro por Frequência -->
          <div class="relative w-full sm:w-auto">
            <button
              @click="isFrequencyFilterOpen = !isFrequencyFilterOpen"
              class="h-11 w-full sm:w-auto flex items-center justify-between sm:justify-start gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors whitespace-nowrap"
              :class="{ 'border-brand-500 ring-1 ring-brand-500': isFrequencyFilterOpen || frequencyFilter }"
            >
              <span>{{ frequencyFilterLabel }}</span>
              <svg class="w-3 h-3 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
            </button>
            <div v-if="isFrequencyFilterOpen" class="absolute right-0 top-full mt-2 w-44 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 p-2">
              <div
                v-for="opt in [{ value: '', label: 'Todas as frequências' }, { value: 'monthly', label: 'Mensal' }, { value: 'yearly', label: 'Anual' }, { value: 'weekly', label: 'Semanal' }]"
                :key="opt.value"
                class="flex items-center gap-2 px-2 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
                :class="{ 'bg-brand-50 dark:bg-brand-900/20': frequencyFilter === opt.value }"
                @click="frequencyFilter = opt.value; isFrequencyFilterOpen = false"
              >
                {{ opt.label }}
              </div>
            </div>
            <div v-if="isFrequencyFilterOpen" class="fixed inset-0 z-40" @click="isFrequencyFilterOpen = false"></div>
          </div>
        </div>
      </div>

      <LoadingSpinner v-if="loading" />

      <!-- Lista de Assinaturas -->
      <CardGrid v-else-if="filteredSubscriptions.length > 0">
        <ListCard v-for="subscription in filteredSubscriptions" :key="subscription.id" class="cursor-pointer" @click="router.push(`/subscriptions/${subscription.id}`)">
          <div class="flex items-start justify-between mb-3">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                :style="{ backgroundColor: (subscription.categories?.color || '#6b7280') + '33' }"
              >
                <VIcon
                  :name="subscription.categories?.icon_slug || 'fa-credit-card'"
                  class="w-4.5 h-4.5"
                  :style="{ color: subscription.categories?.color || '#6b7280' }"
                />
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h4 class="font-medium text-gray-900 dark:text-white truncate">{{ subscription.name }}</h4>
                  <span
                    v-if="!subscription.active"
                    class="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-red-500/20 text-red-500 dark:text-red-400 rounded-full shrink-0"
                  >
                    Inativa
                  </span>
                </div>
                <div class="flex items-center gap-1.5 text-xs text-gray-400 truncate">
                  <span>{{ subscription.accounts?.name || subscription.credit_cards?.name || 'Não definido' }}</span>
                  <span v-if="subscription.categories" class="w-1 h-1 bg-gray-300 rounded-full shrink-0"></span>
                  <span v-if="subscription.categories">{{ subscription.categories.name }}</span>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0" @click.stop>
              <IconButton icon="edit" title="Editar" @click="router.push(`/subscriptions/${subscription.id}/edit`)" />
              <IconButton icon="delete" variant="danger" title="Excluir" @click="confirmDelete(subscription)" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Valor</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(subscription.amount) }}</span>
            </div>
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">{{ getFrequencyLabel(subscription.frequency) }}</span>
              <span class="font-semibold text-gray-800 dark:text-white">
                {{ subscription.next_due_date ? formatDate(subscription.next_due_date) : '—' }}
              </span>
            </div>
          </div>
        </ListCard>
      </CardGrid>

      <!-- Empty State -->
      <EmptyState
        v-else-if="subscriptions.length === 0"
        title="Nenhuma assinatura encontrada"
        description='Use o botão "+" pra criar a primeira.'
      />

      <!-- Nenhum resultado encontrado -->
      <EmptyState
        v-else
        title="Nenhum resultado encontrado"
        description="Tente ajustar os filtros de busca"
      />
    </PageCard>

    <!-- FAB -->
    <button
      @click="router.push('/subscriptions/new')"
      class="fixed bottom-6 right-6 w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-[99999]"
      title="Nova assinatura"
    >
      <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
    </button>

    <!-- Modal de Detalhes (Detalhes / Transações) -->
    <EntityDetailModal
      :show="transactionsModal.show"
      size="lg"
      :title="transactionsModal.subscription?.name || ''"
      :subtitle="transactionsModal.subscription ? getFrequencyLabel(transactionsModal.subscription.frequency) : ''"
      :icon-slug="transactionsModal.subscription?.categories?.icon_slug || 'fa-credit-card'"
      :avatar-color="transactionsModal.subscription?.categories?.color"
      :tabs="[
        { key: 'details', label: 'Detalhes' },
        { key: 'transactions', label: 'Transações', count: transactionsModal.transactions.length },
      ]"
      @close="router.push('/subscriptions')"
      @edit="transactionsModal.subscription && router.push(`/subscriptions/${transactionsModal.subscription.id}/edit`)"
      @delete="deleteFromDetail"
    >
      <template #details>
        <div class="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Valor</span>
            <span class="font-medium text-gray-800 dark:text-white">{{ formatCurrency(transactionsModal.subscription?.amount || 0) }}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Frequência</span>
            <span class="font-medium text-gray-800 dark:text-white capitalize">{{ getFrequencyLabel(transactionsModal.subscription?.frequency) }}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Método de pagamento</span>
            <span class="font-medium text-gray-800 dark:text-white">
              {{ transactionsModal.subscription?.accounts?.name || transactionsModal.subscription?.credit_cards?.name || 'Não definido' }}
            </span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Próximo vencimento</span>
            <span class="font-medium text-gray-800 dark:text-white">
              {{ transactionsModal.subscription?.next_due_date ? formatDate(transactionsModal.subscription.next_due_date) : '—' }}
            </span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Status</span>
            <span class="font-medium" :class="transactionsModal.subscription?.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'">
              {{ transactionsModal.subscription?.active ? 'Ativa' : 'Inativa' }}
            </span>
          </div>
        </div>
      </template>

      <template #chart>
        <div v-if="subscriptionMonthlyChartSeries[0].data.some((v: number) => v > 0)">
          <h4 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Pago por mês (últimos 6 meses)</h4>
          <apexchart type="bar" height="220" :options="subscriptionMonthlyChartOptions" :series="subscriptionMonthlyChartSeries" />
        </div>
      </template>

      <template #transactions>
        <TransactionMiniList
          :transactions="transactionsModal.transactions"
          :loading="transactionsModal.loading"
          empty-message="Nenhum lançamento vinculado a essa assinatura ainda."
          @select="openTransactionDetail"
        />
      </template>
    </EntityDetailModal>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="xl" :title="modal.isEdit ? 'Editar Assinatura' : 'Nova Assinatura'" @close="closeModal" :footer-close="false">
        <form id="subscription-form" @submit.prevent="saveSubscription" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
              <input
                v-model="modal.form.name"
                type="text"
                required
                placeholder="Ex: Netflix, Spotify..."
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Categoria</label>
              <div class="relative">
                <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                  <div v-if="modal.form.category_id" class="w-5 h-5 rounded overflow-hidden flex items-center justify-center" :style="{ backgroundColor: getSelectedCategory()?.color }">
                    <VIcon :name="getSelectedCategory()?.icon_slug || 'fa-tag'" class="w-3 h-3 text-white" />
                  </div>
                  <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                  </svg>
                </span>
                <input
                  v-model="categorySearch"
                  @focus="showCategoryDropdown = true; filterCategories()"
                  @blur="hideCategoryDropdown"
                  @input="filterCategories"
                  type="text"
                  required
                  placeholder="Buscar categoria..."
                  class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                />
                
                <!-- Dropdown -->
                <div
                  v-if="showCategoryDropdown"
                  class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
                >
                  <div
                    @mousedown="selectCategory(null)"
                    class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                  >
                    <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
                      <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                      </svg>
                    </div>
                    <span class="text-gray-500 dark:text-gray-400">Nenhuma categoria</span>
                  </div>
                  <div
                    v-for="category in filteredCategories"
                    :key="category.id"
                    @mousedown="selectCategory(category)"
                    class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                    :class="{ 'pl-8': category.parent_id }"
                  >
                    <div class="w-6 h-6 rounded-lg mr-3 flex items-center justify-center" :style="{ backgroundColor: category.color }">
                      <VIcon :name="category.icon_slug || 'fa-tag'" class="w-4 h-4 text-white" />
                    </div>
                    <span class="text-gray-900 dark:text-white">
                      {{ category.name }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Valor</label>
              <CurrencyInput v-model="modal.form.amount" required />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Frequência</label>
              <select
                v-model="modal.form.frequency"
                required
                class="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              >
                <option value="monthly">Mensal</option>
                <option value="yearly">Anual</option>
                <option value="weekly">Semanal</option>
              </select>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Próximo Vencimento</label>
              <div class="relative">
                <flat-pickr
                  v-model="modal.form.next_due_date"
                  :config="flatpickrConfig"
                  class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                  placeholder="dd/mm/aaaa"
                  @input="applyDateMask"
                />
                <span class="absolute text-gray-500 -translate-y-1/2 pointer-events-none right-3 top-1/2 dark:text-gray-400">
                  <svg class="fill-current" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M15.8333 3.33334H4.16667C3.24619 3.33334 2.5 4.07953 2.5 5.00001V16.6667C2.5 17.5872 3.24619 18.3333 4.16667 18.3333H15.8333C16.7538 18.3333 17.5 17.5872 17.5 16.6667V5.00001C17.5 4.07953 16.7538 3.33334 15.8333 3.33334Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M13.3333 1.66666V4.99999" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M6.66667 1.66666V4.99999" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M2.5 8.33334H17.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </span>
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Método de Pagamento</label>
              <select
                v-model="paymentMethod"
                @change="updatePaymentMethod"
                required
                class="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              >
                <option value="">Selecione o método</option>
                <option value="account">Conta Bancária</option>
                <option value="credit_card">Cartão de Crédito</option>
              </select>
            </div>
          </div>

          <div v-if="paymentMethod === 'account'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta</label>
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                <div v-if="modal.form.account_id" class="w-5 h-5 rounded overflow-hidden">
                  <img :src="getSelectedAccount()?.institutions?.logo_base64" alt="" class="w-full h-full object-cover" />
                </div>
                <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
              </span>
              <input
                v-model="accountSearch"
                @focus="showAccountDropdown = true; filterAccounts()"
                @blur="hideAccountDropdown"
                @input="filterAccounts"
                type="text"
                required
                placeholder="Buscar conta..."
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              
              <!-- Dropdown -->
              <div
                v-if="showAccountDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  @mousedown="selectAccount(null)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
                    <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                    </svg>
                  </div>
                  <span class="text-gray-500 dark:text-gray-400">Nenhuma conta</span>
                </div>
                <div
                  v-for="account in filteredAccounts"
                  :key="account.id"
                  @mousedown="selectAccount(account)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded-lg overflow-hidden mr-3">
                    <img v-if="account.institutions?.logo_base64" :src="account.institutions.logo_base64" alt="" class="w-full h-full object-cover" />
                    <svg v-else class="w-4 h-4 text-gray-600 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                    </svg>
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ account.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="paymentMethod === 'credit_card'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cartão de Crédito</label>
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                <div v-if="modal.form.credit_card_id" class="w-5 h-5 rounded overflow-hidden">
                  <VIcon :name="getBrandIcon(getSelectedCreditCard()?.brand)" class="w-5 h-5 text-gray-600 dark:text-gray-300" />
                </div>
                <VIcon v-else name="fa-credit-card" class="w-5 h-5" />
              </span>
              <input
                v-model="creditCardSearch"
                @focus="showCreditCardDropdown = true; filterCreditCards()"
                @blur="hideCreditCardDropdown"
                @input="filterCreditCards"
                type="text"
                required
                placeholder="Buscar cartão..."
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              
              <!-- Dropdown -->
              <div
                v-if="showCreditCardDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  @mousedown="selectCreditCard(null)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
                    <VIcon name="fa-credit-card" class="w-4 h-4 text-gray-400" />
                  </div>
                  <span class="text-gray-500 dark:text-gray-400">Nenhum cartão</span>
                </div>
                <div
                  v-for="card in filteredCreditCards"
                  :key="card.id"
                  @mousedown="selectCreditCard(card)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded-lg mr-3 flex items-center justify-center">
                    <VIcon :name="getBrandIcon(card.brand)" class="w-4 h-4 text-gray-600 dark:text-gray-300" />
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ card.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="col-span-2 space-y-4">
            <CheckboxSingle
              v-model="modal.form.active"
              id="is_active"
              label="Assinatura ativa"
            />
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="subscription-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Assinatura"
      :message="`Tem certeza que deseja excluir a assinatura: &quot;${deleteModal.subscription?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteSubscription"
    />

    <TransactionDetailsModal
      :show="showTransactionDetail"
      :transaction="selectedTransactionDetail"
      readonly
      @close="showTransactionDetail = false"
      @toggle-done="() => transactionsModal.subscription && goToTransactions(transactionsModal.subscription)"
      @switch-transaction="(tx: any) => selectedTransactionDetail = tx"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import TransactionDetailsModal from '@/components/financial/TransactionDetailsModal.vue';
import EntityDetailModal from '@/components/common/EntityDetailModal.vue';
import TransactionMiniList from '@/components/common/TransactionMiniList.vue';
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue';
import flatPickr from 'vue-flatpickr-component'
import 'flatpickr/dist/flatpickr.css'
import { Portuguese } from 'flatpickr/dist/l10n/pt.js'
import PageCard from '@/components/ui/PageCard.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import ListCard from '@/components/ui/ListCard.vue';
import IconButton from '@/components/ui/IconButton.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';

const router = useRouter();
const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { user } = useAuth();
const { error: showToastError } = useToast();

// Modal de Detalhes (Detalhes / Transações) — sincronizado com
// /subscriptions/:id (edição continua em /subscriptions/:id/edit).
const transactionsModal = ref<{ show: boolean; loading: boolean; subscription: any; transactions: any[] }>({
  show: false,
  loading: false,
  subscription: null,
  transactions: [],
});

const goToTransactions = async (subscription: any) => {
  transactionsModal.value = { show: true, loading: true, subscription, transactions: [] };
  try {
    const { data, error: err } = await supabase
      .from('transactions')
      .select(`
        id, date, merchant_name, amount, type, account_id, credit_card_id,
        categories (id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (name),
        credit_cards (name),
        transaction_tags ( tags (id, name, color) )
      `)
      .eq('subscription_id', subscription.id)
      .order('date', { ascending: false })
      .limit(200);
    if (err) throw err;
    transactionsModal.value.transactions = data || [];
  } catch (err: any) {
    console.error('Erro ao buscar lançamentos da assinatura:', err);
    showToastError('Erro ao carregar lançamentos.');
  } finally {
    transactionsModal.value.loading = false;
  }
};

const selectedTransactionDetail = ref<any>(null);
const showTransactionDetail = ref(false);

const openTransactionDetail = async (txId: string) => {
  showTransactionDetail.value = true;
  selectedTransactionDetail.value = null;
  const { data } = await supabase
    .from('transactions')
    .select(`
      *,
      categories (id, name, color, icon_slug),
      accounts:accounts!transactions_account_id_fkey (id, name),
      credit_cards (id, name, brand, last_4_digits),
      invoices (id, month, year, status),
      transaction_tags ( tags (id, name, color) )
    `)
    .eq('id', txId)
    .maybeSingle();
  selectedTransactionDetail.value = data;
};

// Gasto por mês, últimos 6 meses — a partir dos lançamentos já carregados
// no modal (não busca de novo).
const subscriptionMonthlyChartSeries = computed(() => {
  const months: string[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const totals: Record<string, number> = Object.fromEntries(months.map(m => [m, 0]));
  transactionsModal.value.transactions.forEach((tx: any) => {
    const key = tx.date?.slice(0, 7);
    if (key in totals) totals[key] += Number(tx.amount) || 0;
  });
  return [{ name: 'Pago', data: months.map(m => totals[m]) }];
});

const subscriptionMonthlyChartOptions = computed(() => ({
  chart: { toolbar: { show: false }, fontFamily: 'inherit' },
  plotOptions: { bar: { borderRadius: 4, columnWidth: '50%' } },
  colors: ['#ef4444'],
  dataLabels: { enabled: false },
  xaxis: {
    categories: (() => {
      const now = new Date();
      const labels: string[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        labels.push(d.toLocaleDateString('pt-BR', { month: 'short' }));
      }
      return labels;
    })(),
  },
  yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
  grid: { strokeDashArray: 4 },
  tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
}));

const currentWorkspace = computed(() => workspaceStore.currentWorkspace);

const currentPageTitle = 'Assinaturas';

// Estados principais
const loading = ref(false);
const subscriptions = ref<any[]>([]);

// Filtros
const searchQuery = ref('');
const statusFilter = ref('');
const frequencyFilter = ref('');
const isStatusFilterOpen = ref(false);
const isFrequencyFilterOpen = ref(false);

const statusFilterLabel = computed(() => {
  if (statusFilter.value === 'active') return 'Ativas';
  if (statusFilter.value === 'inactive') return 'Inativas';
  return 'Todos os status';
});
const frequencyFilterLabel = computed(() => {
  if (frequencyFilter.value === 'monthly') return 'Mensal';
  if (frequencyFilter.value === 'yearly') return 'Anual';
  if (frequencyFilter.value === 'weekly') return 'Semanal';
  return 'Todas as frequências';
});

// Assinaturas filtradas
const filteredSubscriptions = computed(() => {
  let filtered = subscriptions.value;

  // Filtro por busca
  if (searchQuery.value) {
    const search = searchQuery.value.toLowerCase();
    filtered = filtered.filter(sub => 
      sub.name.toLowerCase().includes(search) ||
      sub.categories?.name?.toLowerCase().includes(search) ||
      sub.accounts?.name?.toLowerCase().includes(search) ||
      sub.credit_cards?.name?.toLowerCase().includes(search)
    );
  }

  // Filtro por status
  if (statusFilter.value) {
    const isActive = statusFilter.value === 'active';
    filtered = filtered.filter(sub => sub.active === isActive);
  }

  // Filtro por frequência
  if (frequencyFilter.value) {
    filtered = filtered.filter(sub => sub.frequency === frequencyFilter.value);
  }

  return filtered;
});

const flatpickrConfig = {
  dateFormat: 'd/m/Y',
  altInput: false,
  wrap: false,
  static: false,
  position: 'auto' as const,
  allowInput: true,
  locale: Portuguese,
  minDate: 'today',
};

const applyDateMask = (event: Event) => {
  const input = event.target as HTMLInputElement;
  let value = input.value.replace(/\D/g, '');
  
  if (value.length >= 2) {
    value = value.substring(0, 2) + '/' + value.substring(2);
  }
  if (value.length >= 5) {
    value = value.substring(0, 5) + '/' + value.substring(5, 9);
  }
  
  // Validar se a data é futura quando completa (dd/mm/yyyy)
  if (value.length === 10) {
    const [day, month, year] = value.split('/');
    const inputDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    if (inputDate < today) {
      showToastError('A data do próximo vencimento deve ser hoje ou uma data futura.');
      input.value = '';
      if (modal.value.form) {
        modal.value.form.next_due_date = '';
      }
      return;
    }
  }

  input.value = value;
  if (modal.value.form) {
    modal.value.form.next_due_date = value;
  }
};

// Estados
const accounts = ref<any[]>([]);
const creditCards = ref<any[]>([]);
const categories = ref<any[]>([]);

// Form padrão para reset
const getDefaultForm = (): {
  name: string;
  amount: number;
  frequency: string;
  day_of_month: number | null;
  start_date: string;
  next_due_date: string;
  account_id: string | null;
  credit_card_id: string | null;
  category_id: string | null;
  active: boolean;
} => ({
  name: '',
  amount: 0,
  frequency: 'monthly',
  day_of_month: null,
  start_date: '',
  next_due_date: '',
  account_id: null,
  credit_card_id: null,
  category_id: null,
  active: true
});

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  subscriptionId: null,
  form: getDefaultForm()
});

const deleteModal = ref({
  show: false,
  loading: false,
  subscription: null as any
});

const paymentMethod = ref('');

// Estados para dropdown de categoria
const showCategoryDropdown = ref(false);
const categorySearch = ref('');
const filteredCategories = ref<any[]>([]);

// Estados para dropdown de conta
const showAccountDropdown = ref(false);
const accountSearch = ref('');
const filteredAccounts = ref<any[]>([]);

// Estados para dropdown de cartão
const showCreditCardDropdown = ref(false);
const creditCardSearch = ref('');
const filteredCreditCards = ref<any[]>([]);

const updatePaymentMethod = () => {
  modal.value.form.account_id = null;
  modal.value.form.credit_card_id = null;
};

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
};

const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString('pt-BR');
};

const getFrequencyLabel = (frequency: string) => {
  const labels: Record<string, string> = {
    'monthly': 'mensal',
    'yearly': 'anual',
    'weekly': 'semanal'
  };
  return labels[frequency] || frequency;
};

// Funções auxiliares para modal
const resetModal = () => {
  modal.value = {
    show: false,
    loading: false,
    isEdit: false,
    subscriptionId: null,
    form: getDefaultForm()
  };
  paymentMethod.value = '';
  categorySearch.value = '';
  accountSearch.value = '';
  creditCardSearch.value = '';
  showCategoryDropdown.value = false;
  showAccountDropdown.value = false;
  showCreditCardDropdown.value = false;
};

const openCreateModal = () => {
  resetModal();
  modal.value.show = true;
};

const openEditModal = (subscription: any) => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    subscriptionId: subscription.id,
    form: {
      name: subscription.name,
      amount: subscription.amount,
      frequency: subscription.frequency,
      day_of_month: subscription.day_of_month ?? null,
      start_date: subscription.start_date ?? '',
      next_due_date: subscription.next_due_date,
      account_id: subscription.account_id,
      credit_card_id: subscription.credit_card_id,
      category_id: subscription.category_id,
      active: subscription.active
    }
  };
  
  // Definir método de pagamento
  if (subscription.account_id) {
    paymentMethod.value = 'account';
    const account = accounts.value.find(a => a.id === subscription.account_id);
    if (account) {
      accountSearch.value = account.name;
    }
  } else if (subscription.credit_card_id) {
    paymentMethod.value = 'credit_card';
    const card = creditCards.value.find(c => c.id === subscription.credit_card_id);
    if (card) {
      creditCardSearch.value = card.name;
    }
  }
  
  // Definir categoria
  const category = categories.value.find(c => c.id === subscription.category_id);
  if (category) {
    categorySearch.value = category.name;
  }
};

const closeModal = () => {
  if (route.path.includes('/edit') || route.path === '/subscriptions/new') router.push('/subscriptions');
  resetModal();
};

// Sincroniza criação (/subscriptions/new), detalhe (/subscriptions/:id) e
// edição (/subscriptions/:id/edit) com a URL.
watch(() => route.path, (newPath) => {
  transactionsModal.value.show = false;
  if (newPath === '/subscriptions/new') {
    openCreateModal();
    return;
  }
  const editMatch = newPath.match(/^\/subscriptions\/([^/]+)\/edit$/);
  const detailMatch = newPath.match(/^\/subscriptions\/([^/]+)$/);
  if (editMatch) {
    const sub = subscriptions.value.find(s => s.id === editMatch[1]);
    if (sub) openEditModal(sub);
  } else if (detailMatch) {
    modal.value.show = false;
    const sub = subscriptions.value.find(s => s.id === detailMatch[1]);
    if (sub) goToTransactions(sub);
  } else {
    modal.value.show = false;
  }
}, { immediate: true });

watch(subscriptions, () => {
  const editMatch = route.path.match(/^\/subscriptions\/([^/]+)\/edit$/);
  const detailMatch = route.path.match(/^\/subscriptions\/([^/]+)$/);
  if (editMatch && !modal.value.show) {
    const sub = subscriptions.value.find(s => s.id === editMatch[1]);
    if (sub) openEditModal(sub);
  } else if (detailMatch && !transactionsModal.value.show) {
    const sub = subscriptions.value.find(s => s.id === detailMatch[1]);
    if (sub) goToTransactions(sub);
  }
});

const saveSubscription = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;
  try {
    if (modal.value.isEdit) {
      const { error } = await supabase
        .from('subscriptions')
        .update(modal.value.form)
        .eq('id', modal.value.subscriptionId);

      if (error) throw error;
    } else {
      const formData: any = { ...modal.value.form };

      // Remover campos de data vazios
      if (!formData.next_due_date || formData.next_due_date === '') {
        delete formData.next_due_date;
      } else {
        // Converter data do formato brasileiro para ISO
        const [day, month, year] = formData.next_due_date.split('/');
        if (day && month && year) {
          formData.next_due_date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
          
          // Se frequência for mensal, definir day_of_month baseado na data
          if (formData.frequency === 'monthly') {
            formData.day_of_month = parseInt(day);
          } else {
            formData.day_of_month = null;
          }
        }
      }
      
      if (!formData.start_date || formData.start_date === '') {
        delete formData.start_date;
      }
      
      const dataToInsert = {
        ...formData,
        workspace_id: currentWorkspace.value.id
      };
      
      const { error } = await supabase
        .from('subscriptions')
        .insert(dataToInsert);

      if (error) throw error;
    }

    await fetchSubscriptions();
    closeModal();
  } catch (err: any) {
    console.error('Erro ao salvar assinatura:', err);
    showToastError('Erro ao salvar assinatura: ' + (err.message || 'Erro desconhecido'));
  } finally {
    modal.value.loading = false;
  }
};

const confirmDelete = (subscription: any) => {
  deleteModal.value = {
    show: true,
    loading: false,
    subscription
  };
};

const deleteFromDetail = () => {
  const subscription = transactionsModal.value.subscription;
  if (!subscription) return;
  router.push('/subscriptions');
  confirmDelete(subscription);
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.subscription = null;
};

const deleteSubscription = async () => {
  if (!deleteModal.value.subscription) return;

  deleteModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('subscriptions')
      .delete()
      .eq('id', deleteModal.value.subscription.id);

    if (error) throw error;

    await fetchSubscriptions();
    closeDeleteModal();
  } catch (err: any) {
    console.error('Erro ao excluir assinatura:', err);
    showToastError('Erro ao excluir assinatura: ' + (err.message || 'Erro desconhecido'));
  } finally {
    deleteModal.value.loading = false;
  }
};

const fetchSubscriptions = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('subscriptions')
      .select(`
        *,
        categories(name, icon_slug, color),
        accounts(name, institutions(name, logo_base64)),
        credit_cards(name, brand, institutions(name, logo_base64))
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    subscriptions.value = data || [];
  } catch (err) {
    console.error('Erro ao buscar assinaturas:', err);
  } finally {
    loading.value = false;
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
        archived,
        institutions (
          logo_base64
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name');

    if (error) throw error;
    accounts.value = data || [];
    filterAccounts();
  } catch (err) {
    console.error('Erro ao buscar contas:', err);
  }
};

const fetchCreditCards = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('credit_cards')
      .select('id, name, brand, archived')
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name');

    if (error) throw error;
    creditCards.value = data || [];
    filterCreditCards();
  } catch (err) {
    console.error('Erro ao buscar cartões:', err);
  }
};

const fetchCategories = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('categories')
      .select('id, name, icon_slug, color, parent_id')
      .or(`workspace_id.eq.${currentWorkspace.value.id},workspace_id.is.null`)
      .order('name');

    if (error) throw error;
    categories.value = data || [];
    
    // Organizar em árvore hierárquica como em /categories
    const buildFlatTree = (parentId: string | null = null): any[] => {
      const result: any[] = [];
      const children = (data || []).filter((cat: any) => cat.parent_id === parentId);

      for (const category of children) {
        result.push(category);
        result.push(...buildFlatTree(category.id));
      }

      return result;
    };
    
    filteredCategories.value = buildFlatTree();
  } catch (err) {
    console.error('Erro ao buscar categorias:', err);
  }
};

const filterCategories = () => {
  const search = categorySearch.value.toLowerCase();
  if (!search) {
    // Reorganizar em árvore quando não há busca
    const buildFlatTree = (parentId: string | null = null): any[] => {
      const result: any[] = [];
      const children = categories.value.filter((cat: any) => cat.parent_id === parentId);

      for (const category of children) {
        result.push(category);
        result.push(...buildFlatTree(category.id));
      }

      return result;
    };
    
    filteredCategories.value = buildFlatTree();
  } else {
    filteredCategories.value = categories.value.filter(cat => 
      cat.name.toLowerCase().includes(search)
    );
  }
};

const selectCategory = (category: any) => {
  if (category) {
    modal.value.form.category_id = category.id;
    categorySearch.value = category.name;
  } else {
    modal.value.form.category_id = null;
    categorySearch.value = '';
  }
  showCategoryDropdown.value = false;
};

const hideCategoryDropdown = () => {
  setTimeout(() => {
    showCategoryDropdown.value = false;
  }, 200);
};

const getSelectedCategory = () => {
  return categories.value.find(c => c.id === modal.value.form.category_id);
};

const getSelectedAccount = () => {
  return accounts.value.find(a => a.id === modal.value.form.account_id);
};

// Array de bandeiras (copiado de CreditCards.vue)
const brands = [
  { name: 'Visa', icon: 'fa-cc-visa' },
  { name: 'Mastercard', icon: 'fa-cc-mastercard' },
  { name: 'Elo', icon: 'fa-credit-card' },
  { name: 'American Express', icon: 'fa-cc-amex' },
  { name: 'Hipercard', icon: 'fa-credit-card' }
];

const getBrandIcon = (brandName: string) => {
  const brand = brands.find(b => b.name === brandName);
  return brand?.icon || 'fa-credit-card';
};

const getSelectedCreditCard = () => {
  return creditCards.value.find(c => c.id === modal.value.form.credit_card_id);
};

const filterAccounts = () => {
  const search = accountSearch.value.toLowerCase();
  // Esconde contas arquivadas, exceto a já selecionada na assinatura (edição).
  const visible = accounts.value.filter(acc => !acc.archived || acc.id === modal.value.form.account_id);
  filteredAccounts.value = search
    ? visible.filter(acc => acc.name.toLowerCase().includes(search))
    : visible;
};

const selectAccount = (account: any) => {
  if (account) {
    modal.value.form.account_id = account.id;
    accountSearch.value = account.name;
  } else {
    modal.value.form.account_id = null;
    accountSearch.value = '';
  }
  showAccountDropdown.value = false;
};

const hideAccountDropdown = () => {
  setTimeout(() => {
    showAccountDropdown.value = false;
  }, 200);
};

const filterCreditCards = () => {
  const search = creditCardSearch.value.toLowerCase();
  // Esconde cartões arquivados, exceto o já selecionado na assinatura (edição).
  const visible = creditCards.value.filter(card => !card.archived || card.id === modal.value.form.credit_card_id);
  filteredCreditCards.value = search
    ? visible.filter(card => card.name.toLowerCase().includes(search))
    : visible;
};

const selectCreditCard = (card: any) => {
  if (card) {
    modal.value.form.credit_card_id = card.id;
    creditCardSearch.value = card.name;
  } else {
    modal.value.form.credit_card_id = null;
    creditCardSearch.value = '';
  }
  showCreditCardDropdown.value = false;
};

const hideCreditCardDropdown = () => {
  setTimeout(() => {
    showCreditCardDropdown.value = false;
  }, 200);
};

onMounted(() => {
  if (currentWorkspace.value) {
    fetchSubscriptions();
    fetchAccounts();
    fetchCreditCards();
    fetchCategories();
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

/* Melhorar contraste das setas do Flatpickr */
:deep(.flatpickr-calendar .flatpickr-prev-month),
:deep(.flatpickr-calendar .flatpickr-next-month) {
  color: #ffffff !important;
  fill: #ffffff !important;
  opacity: 1 !important;
}

:deep(.flatpickr-calendar .flatpickr-prev-month svg),
:deep(.flatpickr-calendar .flatpickr-next-month svg) {
  fill: #ffffff !important;
  stroke: #ffffff !important;
}

:deep(.flatpickr-calendar .flatpickr-prev-month:hover),
:deep(.flatpickr-calendar .flatpickr-next-month:hover) {
  color: #e5e7eb !important;
  fill: #e5e7eb !important;
}
</style>

<style>
/* Melhorar contraste das setas do Flatpickr - CSS global */
.flatpickr-current-month .numInputWrapper span.arrowUp:after {
  border-bottom-color: #ffffff !important;
}

.flatpickr-current-month .numInputWrapper span.arrowDown:after {
  border-top-color: #ffffff !important;
}

.flatpickr-current-month .numInputWrapper span.arrowUp:hover:after {
  border-bottom-color: #e5e7eb !important;
}

.flatpickr-current-month .numInputWrapper span.arrowDown:hover:after {
  border-top-color: #e5e7eb !important;
}

/* Diminuir tamanho do Flatpickr com scale */
.flatpickr-calendar {
  transform: scale(0.8) !important;
  transform-origin: top left !important;
}

/* Estilizar datas desabilitadas */
.flatpickr-calendar .flatpickr-day.flatpickr-disabled {
  color: #d1d5db !important;
  cursor: not-allowed !important;
  opacity: 0.4 !important;
}

.flatpickr-calendar .flatpickr-day.flatpickr-disabled:hover {
  background-color: transparent !important;
  color: #d1d5db !important;
}
</style>
