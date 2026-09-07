<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    
    <div class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6">
      
      <!-- Header / Search -->
      <div class="mb-6 flex flex-col sm:flex-row gap-4 justify-between items-center">
        <div class="text-gray-500 dark:text-gray-400 text-sm font-medium">
          <span v-if="!loading">
            Exibindo {{ transactions.length }} {{ transactions.length === 1 ? 'transação' : 'transações' }}
          </span>
          <span v-else>Carregando...</span>
        </div>

        <div class="flex items-center gap-2 w-full sm:w-auto">
            <!-- Search -->
            <div class="relative w-full max-w-md">
            <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
                v-model="searchQuery"
                type="text"
                placeholder="Buscar por nome, conta ou categoria..."
                class="h-11 w-full pl-10 pr-10 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <button
                v-if="searchQuery"
                @click="searchQuery = ''"
                class="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
            </button>
            </div>

            <!-- Tag Filter -->
            <div class="relative">
                <button 
                    @click="isTagFilterOpen = !isTagFilterOpen"
                    class="h-11 flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                    :class="{ 'border-brand-500 ring-1 ring-brand-500': isTagFilterOpen || selectedTags.length > 0 }"
                >
                    <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"></path></svg>
                    <span>Tags</span>
                    <span v-if="selectedTags.length" class="bg-brand-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                        {{ selectedTags.length }}
                    </span>
                    <svg class="w-3 h-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>

                <!-- Dropdown -->
                <div 
                    v-if="isTagFilterOpen" 
                    class="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 p-2"
                >
                    <!-- Search inside Dropdown -->
                    <div class="relative mb-2">
                        <input 
                            v-model="tagSearchQuery"
                            type="text" 
                            placeholder="Buscar tags..."
                            class="w-full pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 focus:outline-none focus:border-brand-500"
                        />
                         <svg class="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                    </div>

                    <!-- Tag List -->
                    <div class="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
                         <div 
                            v-for="tag in tags.filter(t => t.name.toLowerCase().includes(tagSearchQuery.toLowerCase()))" 
                            :key="tag.id"
                            class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
                            @click="toggleTag(tag.id)"
                         >
                            <div 
                                class="w-4 h-4 rounded border flex items-center justify-center transition-colors"
                                :class="selectedTags.includes(tag.id) ? 'bg-brand-500 border-brand-500' : 'border-gray-300 dark:border-gray-600'"
                            >
                                <svg v-if="selectedTags.includes(tag.id)" class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                            </div>
                            <span 
                                class="px-1.5 py-0.5 rounded text-[10px] font-medium text-white"
                                :style="{ backgroundColor: tag.color || '#64748b' }"
                            >
                                #{{ tag.name }}
                            </span>
                         </div>
                         <div v-if="tags.length === 0" class="text-xs text-gray-400 text-center py-2">
                            Nenhuma tag encontrada
                         </div>
                    </div>

                    <!-- Clear Button -->
                    <div v-if="selectedTags.length > 0" class="mt-2 pt-2 border-t border-gray-100 dark:border-gray-700">
                        <button 
                            @click="selectedTags = []"
                            class="w-full text-xs text-brand-600 hover:text-brand-700 font-medium text-center"
                        >
                            Limpar Filtros
                        </button>
                    </div>
                </div>
                
                <!-- Overlay to close -->
                <div v-if="isTagFilterOpen" class="fixed inset-0 z-40" @click="isTagFilterOpen = false"></div>
            </div>

            <!-- Account/Credit Card Filter -->
            <AccountCardFilter v-model="accountCardFilter" />

            <!-- Clear All Filters (só aparece com algum filtro ativo) -->
            <button
              v-if="selectedTags.length > 0 || accountCardFilter.scope !== 'all' || searchQuery"
              @click="clearAllFilters"
              class="h-11 flex items-center px-3 text-sm text-gray-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition-colors whitespace-nowrap"
            >
              Limpar Filtros
            </button>
        </div>
      </div>

      <!-- Month Carousel -->
      <div class="mb-6">
        <MonthCarousel v-model="selectedMonth" full-width bordered />
      </div>

      <!-- Content -->
      <div v-if="loading" class="flex justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else-if="groupedTransactions.length === 0" class="text-center py-12 text-gray-500 dark:text-gray-400">
        <div class="mb-3">
          <svg class="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
             <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          </svg>
        </div>
        <p class="text-lg font-medium text-gray-900 dark:text-white">Nenhuma transação encontrada</p>
        <p class="text-sm mt-1">Nenhum registro encontrado para este mês ou filtro.</p>
      </div>

      <div v-else class="space-y-6">
        <div v-for="group in groupedTransactions" :key="group.date" class="space-y-3">
          <!-- Date Header -->
          <h3 class="text-xs font-bold text-gray-500 uppercase tracking-wider ml-1 flex items-center gap-2">
            <span>{{ formatDateHeader(group.date) }}</span>
            <span class="h-px flex-1 bg-gray-200 dark:bg-gray-800"></span>
          </h3>
          
          <!-- List -->
          <div class="bg-gray-50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800">
            <div 
              v-for="tx in group.items" 
              :key="tx.id"
              class="flex items-center justify-between p-4 hover:bg-white dark:hover:bg-white/[0.05] transition-colors border-b last:border-0 border-gray-100 dark:border-gray-800 group cursor-pointer first:rounded-t-xl last:rounded-b-xl"
              @click="openDetailsModal(tx)"
            >
              <!-- Left: Icon + Info -->
              <div class="flex items-center gap-4">
                <!-- Date Column -->
                <div class="flex flex-col items-center justify-center w-8 shrink-0">
                  <span class="text-sm font-bold text-gray-900 dark:text-gray-100 leading-none">
                    {{ getDay(tx.date) }}
                  </span>
                  <span class="text-[10px] uppercase font-medium text-gray-400 leading-none mt-0.5">
                    {{ getWeekday(tx.date) }}
                  </span>
                </div>

                <!-- Icon -->
                <div 
                  class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow-sm"
                  :style="getIconStyle(tx)"
                >
                   <VIcon v-if="tx.categories?.icon_slug" :name="tx.categories.icon_slug" class="w-5 h-5 text-white" />
                   <svg v-else-if="tx.type === 'transfer'" class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                   </svg>
                   <svg v-else class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                   </svg>
                </div>

                <div class="flex flex-col">
                  <div class="flex items-center gap-2">
                    <span class="font-semibold text-gray-900 dark:text-white line-clamp-1 group-hover:text-brand-500 transition-colors">
                      {{ tx.merchant_name || tx.description || 'Sem descrição' }}
                    </span>
                    <span 
                        v-if="tx.categories" 
                        class="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                    >
                        {{ tx.categories.name }}
                    </span>
                    <!-- Tags -->
                    <div v-if="tx.transaction_tags && tx.transaction_tags.length" class="flex items-center gap-1">
                      <span 
                        v-for="tagRel in tx.transaction_tags" 
                        :key="tagRel.tags.id"
                        class="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 text-white"
                        :style="{ backgroundColor: tagRel.tags.color || '#64748b' }"
                      >
                        #{{ tagRel.tags.name }}
                      </span>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                    <span class="flex items-center gap-1">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"></path></svg>
                        {{ tx.accounts?.name || 'Conta' }}
                    </span>
                    <span class="w-1 h-1 bg-gray-300 rounded-full"></span>
                    <span class="text-[10px] uppercase font-bold tracking-wider" :class="{
                        'text-emerald-600 dark:text-emerald-400': tx.type === 'income',
                        'text-red-600 dark:text-red-400': tx.type === 'expense',
                        'text-blue-600 dark:text-blue-400': tx.type === 'transfer'
                    }">
                        {{ tx.type === 'income' ? 'Receita' : tx.type === 'expense' ? 'Despesa' : `Transferência ${tx.amount < 0 ? ' (Saída)' : ' (Entrada)'}` }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Right: Amount & Actions -->
              <div class="flex items-center gap-3 ml-auto">
                <div class="flex flex-col items-end">
                    <span :class="['font-bold whitespace-nowrap text-sm sm:text-base', getAmountColor(tx)]">
                    {{ formatAmount(tx) }}
                    </span>
                    <span v-if="tx.fees && Number(tx.fees) > 0" class="text-[10px] text-gray-400">
                        (c/ taxas)
                    </span>
                </div>
                
                <div @click.stop>
                  <DropdownMenu
                    :menuItems="GetTransactionActions(tx)"
                    buttonClass="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                    menuClass="absolute right-0 z-40 w-44 p-2 space-y-1 bg-white border border-gray-200 top-full rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    
    </div>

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
          <!-- Nova Receita -->
          <button @click="openNewTransaction('income')" class="flex items-center gap-3 group mr-2">
            <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Nova Receita</span>
            <div class="w-10 h-10 bg-green-500 hover:bg-green-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
            </div>
          </button>

          <!-- Nova Despesa -->
          <button @click="openNewTransaction('expense')" class="flex items-center gap-3 group mr-2">
            <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Nova Despesa</span>
            <div class="w-10 h-10 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" /></svg>
            </div>
          </button>

          <!-- Nova Transferência -->
          <button @click="openNewTransaction('transfer')" class="flex items-center gap-3 group mr-2">
            <span class="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 px-3 py-1.5 rounded-lg shadow-md text-sm font-medium whitespace-nowrap">Nova Transferência</span>
            <div class="w-10 h-10 bg-blue-500 hover:bg-blue-600 text-white rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-110">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"></path></svg>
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

    <!-- Transaction Modal -->
    <Teleport to="body">
        <TransactionModal
            :is-open="showTransactionModal"
            :initial-type="transactionModalType"
            :transaction-to-edit="editingTransaction"
            :allowed-methods="['account']"
            @close="handleCloseTransactionModal"
            @save="handleTransactionSaved"
        />
    </Teleport>

    <!-- Details Modal (Standard Structure) -->
    <div
      v-if="isDetailsModalOpen"
      class="fixed inset-0 flex items-center justify-center overflow-y-auto z-[99999]"
    >
      <!-- Backdrop -->
      <div
        class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
        @click="isDetailsModalOpen = false"
      ></div>

      <!-- Modal Content -->
      <div class="relative w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-900 border border-gray-200 dark:border-gray-800 z-10" @click.stop>
            <!-- Close Button -->
            <button class="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" @click="isDetailsModalOpen = false">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
            </button>

            <!-- Header -->
            <div class="flex flex-col items-center mb-6 pt-2">
                <div 
                  class="w-16 h-16 rounded-full flex items-center justify-center shadow-sm mb-4"
                  :style="getIconStyle(selectedTransaction)"
                >
                   <VIcon v-if="selectedTransaction?.categories?.icon_slug" :name="selectedTransaction.categories.icon_slug" class="w-8 h-8 text-white" />
                   <svg v-else class="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                   </svg>
                </div>
                <!-- Category Name -->
                <h3 class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-1">
                  {{ selectedTransaction?.categories?.name || 'Sem categoria' }}
                </h3>
                <h2 class="text-2xl font-bold text-gray-900 dark:text-white text-center leading-tight mb-1">
                   {{ selectedTransaction?.merchant_name || selectedTransaction?.description || 'Sem descrição' }}
                </h2>
                <div class="text-3xl font-bold mt-2 text-center" :class="getAmountColor(selectedTransaction)">
                   {{ formatAmount(selectedTransaction) }}
                   <div v-if="selectedTransaction?.fees" class="text-xs text-red-500 font-medium mt-1">
                        + {{ new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(selectedTransaction.fees) }} de encargos
                    </div>
                </div>
            </div>

            <!-- Details List -->
            <div class="border-t border-gray-100 dark:border-gray-700 py-4 space-y-4 flex-1 overflow-y-auto custom-scrollbar">
                
                <!-- Section: Basic Info -->
                <div class="space-y-3">
                    <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Informações Gerais</h4>
                    
                    <div class="flex justify-between items-center">
                        <span class="text-sm text-gray-500">Data Efetiva</span>
                        <span class="text-sm font-medium text-gray-900 dark:text-white">
                            {{ formatDateHeader(selectedTransaction?.date || '') }}
                        </span>
                    </div>

                    <div class="flex justify-between items-center" v-if="selectedTransaction?.due_date">
                        <span class="text-sm text-gray-500">Vencimento</span>
                        <span class="text-sm font-medium text-gray-900 dark:text-white">
                            {{ formatDateHeader(selectedTransaction.due_date) }}
                        </span>
                    </div>

                    <div class="flex justify-between items-center">
                        <span class="text-sm text-gray-500">Efetivada</span>
                        <span 
                            class="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider"
                            :class="selectedTransaction?.done ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400'"
                        >
                            {{ selectedTransaction?.done ? 'Sim' : 'Não' }}
                        </span>
                    </div>

                    <div class="flex justify-between items-center" v-if="selectedTransaction?.merchant_name">
                        <span class="text-sm text-gray-500">Descrição</span>
                        <span class="text-sm font-medium text-gray-900 dark:text-white truncate max-w-[200px]">
                            {{ selectedTransaction.merchant_name }}
                        </span>
                    </div>

                    <div class="flex justify-between items-center" v-if="selectedTransaction?.receipt_url">
                        <span class="text-sm text-gray-500">Comprovante</span>
                        <button type="button" @click="viewReceipt(selectedTransaction.receipt_url)" class="text-sm font-medium text-brand-600 hover:text-brand-700 hover:underline">
                            Visualizar Recibo
                        </button>
                    </div>

                    <div class="flex justify-between items-center" v-if="selectedTransaction?.created_at">
                        <span class="text-sm text-gray-500">Criado em</span>
                        <span class="text-sm font-medium text-gray-900 dark:text-white">
                            {{ new Date(selectedTransaction.created_at).toLocaleDateString('pt-BR') }} 
                            <span class="text-xs text-gray-400">
                                {{ new Date(selectedTransaction.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }}
                            </span>
                        </span>
                    </div>
                </div>

                <!-- Section: Source (Account or Credit Card) -->
                <div class="space-y-3 pt-2">
                    <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Origem</h4>

                    <!-- Debit Account -->
                    <div class="flex justify-between items-center" v-if="selectedTransaction?.accounts">
                        <span class="text-sm text-gray-500">Conta</span>
                        <span class="text-sm font-medium text-gray-900 dark:text-white flex items-center gap-2">
                             <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"></path></svg>
                            {{ selectedTransaction.accounts.name }}
                        </span>
                    </div>

                    <!-- Credit Card -->
                    <div class="flex justify-between items-center" v-if="selectedTransaction?.credit_cards">
                        <span class="text-sm text-gray-500">Cartão de Crédito</span>
                        <div class="flex items-center gap-2">
                            <span class="text-sm font-medium text-gray-900 dark:text-white">
                                {{ selectedTransaction.credit_cards.name }}
                            </span>
                            <span v-if="selectedTransaction.credit_cards.last_4_digits" class="text-xs text-gray-400 font-mono bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">
                                •••• {{ selectedTransaction.credit_cards.last_4_digits }}
                            </span>
                        </div>
                    </div>

                    <!-- Invoice Info -->
                    <div class="flex justify-between items-center" v-if="selectedTransaction?.invoices">
                        <span class="text-sm text-gray-500">Fatura</span>
                        <span class="text-sm font-medium text-gray-900 dark:text-white capitalize">
                            {{ new Date(selectedTransaction.invoices.year, selectedTransaction.invoices.month - 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) }}
                        </span>
                    </div>
                </div>

                <!-- Section: Installments -->
                <div class="space-y-3 pt-2" v-if="selectedTransaction?.installment_number">
                    <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Parcelamento</h4>
                    <div class="flex justify-between items-center">
                        <span class="text-sm text-gray-500">Parcela</span>
                        <span class="text-sm font-medium text-gray-900 dark:text-white">
                            {{ selectedTransaction.installment_number }} de {{ selectedTransaction.installment_total || '?' }}
                        </span>
                    </div>
                </div>

                <!-- Section: AI & Metadata -->
                <div class="space-y-3 pt-2">
                    <h4 class="text-xs font-semibold text-gray-400 uppercase tracking-widest">Detalhes do Sistema</h4>
                    
                    <div class="flex justify-between items-center" v-if="selectedTransaction?.search_text">
                        <span class="text-sm text-gray-500">Identificação (IA)</span>
                        <span class="text-xs text-gray-600 dark:text-gray-400 italic truncate max-w-[200px]" :title="selectedTransaction.search_text">
                            "{{ selectedTransaction.search_text }}"
                        </span>
                    </div>
                    <div class="flex flex-col gap-1" v-if="selectedTransaction?.cato_comment">
                        <span class="text-sm text-gray-500">Comentário do Cato</span>
                        <div class="bg-gray-50 dark:bg-gray-800 p-2 rounded-lg text-sm text-gray-700 dark:text-gray-300 italic border-l-2 border-brand-500">
                            "{{ selectedTransaction.cato_comment }}"
                        </div>
                    </div>

                    <div class="flex flex-col gap-1" v-if="selectedTransaction?.notes">
                        <span class="text-sm text-gray-500">Observações</span>
                        <div class="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg text-sm text-gray-700 dark:text-gray-300">
                           {{ selectedTransaction.notes }}
                        </div>
                    </div>
                    
                     <div class="flex justify-between items-center" v-if="selectedTransaction?.subscription_id">
                        <span class="text-sm text-gray-500">Assinatura</span>
                        <span class="text-xs font-mono bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 px-2 py-1 rounded">
                            Recorrente
                        </span>
                    </div>

                    <div class="flex flex-col gap-1" v-if="selectedTransaction?.transaction_tags && selectedTransaction.transaction_tags.length">
                        <span class="text-sm text-gray-500">Tags</span>
                        <div class="flex flex-wrap gap-1">
                             <span 
                                v-for="tagRel in selectedTransaction.transaction_tags" 
                                :key="tagRel.tags.id"
                                class="px-2 py-0.5 rounded text-xs font-medium text-white shadow-sm"
                                :style="{ backgroundColor: tagRel.tags.color || '#64748b' }"
                            >
                                #{{ tagRel.tags.name }}
                            </span>
                        </div>
                    </div>





                </div>

            </div>

            <!-- Footer Actions -->
             <div class="mt-6 flex gap-3">
                <Button variant="outline" class="w-full justify-center" @click="handleEdit(selectedTransaction)">
                    <VIcon name="md-edit" class="mr-2 w-4 h-4" />
                    Editar
                </Button>
                 <Button variant="danger" class="w-full justify-center" @click="handleDelete(selectedTransaction)">
                    <VIcon name="md-delete" class="mr-2 w-4 h-4" />
                    Excluir
                </Button>
             </div>
         </div>
    </div>

    <!-- Modal de Exclusão -->
    <Teleport to="body">
      <div
        v-if="deleteModal.show"
        class="fixed inset-0 flex items-center justify-center overflow-y-auto z-[100002]"
      >
        <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" @click="closeDeleteModal"></div>
        <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
          <div class="flex items-center justify-between mb-4">
            <h3 class="text-lg font-semibold text-red-600 dark:text-red-400">Excluir Transação</h3>
            <button @click="closeDeleteModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
          <div class="mb-6">
            <p class="text-gray-700 dark:text-gray-300 mb-2">Tem certeza que deseja excluir a transação:</p>
            <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.transaction?.merchant_name || deleteModal.transaction?.description || 'Sem descrição' }}"</p>
            <p class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita.</p>
          </div>
          <div class="flex justify-end gap-3">
            <button
              @click="closeDeleteModal"
              class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
            >
              Cancelar
            </button>
            <button
              @click="confirmDeleteTransaction"
              :disabled="deleteModal.loading"
              class="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
            >
              {{ deleteModal.loading ? 'Excluindo...' : 'Excluir' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Alterar Valor (calculadora rápida) -->
    <Calculator
      :show="showValueCalculator"
      :initial-value="valueCalculatorTransaction ? Math.abs(Number(valueCalculatorTransaction.amount)) : 0"
      @close="closeValueCalculator"
      @confirm="confirmValueChange"
    />

    <!-- Despesa Cartão (converter transação de conta em despesa de cartão) -->
    <Teleport to="body">
      <div
        v-if="showCardExpenseModal"
        class="fixed inset-0 flex items-center justify-center overflow-y-auto z-[100002]"
      >
        <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" @click="closeCardExpenseModal"></div>
        <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
          <div class="flex items-center justify-between mb-4">
            <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Despesa Cartão</h3>
            <button @click="closeCardExpenseModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
          <div class="mb-6">
            <p class="text-sm text-gray-700 dark:text-gray-300 mb-3">Escolha o cartão que vai receber esta despesa. A transação sai da conta bancária e entra na fatura do cartão escolhido.</p>
            <select
              v-model="cardExpenseSelectedCardId"
              class="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            >
              <option value="" disabled>Selecione um cartão</option>
              <option v-for="card in creditCardsForPicker" :key="card.id" :value="card.id">
                {{ card.name }}{{ card.last_4_digits ? ` •••• ${card.last_4_digits}` : '' }}
              </option>
            </select>
            <p v-if="creditCardsForPicker.length === 0" class="text-xs text-gray-400 mt-2">Nenhum cartão cadastrado.</p>
          </div>
          <div class="flex justify-end gap-3">
            <button
              @click="closeCardExpenseModal"
              class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
            >
              Cancelar
            </button>
            <button
              @click="confirmCardExpense"
              :disabled="cardExpenseLoading || !cardExpenseSelectedCardId"
              class="px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-lg hover:bg-brand-700 disabled:opacity-50"
            >
              {{ cardExpenseLoading ? 'Convertendo...' : 'Converter' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from "vue";
import { useRoute } from "vue-router";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from "pinia";
import { useToast } from "@/composables/useToast";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import Button from '@/components/ui/Button.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import Calculator from '@/components/common/Calculator.vue';
import AccountCardFilter, { type AccountCardFilterValue } from '@/components/financial/AccountCardFilter.vue';
import vClickOutside from '@/components/common/v-click-outside.vue';

const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const toast = useToast();

// State
const loading = ref(false);
const transactions = ref<any[]>([]);
const searchQuery = ref('');
const selectedMonth = ref(new Date());

const isDetailsModalOpen = ref(false);
const selectedTransaction = ref<any>(null);

const showTransactionModal = ref(false);
const editingTransaction = ref<any>(null);
const showFabMenu = ref(false);
const fabTransactionType = ref<'income' | 'expense' | 'transfer' | null>(null);

// Exclusão
const deleteModal = ref<{ show: boolean; loading: boolean; transaction: any }>({ show: false, loading: false, transaction: null });

// Alterar valor (calculadora rápida)
const showValueCalculator = ref(false);
const valueCalculatorTransaction = ref<any>(null);

// Despesa Cartão (converter transação de conta em despesa de cartão)
const showCardExpenseModal = ref(false);
const cardExpenseTransaction = ref<any>(null);
const cardExpenseSelectedCardId = ref('');
const cardExpenseLoading = ref(false);
const creditCardsForPicker = ref<any[]>([]);

// Tag Filter State
const selectedTags = ref<string[]>([]);
const isTagFilterOpen = ref(false);
const initialAccountQuery = route.query.account as string | undefined;
const accountCardFilter = ref<AccountCardFilterValue>(
  initialAccountQuery ? { scope: 'account', id: initialAccountQuery }
  : { scope: 'all', id: null }
);
const tagSearchQuery = ref('');
const lastProcessedTag = ref<string | null>(null);

// Computed Logic
const tags = computed(() => {
    const uniqueTags = new Map();
    transactions.value.forEach(tx => {
        if (tx.transaction_tags) {
            tx.transaction_tags.forEach((tt: any) => {
                if (tt.tags && !uniqueTags.has(tt.tags.id)) {
                    uniqueTags.set(tt.tags.id, tt.tags);
                }
            });
        }
    });
    return Array.from(uniqueTags.values()).sort((a: any, b: any) => a.name.localeCompare(b.name));
});
const transactionType = computed(() => {
  const path = route.path;
  if (path.includes('/income')) return 'income';
  if (path.includes('/expense')) return 'expense';
  if (path.includes('/transfer')) return 'transfer';
  return 'all';
});

const transactionModalType = computed<'income' | 'expense' | 'transfer'>(() => {
  if (editingTransaction.value) return editingTransaction.value.type;
  if (fabTransactionType.value) return fabTransactionType.value;
  return transactionType.value === 'all' ? 'expense' : transactionType.value;
});

const currentPageTitle = computed(() => {
  switch (transactionType.value) {
    case 'income': return 'Receitas';
    case 'expense': return 'Despesas';
    case 'transfer': return 'Transferências';
    default: return 'Transações';
  }
});

// Grouping Logic
const groupedTransactions = computed(() => {
  let filtered = transactions.value;

  // Search filter
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase();
    filtered = filtered.filter(tx => 
      (tx.merchant_name && tx.merchant_name.toLowerCase().includes(q)) ||
      (tx.description && tx.description.toLowerCase().includes(q)) ||
      (tx.category?.name && tx.category.name.toLowerCase().includes(q)) ||
      (tx.accounts?.name && tx.accounts.name.toLowerCase().includes(q))
    );
  }

  // Tag filter (OR logic)
  if (selectedTags.value.length > 0) {
      filtered = filtered.filter(tx => {
          if (!tx.transaction_tags || !tx.transaction_tags.length) return false;
          // Check if any of the tx tags is in selectedTags
          return tx.transaction_tags.some((t: any) => selectedTags.value.includes(t.tags.id));
      });
  }

  // Group by Date
  const groups: Record<string, any[]> = {};
  
  filtered.forEach(tx => {
    // tx.date is ISO string (UTC). Convert to local YYYY-MM-DD for grouping.
    const d = new Date(tx.date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dateKey = `${year}-${month}-${day}`;
    if (!groups[dateKey]) {
      groups[dateKey] = [];
    }
    groups[dateKey].push(tx);
  });

  // Sort groups by date descending
  return Object.keys(groups)
    .sort((a, b) => b.localeCompare(a)) // Descending
    .map(date => ({
      date,
      items: groups[date] // Items inside are already sorted by fetch order (date desc)
    }));
});

// Formatting
const formatDateHeader = (dateStr: string) => {
  if (!dateStr) return '';
  
  let cleanDate = dateStr;

  // If ISO string (has T), convert to local date first
  if (dateStr.includes('T')) {
      const d = new Date(dateStr);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      cleanDate = `${year}-${month}-${day}`;
  }

  const date = new Date(cleanDate + 'T12:00:00'); // Force noon to avoid TZ issues
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';

  // Format: "Seg, 30 de Dezembro"
  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const day = date.getDate();
  const month = date.toLocaleDateString('pt-BR', { month: 'long' });
  
  // Capitalize weekday
  const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  
  return `${weekdayCap}, ${day} de ${month}`;
};

const getDay = (dateStr: string) => {
  return new Date(dateStr).getDate();
};

const getWeekday = (dateStr: string) => {
  // Return short weekday: "SEG", "TER"
  const d = new Date(dateStr);
  return d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').toUpperCase().slice(0,3);
};

const formatAmount = (tx: any) => {
    let value = Math.abs(Number(tx.amount));
    const fees = Number(tx.fees || 0);

    // Logic: "Price Final" = Amount +/- Fees
    if (tx.type === 'expense') {
        value += fees;
    } else if (tx.type === 'income') {
        value -= fees;
    }
    
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
};

const getAmountColor = (tx: any) => {
    if (tx.type === 'expense') return 'text-red-500';
    if (tx.type === 'income') return 'text-green-500';
    
    // Transfer logic
    if (tx.type === 'transfer') {
        return tx.amount < 0 ? 'text-red-500' : 'text-green-500';
    }
    
    return 'text-gray-500';
};

const getIconStyle = (tx: any) => {
    // If category color exists
    if (tx?.categories?.color) {
        return { backgroundColor: tx.categories.color };
    }
    // Defaults
    if(tx?.type === 'income') return { backgroundColor: '#10B981' }; // Green
    if(tx?.type === 'expense') return { backgroundColor: '#EF4444' }; // Red
    if(tx?.type === 'transfer') {
        return tx.amount < 0 ? { backgroundColor: 'rgb(245, 158, 11)' } : { backgroundColor: '#3B82F6' };
    }
    return { backgroundColor: '#9CA3AF' };
};

const GetTransactionActions = (tx: any) => [
  {
    label: 'Editar',
    icon: 'md-edit',
    onClick: () => handleEdit(tx)
  },
  {
    label: 'Duplicar',
    icon: 'md-contentcopy',
    onClick: () => handleDuplicate(tx)
  },
  {
    label: 'Alterar Valor',
    icon: 'md-attachmoney',
    onClick: () => handleChangeValue(tx)
  },
  // Só despesa de conta pode virar despesa de cartão — receita e
  // transferência não têm conversão pra cartão.
  ...(tx.type === 'expense' && tx.account_id ? [{
    label: 'Despesa Cartão',
    icon: 'md-creditcard',
    onClick: () => handleCardExpense(tx)
  }] : []),
  {
    label: 'Excluir',
    icon: 'md-delete',
    onClick: () => handleDelete(tx)
  }
];

const handleEdit = (tx: any) => {
  isDetailsModalOpen.value = false;
  editingTransaction.value = tx;
  showTransactionModal.value = true;
};

const handleDelete = (tx: any) => {
  isDetailsModalOpen.value = false;
  deleteModal.value = { show: true, loading: false, transaction: tx };
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
};

// Bucket "receipts" é privado — precisa de signed URL gerada na hora do
// clique, não dá pra usar o path guardado como href fixo.
const viewReceipt = async (path: string) => {
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 60);
  if (error || !data) {
    toast.error('Não foi possível abrir o recibo.');
    return;
  }
  window.open(data.signedUrl, '_blank');
};

const confirmDeleteTransaction = async () => {
  const tx = deleteModal.value.transaction;
  if (!tx) return;
  deleteModal.value.loading = true;
  try {
    const { error } = await supabase.from('transactions').delete().eq('id', tx.id);
    if (error) throw error;
    toast.success('Transação excluída com sucesso!');
    deleteModal.value.show = false;
    fetchTransactions();
  } catch (err: any) {
    const msg = err?.code === '23503'
      ? 'Não é possível excluir: esta transação está vinculada a outro registro (ex: saldo inicial de uma conta).'
      : (err?.message || 'Erro ao excluir transação.');
    toast.error(msg);
  } finally {
    deleteModal.value.loading = false;
  }
};

const handleChangeValue = (tx: any) => {
  isDetailsModalOpen.value = false;
  valueCalculatorTransaction.value = tx;
  showValueCalculator.value = true;
};

const closeValueCalculator = () => {
  showValueCalculator.value = false;
  valueCalculatorTransaction.value = null;
};

const confirmValueChange = async (value: number) => {
  const tx = valueCalculatorTransaction.value;
  if (!tx) return;
  try {
    const { error } = await supabase.from('transactions').update({ amount: value }).eq('id', tx.id);
    if (error) throw error;
    toast.success('Valor atualizado com sucesso!');
    showValueCalculator.value = false;
    valueCalculatorTransaction.value = null;
    fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao atualizar valor.');
  }
};

const handleDuplicate = async (tx: any) => {
  if (tx.type === 'transfer') {
    toast.warning('Duplicar transferências não é suportado.');
    return;
  }
  try {
    let invoiceId: string | null = null;
    if (tx.credit_card_id) {
      const { data, error: invErr } = await supabase.rpc('get_or_create_invoice_for_card', {
        p_card_id: tx.credit_card_id,
        p_date: tx.date
      });
      if (invErr) throw invErr;
      invoiceId = data;
    }
    const { error } = await supabase.from('transactions').insert({
      workspace_id: tx.workspace_id,
      account_id: tx.account_id,
      credit_card_id: tx.credit_card_id,
      category_id: tx.category_id,
      amount: tx.amount,
      type: tx.type,
      date: tx.date,
      merchant_name: tx.merchant_name,
      notes: tx.notes,
      fees: tx.fees || 0,
      invoice_id: invoiceId,
      done: false
    });
    if (error) throw error;
    toast.success('Transação duplicada com sucesso!');
    fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao duplicar transação.');
  }
};

const handleCardExpense = async (tx: any) => {
  if (tx.type !== 'expense' || !tx.account_id) {
    toast.warning('Só é possível converter despesas de conta bancária em despesa de cartão.');
    return;
  }
  isDetailsModalOpen.value = false;
  cardExpenseTransaction.value = tx;
  cardExpenseSelectedCardId.value = '';
  showCardExpenseModal.value = true;
  if (creditCardsForPicker.value.length === 0 && currentWorkspace.value) {
    const { data } = await supabase
      .from('credit_cards')
      .select('id, name, last_4_digits')
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('archived', false)
      .order('name', { ascending: true });
    creditCardsForPicker.value = data || [];
  }
};

const closeCardExpenseModal = () => {
  showCardExpenseModal.value = false;
  cardExpenseTransaction.value = null;
};

const confirmCardExpense = async () => {
  const tx = cardExpenseTransaction.value;
  if (!tx || !cardExpenseSelectedCardId.value) return;
  cardExpenseLoading.value = true;
  try {
    const { data: invoiceId, error: invErr } = await supabase.rpc('get_or_create_invoice_for_card', {
      p_card_id: cardExpenseSelectedCardId.value,
      p_date: tx.date
    });
    if (invErr) throw invErr;
    const { error } = await supabase
      .from('transactions')
      .update({ account_id: null, credit_card_id: cardExpenseSelectedCardId.value, invoice_id: invoiceId })
      .eq('id', tx.id);
    if (error) throw error;
    toast.success('Transação convertida para despesa de cartão!');
    showCardExpenseModal.value = false;
    cardExpenseTransaction.value = null;
    fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao converter para cartão.');
  } finally {
    cardExpenseLoading.value = false;
  }
};

const openDetailsModal = (tx: any) => {
    selectedTransaction.value = tx;
    isDetailsModalOpen.value = true;
};




const toggleTag = (tagId: string) => {
    if (selectedTags.value.includes(tagId)) {
        selectedTags.value = selectedTags.value.filter(id => id !== tagId);
    } else {
        selectedTags.value.push(tagId);
    }
};

const clearAllFilters = () => {
    selectedTags.value = [];
    accountCardFilter.value = { scope: 'all', id: null };
    searchQuery.value = '';
};

// Data Fetching
const fetchTransactions = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const year = selectedMonth.value.getFullYear();
    const month = selectedMonth.value.getMonth() + 1;
    
    // Start/End of month
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    // Last day calculus
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, '0')}-${lastDay} 23:59:59`;

    let query = supabase
      .from('transactions')
      .select(`
        *,
        categories (id, name, color, icon_slug),
        accounts (id, name),
        credit_cards (id, name, brand, last_4_digits),
        invoices (id, month, year, status),
        transaction_tags (
          tags (
            id,
            name,
            color
          )
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .gte('date', startDate)
      .lte('date', endDate)
      .order('date', { ascending: false });

    // Apply Type Filter
    if (transactionType.value !== 'all') {
      query = query.eq('type', transactionType.value);
    }

    // Cartão fica de fora dessas telas por enquanto (parte de cartão ainda
    // não pronta pra Receitas/Despesas/Transferências/Extrato) — só conta.
    query = query.is('credit_card_id', null);
    if (accountCardFilter.value.scope === 'account') {
      query = query.eq('account_id', accountCardFilter.value.id);
    }

    const { data, error } = await query;

    if (error) throw error;
    console.log('Transactions fetched:', data); // DEBUG: Check categories structure
    transactions.value = data || [];

  } catch (err) {
    console.error('Erro ao buscar transações:', err);
  } finally {
    loading.value = false;
  }
};

const toggleFabMenu = () => {
  showFabMenu.value = !showFabMenu.value;
};

const openNewTransaction = (type: 'income' | 'expense' | 'transfer') => {
  showFabMenu.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = type;
  showTransactionModal.value = true;
};

const handleCloseTransactionModal = () => {
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
};

const handleTransactionSaved = () => {
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
  fetchTransactions();
};

// Watches
watch([currentWorkspace, selectedMonth, transactionType, accountCardFilter], () => {
    fetchTransactions();
}, { immediate: true, deep: true });

// Reset filters when changing views (transaction type) — a menos que a
// navegação já traga um filtro de conta/cartão explícito na URL (ex: atalho
// "Receita"/"Despesa" no dropdown de ações de uma conta específica).
watch([transactionType, () => route.query.account], ([, accountQuery]) => {
    searchQuery.value = '';
    selectedTags.value = [];
    if (accountQuery) {
        accountCardFilter.value = { scope: 'account', id: accountQuery as string };
    } else {
        accountCardFilter.value = { scope: 'all', id: null };
    }
});

// Handle URL Tag Parameter
watch([() => route.query.tag, tags], ([newTagQuery, currentTags]) => {
    // Determine the string representation of the new query for comparison
    const newQueryStr = newTagQuery ? (Array.isArray(newTagQuery) ? newTagQuery.join(',') : String(newTagQuery)) : null;

    if (newTagQuery && currentTags.length) {
        // Prevent re-processing the same query if we already handled it (e.g. on month change)
        if (newQueryStr === lastProcessedTag.value) {
            return;
        }

        const tagNames = Array.isArray(newTagQuery) ? newTagQuery : [newTagQuery];
        const newSelectedIds: string[] = [];
        const missingTags: string[] = [];
        
        tagNames.forEach((name: any) => {
            if (typeof name === 'string') {
                const foundTag = currentTags.find(t => t.name.toLowerCase() === name.toLowerCase());
                if (foundTag) {
                    newSelectedIds.push(foundTag.id);
                } else {
                    missingTags.push(name);
                }
            }
        });

        if (missingTags.length > 0) {
            toast.warning(`As seguintes tags não foram encontradas: ${missingTags.join(', ')}`);
        }

        // Only update if different to avoid loops/reactivity issues
        if (newSelectedIds.length > 0 && JSON.stringify(newSelectedIds.sort()) !== JSON.stringify(selectedTags.value.sort())) {
            selectedTags.value = newSelectedIds;
            isTagFilterOpen.value = true;
        }
        
        // Mark as processed
        lastProcessedTag.value = newQueryStr;
    } else if (!newTagQuery) {
        // Reset processed tag if URL param is cleared
        lastProcessedTag.value = null;
    }
}, { immediate: true });

onMounted(() => {
    // Initial fetch handled by watch immediate
});
</script>
