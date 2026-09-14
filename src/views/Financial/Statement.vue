<template>
  <AdminLayout v-if="!props.embedded">
    <PageBreadcrumb :pageTitle="isCardStatement ? 'Extrato do Cartão' : 'Extrato'" />
    
    <PageCard bare>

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

            <!-- Category Filter -->
            <div class="relative">
                <button
                    @click="isCategoryFilterOpen = !isCategoryFilterOpen"
                    class="h-11 flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                    :class="{ 'border-brand-500 ring-1 ring-brand-500': isCategoryFilterOpen || selectedCategories.length > 0 }"
                >
                    <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>
                    <span>Categorias</span>
                    <span v-if="selectedCategories.length" class="bg-brand-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                        {{ selectedCategories.length }}
                    </span>
                    <svg class="w-3 h-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>

                <!-- Dropdown -->
                <div
                    v-if="isCategoryFilterOpen"
                    class="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 p-2"
                >
                    <!-- Search inside Dropdown -->
                    <div class="relative mb-2">
                        <input
                            v-model="categorySearchQuery"
                            type="text"
                            placeholder="Buscar categorias..."
                            class="w-full pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-500 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 focus:outline-none focus:border-brand-500"
                        />
                         <svg class="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                    </div>

                    <!-- Category List -->
                    <div class="max-h-48 overflow-y-auto space-y-1 custom-scrollbar">
                         <div
                            v-for="category in categoriesInView.filter(c => c.name.toLowerCase().includes(categorySearchQuery.toLowerCase()))"
                            :key="category.id"
                            class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
                            @click="toggleCategory(category.id)"
                         >
                            <div
                                class="w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0"
                                :class="selectedCategories.includes(category.id) ? 'bg-brand-500 border-brand-500' : 'border-gray-300 dark:border-gray-600'"
                            >
                                <svg v-if="selectedCategories.includes(category.id)" class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                            </div>
                            <div class="w-5 h-5 rounded flex items-center justify-center shrink-0" :style="{ backgroundColor: category.color || '#6b7280' }">
                                <VIcon :name="category.icon_slug || 'md-category'" class="w-3 h-3 text-white" />
                            </div>
                            <span class="text-gray-700 dark:text-gray-300 truncate">
                                {{ category.name }}
                            </span>
                         </div>
                         <div v-if="categoriesInView.length === 0" class="text-xs text-gray-400 text-center py-2">
                            Nenhuma categoria encontrada
                         </div>
                    </div>

                    <!-- Clear Button -->
                    <div v-if="selectedCategories.length > 0" class="mt-2 pt-2 border-t border-gray-100 dark:border-gray-700">
                        <button
                            @click="selectedCategories = []"
                            class="w-full text-xs text-brand-600 hover:text-brand-700 font-medium text-center"
                        >
                            Limpar Filtros
                        </button>
                    </div>
                </div>

                <!-- Overlay to close -->
                <div v-if="isCategoryFilterOpen" class="fixed inset-0 z-40" @click="isCategoryFilterOpen = false"></div>
            </div>

            <!-- Account/Credit Card Filter (não aparece no Extrato de um cartão específico) -->
            <AccountCardFilter v-if="!isCardStatement" v-model="accountCardFilter" />

            <!-- IA — menu único agrupando as ações de IA (categorizar/tag pendentes em lote), separado dos filtros acima -->
            <DropdownMenu
              v-if="hasOpenRouterKey !== false"
              buttonClass="h-11 flex items-center gap-1.5 px-3 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors whitespace-nowrap"
              menuClass="absolute right-0 z-40 w-56 p-2 space-y-1 bg-white border border-gray-200 top-full mt-2 rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
            >
              <template #icon>
                <svg class="w-4 h-4 text-brand-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                <span>IA</span>
                <svg class="w-3 h-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </template>
              <template #menu>
                <button
                  :disabled="categorizingPending"
                  @click="handleCategorizePending"
                  class="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-left text-gray-700 rounded-lg hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  <VIcon name="md-category" class="w-4 h-4 shrink-0 text-gray-400" />
                  {{ categorizingPending ? 'Categorizando...' : 'Categorizar pendentes' }}
                </button>
                <button
                  :disabled="suggestingTagsPending"
                  @click="handleSuggestTagsPending"
                  class="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-left text-gray-700 rounded-lg hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  <VIcon name="md-localoffer" class="w-4 h-4 shrink-0 text-gray-400" />
                  {{ suggestingTagsPending ? 'Sugerindo tags...' : 'Sugerir tags' }}
                </button>
              </template>
            </DropdownMenu>

            <!-- Clear All Filters (só aparece com algum filtro ativo) -->
            <button
              v-if="selectedTags.length > 0 || selectedCategories.length > 0 || accountCardFilter.scope !== 'all' || searchQuery"
              @click="clearAllFilters"
              class="h-11 flex items-center px-3 text-sm text-gray-500 dark:text-gray-400 hover:text-brand-600 dark:hover:text-brand-400 transition-colors whitespace-nowrap"
            >
              Limpar Filtros
            </button>

        </div>
      </div>

      <!-- Card do cartão de crédito — sem isso não dava pra saber qual cartão
           era essa fatura só olhando mês/ano. -->
      <div
        v-if="isCardStatement && currentCard"
        class="mb-4 relative bg-gradient-to-br from-gray-900 to-gray-800 rounded-2xl p-5 text-white shadow-lg"
      >
        <div class="flex items-center gap-4">
          <div class="w-12 h-12 shrink-0 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center overflow-hidden">
            <img
              v-if="currentCard.institutions?.logo_base64"
              :src="currentCard.institutions.logo_base64"
              alt=""
              class="w-full h-full rounded-xl object-cover"
            />
            <CardBrandIcon v-else :brand="currentCard.brand" class="w-8 h-8 text-white" />
          </div>
          <div class="min-w-0 flex-1">
            <h3 class="text-base font-bold text-white truncate">{{ currentCard.name }}</h3>
            <div class="flex items-center flex-wrap gap-2 mt-0.5 text-sm text-white/70">
              <span>{{ currentCardBrandLabel }}</span>
              <span v-if="currentCard.last_4_digits">•••• {{ currentCard.last_4_digits }}</span>
              <span
                v-if="cardInvoice"
                :class="['flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full', invoiceStatusClass]"
              >
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="invoiceStatusIcon" />
                </svg>
                {{ invoiceStatusText }}
              </span>
            </div>
          </div>
          <div class="flex gap-4 shrink-0">
            <div class="text-right">
              <p class="text-xs text-white/60 uppercase tracking-wider">Limite</p>
              <p class="text-sm font-semibold text-white">{{ formatCurrency(currentCard.limit_amount) }}</p>
            </div>
            <div class="text-right">
              <p class="text-xs text-white/60 uppercase tracking-wider">Disponível</p>
              <p class="text-sm font-semibold text-green-300">{{ formatCurrency(availableCardLimit) }}</p>
            </div>
          </div>
        </div>

        <!-- Ações da fatura — mesmas 3 ações do menu de Cartões, aplicadas na
             fatura em exibição aqui (não necessariamente a aberta). -->
        <div v-if="cardInvoice" class="flex flex-wrap gap-2 mt-4 pt-4 border-t border-white/10">
          <button
            @click="openRegisterPaymentModal"
            class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <VIcon name="fa-hand-holding-usd" class="w-3.5 h-3.5" />
            Realizar Pagamento
          </button>
          <button
            @click="openAdjustInvoiceModal"
            class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <VIcon name="fa-sync-alt" class="w-3.5 h-3.5" />
            Reajustar Fatura
          </button>
          <button
            @click="openParcelarFaturaModal"
            class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <VIcon name="fa-calculator" class="w-3.5 h-3.5" />
            Parcelar Fatura
          </button>
        </div>
      </div>

      <!-- Mês (conta) ou cabeçalho da fatura (cartão) -->
      <div v-if="isCardStatement" class="mb-6 px-2 py-2 bg-gray-50/50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800 flex items-center justify-between">
        <button
          @click="goToInvoiceOffset(-1)"
          class="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          title="Fatura anterior"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" /></svg>
        </button>
        <div class="text-center">
          <p class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Fatura</p>
          <p class="text-base font-semibold text-gray-900 dark:text-white">{{ invoiceLabel || 'Sem fatura neste período' }}</p>
          <button
            v-if="isViewingOtherInvoice"
            @click="goToCurrentInvoice"
            class="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            Voltar pra fatura atual
          </button>
        </div>
        <button
          @click="goToInvoiceOffset(1)"
          class="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          title="Próxima fatura"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>

      <!-- Content -->
      <LoadingSpinner v-if="loading" />

      <div v-else class="space-y-6">
        
        <!-- Previous Balance Row (só extrato de conta — fatura não carrega saldo anterior) -->
        <div v-if="!isCardStatement" class="px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800 flex justify-between items-center mb-4">
            <div class="flex items-center gap-2">
                <div class="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                    <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                </div>
                <span class="text-sm font-semibold text-gray-700 dark:text-gray-300">Saldo de meses anteriores</span>
            </div>
            <span class="text-base font-bold" :class="previousBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                {{ formatCurrency(previousBalance) }}
            </span>
        </div>

        <EmptyState
          v-if="groupedTransactions.length === 0"
          title="Nenhuma transação encontrada"
          :description="isCardStatement ? (cardInvoice ? 'Nenhuma transação nesta fatura.' : 'Não há fatura neste período.') : 'Nenhum registro encontrado para este período.'"
        />

        <div v-else v-for="group in groupedTransactions" :key="group.date" class="space-y-3">
          <!-- Date Header -->
          <h3 class="text-xs font-semibold text-gray-500 uppercase tracking-wider ml-1">
            {{ formatDateHeader(group.date) }}
          </h3>

          <!-- List -->
          <div class="bg-gray-50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800">
            <div
              v-for="tx in group.items"
              :key="tx.id"
              class="flex items-center justify-between p-4 hover:bg-white dark:hover:bg-white/[0.05] transition-colors border-b last:border-0 border-gray-100 dark:border-gray-800 cursor-pointer"
              @click="openDetails(tx)"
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
                  class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                  :style="getIconStyle(tx)"
                >
                   <VIcon v-if="tx.categories?.icon_slug" :name="tx.categories.icon_slug" class="w-5 h-5 text-white" />
                   <svg v-else-if="tx.type === 'transfer'" class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                   </svg>
                   <span v-else class="text-white text-xs font-bold">{{ tx.merchant_name?.[0] || '?' }}</span>
                </div>

                <div class="flex flex-col">
                  <div class="flex items-center gap-2">
                       <span class="font-medium text-gray-900 dark:text-white line-clamp-1">
                        {{ tx.merchant_name || tx.description || 'Sem descrição' }}
                      </span>
                      <span 
                        v-if="tx.categories" 
                        class="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                      >
                        {{ tx.categories.name }}
                      </span>
                      <!-- Tags List -->
                        <span
                        v-for="tagRel in tx.transaction_tags"
                        :key="tagRel.tags.id"
                        class="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 text-white"
                        :style="{ backgroundColor: tagRel.tags.color || '#64748b' }"
                        >
                        #{{ tagRel.tags.name }}
                        </span>
                  </div>
                  <div class="flex items-center gap-2 text-xs text-gray-500">
                    <span>{{ tx.accounts?.name || tx.credit_cards?.name || 'Conta' }}</span>
                    <span v-if="tx.installments" class="text-xs text-gray-400 ml-1">
                         ({{ tx.installment_number }}/{{ tx.installment_total }})
                    </span>
                    <span class="w-1 h-1 bg-gray-300 rounded-full"></span>
                    <span class="text-[10px] uppercase font-bold tracking-wider" :class="{
                        'text-emerald-600 dark:text-emerald-400': tx.type === 'income',
                        'text-red-600 dark:text-red-400': tx.type === 'expense',
                        'text-blue-600 dark:text-blue-400': tx.type === 'transfer'
                    }">
                        {{ tx.type === 'transfer' ? `Transferência ${tx.amount < 0 ? ' (Saída)' : ' (Entrada)'}` : displayLabel(tx) }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Right: Amount + Actions -->
              <div class="flex items-center gap-4 ml-auto">
                <div class="text-right">
                    <span :class="['font-semibold whitespace-nowrap', getAmountColor(tx)]">
                    {{ formatAmount(tx) }}
                    </span>
                    <div v-if="tx.status === 'pending'" class="text-[10px] text-amber-500 font-medium">
                        Pendente
                    </div>
                </div>

                  <div @click.stop>
                    <DropdownMenu
                      :menuItems="GetTransactionActions(tx)"
                      buttonClass="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 focus:outline-none"
                      menuClass="absolute right-0 z-40 w-44 p-2 space-y-1 bg-white border border-gray-200 top-full rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
                    />
                  </div>
              </div>
              </div>
             <!-- Daily Balance Row (só extrato de conta) -->
             <div v-if="!isCardStatement" class="px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] border-t border-gray-100 dark:border-gray-800 flex justify-between items-center">
                <span class="text-xs font-semibold text-gray-500 uppercase tracking-wider pl-2">Saldo</span>
                <span class="text-sm font-bold" :class="group.runningBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                    {{ formatCurrency(group.runningBalance) }}
                </span>
            </div>
            </div>
          </div>
        <!-- Total Balance Footer -->
        <div class="mt-6 p-6 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex justify-between items-center text-gray-900 dark:text-white">
            <span class="text-lg font-semibold">{{ isCardStatement ? 'Total da fatura' : 'Saldo Total' }}</span>
            <span
              class="text-2xl font-bold"
              :class="isCardStatement
                ? 'text-orange-600 dark:text-orange-400'
                : (totalBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')"
            >
                {{ formatCurrency(totalBalance) }}
            </span>
        </div>
      </div>

    </PageCard>

     <!-- Details Modal -->
      <!-- Details Modal -->
      <Teleport to="body">
        <div
            v-if="isDetailsModalOpen"
            class="fixed inset-0 flex items-center justify-center overflow-y-auto z-[99999]"
        >
            <!-- Backdrop -->
            <div
            class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm"
            @click="closeToList"
            ></div>

            <!-- Modal Content -->
            <div class="relative w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-900 border border-gray-200 dark:border-gray-800 z-10" @click.stop>
                <!-- Close Button -->
                <button class="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" @click="closeToList">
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
      </Teleport>

    <!-- Floating Action Menu (não aparece no Extrato de um cartão específico —
         criar transação de cartão fica pra outra hora) -->
    <div v-if="!isCardStatement" class="fixed bottom-6 right-6 flex flex-col items-end space-y-4 z-[99999]" v-click-outside="() => showFabMenu = false">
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

  </AdminLayout>
  <div v-else>
      <!-- Embedded Content (Just the list and filters, no Layout) -->


      <!-- Header / Search -->
      <div class="mb-6 flex flex-col sm:flex-row gap-4 justify-between items-center">
        <div class="text-gray-500 dark:text-gray-400 text-sm font-medium">
          <span v-if="!loading">
            Exibindo {{ transactions.length }} {{ transactions.length === 1 ? 'transação' : 'transações' }}
          </span>
          <span v-else>Carregando...</span>
        </div>

        <div class="flex items-center gap-2 w-full sm:w-auto">



        </div>
      </div>

       <!-- Mês (conta) ou cabeçalho da fatura (cartão) -->
      <div v-if="isCardStatement" class="mb-6 px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800">
        <p class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Fatura</p>
        <p class="text-base font-semibold text-gray-900 dark:text-white">{{ invoiceLabel || 'Sem fatura neste período' }}</p>
      </div>
      <div v-else class="mb-6">
        <MonthCarousel v-model="selectedMonth" full-width bordered />
      </div>

       <LoadingSpinner v-if="loading" />

      <div v-else class="space-y-6">
        <!-- Previous Balance Row (só extrato de conta) -->
        <div v-if="!isCardStatement" class="px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800 flex justify-between items-center mb-4">
            <div class="flex items-center gap-2">
                <div class="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                    <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                </div>
                <span class="text-sm font-semibold text-gray-700 dark:text-gray-300">Saldo de meses anteriores</span>
            </div>
            <span class="text-base font-bold" :class="previousBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                {{ formatCurrency(previousBalance) }}
            </span>
        </div>

        <EmptyState
          v-if="groupedTransactions.length === 0"
          title="Nenhuma transação encontrada"
          :description="isCardStatement ? (cardInvoice ? 'Nenhuma transação nesta fatura.' : 'Não há fatura neste período.') : 'Nenhum registro encontrado para este período.'"
        />

        <div v-else v-for="group in groupedTransactions" :key="group.date" class="space-y-3">
             <h3 class="text-xs font-semibold text-gray-500 uppercase tracking-wider ml-1">
                {{ formatDateHeader(group.date) }}
             </h3>
             <div class="bg-gray-50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800">
                <div
                v-for="tx in group.items"
                :key="tx.id"
                class="flex items-center justify-between p-4 hover:bg-white dark:hover:bg-white/[0.05] transition-colors border-b last:border-0 border-gray-100 dark:border-gray-800 cursor-pointer"
                @click="openDetails(tx)"
                >
                <!-- Simplified Item for embedded view (or same?) -->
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

                <div
                  class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                  :style="getIconStyle(tx)"
                >
                   <VIcon v-if="tx.categories?.icon_slug" :name="tx.categories.icon_slug" class="w-5 h-5 text-white" />
                   <svg v-else-if="tx.type === 'transfer'" class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                   </svg>
                   <span v-else class="text-white text-xs font-bold">{{ tx.merchant_name?.[0] || '?' }}</span>
                </div>

                <div class="flex flex-col">
                  <div class="flex items-center gap-2">
                       <span class="font-medium text-gray-900 dark:text-white line-clamp-1">
                        {{ tx.merchant_name || tx.description || 'Sem descrição' }}
                      </span>
                      <span 
                        v-if="tx.categories" 
                        class="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                      >
                        {{ tx.categories.name }}
                      </span>
                      <!-- Tags -->
                       <span
                        v-for="tagRel in tx.transaction_tags"
                        :key="tagRel.tags.id"
                        class="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 text-white"
                        :style="{ backgroundColor: tagRel.tags.color || '#64748b' }"
                        >
                        #{{ tagRel.tags.name }}
                        </span>
                  </div>
                  <div class="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                    <span>{{ tx.accounts?.name || tx.credit_cards?.name || 'Conta' }}</span>
                    <span class="w-1 h-1 bg-gray-300 rounded-full"></span>
                    <span class="text-[10px] uppercase font-bold tracking-wider" :class="{
                        'text-emerald-600 dark:text-emerald-400': tx.type === 'income',
                        'text-red-600 dark:text-red-400': tx.type === 'expense',
                        'text-blue-600 dark:text-blue-400': tx.type === 'transfer'
                    }">
                        {{ displayLabel(tx) }}
                    </span>
                  </div>
                </div>
              </div>

                <div class="flex items-center gap-4 ml-auto">
                  <div class="text-right">
                      <span :class="['font-semibold whitespace-nowrap', getAmountColor(tx)]">
                      {{ formatAmount(tx) }}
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
                 <!-- Daily Balance Row (só extrato de conta) -->
                 <div v-if="!isCardStatement" class="px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] border-t border-gray-100 dark:border-gray-700 flex justify-between items-center">
                    <span class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Saldo</span>
                    <span class="text-sm font-bold" :class="group.runningBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                        {{ formatCurrency(group.runningBalance) }}
                    </span>
                </div>
             </div>
          </div>
           <!-- Total Balance Footer -->
           <div class="mt-6 p-6 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex justify-between items-center text-gray-900 dark:text-white">
               <span class="text-lg font-semibold">{{ isCardStatement ? 'Total da fatura' : 'Saldo Total' }}</span>
               <span
                 class="text-2xl font-bold"
                 :class="isCardStatement
                   ? 'text-orange-600 dark:text-orange-400'
                   : (totalBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')"
               >
                   {{ formatCurrency(totalBalance) }}
               </span>
           </div>
      </div>
  </div>

  <!-- Modal de Edição/Criação -->
  <Teleport to="body">
    <CardTransactionModal
      v-if="isCardStatement"
      :is-open="showTransactionModal"
      :initial-type="editingTransaction?.type || cardTransactionType || 'expense'"
      :preset-credit-card-id="cardTransactionPresetId"
      :initial-amount="cardTransactionPrefilledAmount"
      :initial-description="cardTransactionPrefilledDescription"
      :transaction-to-edit="editingTransaction"
      @close="handleCloseTransactionModal"
      @save="handleTransactionSaved"
    />
    <TransactionModal
      v-else
      :is-open="showTransactionModal"
      :initial-type="editingTransaction?.type || fabTransactionType || 'expense'"
      :transaction-to-edit="editingTransaction"
      :allowed-methods="['account']"
      @close="handleCloseTransactionModal"
      @save="handleTransactionSaved"
    />
  </Teleport>

  <!-- Reajustar Fatura -->
  <BalanceAdjustmentModal
    :show="adjustInvoiceModal.show"
    title="Reajustar Fatura"
    :entity-name="currentCard?.name || ''"
    entity-subtitle="Fatura em exibição"
    :current-balance="cardInvoice?.total_amount || 0"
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
    :card="currentCard"
    :invoice="cardInvoice"
    @close="closeRegisterPaymentModal"
    @save="handleRegisterPaymentSaved"
    @parcelar="handleGoToParcelarFromPayment"
  />

  <!-- Parcelar Fatura -->
  <ParcelarFaturaModal
    :show="parcelarFaturaModal.show"
    :card="currentCard"
    :invoice="cardInvoice"
    @close="closeParcelarFaturaModal"
    @save="handleParcelarFaturaSaved"
  />

  <!-- Modal de Exclusão -->
  <ConfirmModal
    :show="deleteModal.show"
    title="Excluir Transação"
    :message="`Tem certeza que deseja excluir a transação: &quot;${deleteModal.transaction?.merchant_name || deleteModal.transaction?.description || 'Sem descrição'}&quot;`"
    :loading="deleteModal.loading"
    @cancel="closeDeleteModal"
    @confirm="confirmDeleteTransaction"
  />

  <!-- Alterar Valor (calculadora rápida) -->
  <Calculator
    :show="showValueCalculator"
    :initial-value="valueCalculatorTransaction ? Math.abs(Number(valueCalculatorTransaction.amount)) : 0"
    @close="closeValueCalculator"
    @confirm="confirmValueChange"
  />

  <!-- Despesa Cartão (converter transação de conta em despesa de cartão) -->
  <BaseModal :show="showCardExpenseModal" size="sm" title="Despesa Cartão" @close="closeCardExpenseModal">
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
        <Button variant="outline" size="sm" icon="cancel" :on-click="closeCardExpenseModal">Cancelar</Button>
        <Button variant="primary" size="sm" :disabled="cardExpenseLoading || !cardExpenseSelectedCardId" :on-click="confirmCardExpense">
          {{ cardExpenseLoading ? 'Convertendo...' : 'Converter' }}
        </Button>
      </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';

defineOptions({
  name: 'FinancialStatement'
});
import { useRoute, useRouter } from 'vue-router';
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from "pinia";
import { useToast } from "@/composables/useToast";
import { callEdgeFunction } from "@/composables/useEdgeFunction";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import Button from '@/components/ui/Button.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import BalanceAdjustmentModal, { type BalanceAdjustmentPayload } from '@/components/financial/BalanceAdjustmentModal.vue';
import RegisterInvoicePaymentModal from '@/components/financial/RegisterInvoicePaymentModal.vue';
import ParcelarFaturaModal from '@/components/financial/ParcelarFaturaModal.vue';
import CardBrandIcon from '@/components/financial/CardBrandIcon.vue';
import Calculator from '@/components/common/Calculator.vue';
import AccountCardFilter, { type AccountCardFilterValue } from '@/components/financial/AccountCardFilter.vue';
import vClickOutside from '@/components/common/v-click-outside.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';

const props = defineProps<{
    embedded?: boolean;
    accountId?: string;
    creditCardId?: string;
}>();

const route = useRoute();
const router = useRouter();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
const toast = useToast();

// Extrato de cartão só é acessível de dentro da tela de Cartões (botão "Ver
// extrato" em CreditCards.vue → rota /credit-cards/:id/statement) — não tem
// atalho no menu principal, diferente do Extrato de conta.
const isCardStatement = computed(() => (
  route.name === 'CreditCardStatement' ||
  route.name === 'CreditCardStatementDetail' ||
  route.name === 'CreditCardStatementEdit'
));

// Info do cartão exibida no topo do extrato — sem isso não dava pra saber
// qual cartão era só olhando a fatura (mês/ano).
const currentCard = ref<{
  id: string;
  name: string;
  brand: string | null;
  last_4_digits: string | null;
  color: string | null;
  limit_amount: number;
  closing_day: number;
  due_day: number;
  institutions: { name: string; logo_base64: string | null } | null;
} | null>(null);

// brand vem sem padronização de caixa (ex: 'mastercard', 'MASTERCARD') — exibe
// sempre em title case.
const currentCardBrandLabel = computed(() => {
  const brand = currentCard.value?.brand;
  if (!brand) return 'Cartão';
  return brand.trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
});

const fetchCurrentCard = async () => {
  if (!isCardStatement.value || !effectiveCreditCardId.value) {
    currentCard.value = null;
    return;
  }
  const { data } = await supabase
    .from('credit_cards')
    .select('id, name, brand, last_4_digits, color, limit_amount, closing_day, due_day, institutions (name, logo_base64)')
    .eq('id', effectiveCreditCardId.value)
    .maybeSingle();
  currentCard.value = data as any;
};

// Fatura ativa no extrato do cartão (resolvida por ?invoice= ou ?month=&year=).
const cardInvoice = ref<{
  id: string;
  month: number;
  year: number;
  total_amount: number;
  status: string;
  due_date: string | null;
} | null>(null);

const invoiceMonthNames = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const invoiceLabel = computed(() => {
  if (!cardInvoice.value) return null;
  return `${invoiceMonthNames[cardInvoice.value.month - 1]} ${cardInvoice.value.year}`;
});

// Pagamento de fatura é modelado como 2 transações ligadas (transfers):
// perna da conta (expense, account_id) + perna do cartão (income,
// credit_card_id+invoice_id, RegisterInvoicePaymentModal.vue/
// create_invoice_installment_plan). A perna do cartão já é type='income' —
// cor/soma seguem o tx.type normal, só o rótulo precisa distinguir de uma
// "Receita" genérica.
const isCardPaymentCredit = (tx: any) => tx.type === 'income' && !!tx.credit_card_id && typeof tx.merchant_name === 'string';
const displayLabel = (tx: any) => {
  if (isCardPaymentCredit(tx)) {
    if (tx.merchant_name.includes('Adiantamento')) return 'Adiantamento';
    if (tx.merchant_name.includes('Entrada')) return 'Entrada';
    if (tx.merchant_name.includes('Pagamento')) return 'Pagamento';
  }
  if (tx.type === 'income') return 'Receita';
  if (tx.type === 'expense') return 'Despesa';
  return 'Transferência';
};
const effectiveAccountId = computed(() => (isCardStatement.value ? undefined : props.accountId || route.params.id as string));
const effectiveCreditCardId = computed(() => props.creditCardId || (isCardStatement.value ? route.params.id as string : undefined));

// Id da transação pro modal de detalhe/edição via URL — nome de param
// diferente (txId) do :id usado acima pro cartão, pra não colidir.
const transactionIdParam = computed(() => route.params.txId as string | undefined);
const statementBasePath = computed(() => (
  isCardStatement.value ? `/credit-cards/${route.params.id}/statement` : '/transactions/statement'
));

// Troca a fatura exibida (mês anterior/seguinte) — navega por ?month=&year=
// (sem ?invoice=, que teria prioridade em resolveCardInvoice) pra deixar o
// resolvedor de fatura achar a fatura daquele mês (ou "Sem fatura" se não
// existir uma).
const goToInvoiceOffset = (offset: number) => {
  const baseMonth = cardInvoice.value?.month ?? (selectedMonth.value.getMonth() + 1);
  const baseYear = cardInvoice.value?.year ?? selectedMonth.value.getFullYear();
  const d = new Date(baseYear, baseMonth - 1 + offset, 1);
  const query: Record<string, any> = { ...route.query };
  delete query.invoice;
  query.month = String(d.getMonth() + 1);
  query.year = String(d.getFullYear());
  router.push({ path: statementBasePath.value, query });
};

// true quando ?month=/?year=/?invoice= aponta pra uma fatura diferente da
// atual (navegou via goToInvoiceOffset ou chegou por link antigo) — mostra
// o atalho "Voltar pra fatura atual".
// Compara com o mês/ano real de hoje (não só "tem query param") — um link
// com ?invoice= apontando pra fatura que já é a atual não deve mostrar o
// atalho "Voltar pra fatura atual".
const isViewingOtherInvoice = computed(() => {
  if (!cardInvoice.value) return false;
  const now = new Date();
  return cardInvoice.value.month !== now.getMonth() + 1 || cardInvoice.value.year !== now.getFullYear();
});

const goToCurrentInvoice = () => {
  const query: Record<string, any> = { ...route.query };
  delete query.invoice;
  delete query.month;
  delete query.year;
  router.push({ path: statementBasePath.value, query });
};

const invoiceStatusMeta: Record<string, { text: string; class: string; icon: string }> = {
  open: { text: 'Aberta', class: 'bg-blue-500/20 text-blue-300', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
  closed: { text: 'Fechada', class: 'bg-red-500/20 text-red-300', icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z' },
  paid: { text: 'Paga', class: 'bg-green-500/20 text-green-300', icon: 'M5 13l4 4L19 7' },
};
const invoiceStatusText = computed(() => invoiceStatusMeta[cardInvoice.value?.status ?? '']?.text ?? 'Aberta');
const invoiceStatusClass = computed(() => invoiceStatusMeta[cardInvoice.value?.status ?? '']?.class ?? 'bg-blue-500/20 text-blue-300');
const invoiceStatusIcon = computed(() => invoiceStatusMeta[cardInvoice.value?.status ?? '']?.icon ?? invoiceStatusMeta.open.icon);

// Limite menos o total da fatura sendo exibida (não necessariamente a fatura
// aberta agora — ao navegar pra uma fatura antiga/fechada mostra quanto dela
// consumiu o limite).
const availableCardLimit = computed(() => (
  (currentCard.value?.limit_amount || 0) - (cardInvoice.value?.total_amount || 0)
));

// State
const loading = ref(false);
const transactions = ref<any[]>([]);

// Vindo do calendário (?date=YYYY-MM-DD) — filtra o extrato pra só aquele
// dia em vez do mês inteiro. `dayFilter` fica fixo no valor da URL de
// entrada (não observa mudança de rota depois, igual initialAccountQuery).
// selectedMonth já nasce no mês certo pra não precisar de outro fetch.
const dayFilter = (route.query.date as string | undefined) || null;
const selectedMonth = ref(dayFilter ? new Date(dayFilter + 'T00:00:00') : new Date());

const isDetailsModalOpen = ref(false);
const selectedTransaction = ref<any>(null);

// Edição / criação
const showTransactionModal = ref(false);
const editingTransaction = ref<any>(null);
const showFabMenu = ref(false);
const fabTransactionType = ref<'income' | 'expense' | 'transfer' | null>(null);

// Prefill do CardTransactionModal quando "Reajustar Fatura" cai na opção
// manual (usuário mesmo lança o ajuste, já com cartão/valor/descrição
// preenchidos) — mesmo padrão de CreditCards.vue.
const cardTransactionType = ref<'expense' | 'income' | undefined>(undefined);
const cardTransactionPresetId = ref<string | undefined>(undefined);
const cardTransactionPrefilledAmount = ref<number | undefined>(undefined);
const cardTransactionPrefilledDescription = ref<string | undefined>(undefined);

// Reajustar Fatura / Registrar Pagamento / Parcelar Fatura — mesmas 3 ações
// do menu de Cartões, aplicadas na fatura em exibição aqui.
const adjustInvoiceModal = ref({ show: false });
const adjustInvoiceLoading = ref(false);
const registerPaymentModal = ref({ show: false });
const parcelarFaturaModal = ref({ show: false });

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

const searchQuery = ref('');

// Tag Filter State
const selectedTags = ref<string[]>([]);
const isTagFilterOpen = ref(false);
// Deep link vindo de Contas/Cartões (?account=<id> ou ?card=<id>) — ex:
// CreditCards.vue já navega com ?card= pra cá.
const initialAccountQuery = route.query.account as string | undefined;
const accountCardFilter = ref<AccountCardFilterValue>(
  initialAccountQuery
    ? { scope: 'account', id: initialAccountQuery }
    : { scope: 'all', id: null }
);
const tagSearchQuery = ref('');
const lastProcessedTag = ref<string | null>(null);

// Category Filter State
const selectedCategories = ref<string[]>([]);
const isCategoryFilterOpen = ref(false);
const categorySearchQuery = ref('');

// IA — categorizar/tag pendentes em lote
const categorizingPending = ref(false);
const suggestingTagsPending = ref(false);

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

const categoriesInView = computed(() => {
    const uniqueCategories = new Map();
    transactions.value.forEach(tx => {
        if (tx.categories && !uniqueCategories.has(tx.categories.id)) {
            uniqueCategories.set(tx.categories.id, tx.categories);
        }
    });
    return Array.from(uniqueCategories.values()).sort((a: any, b: any) => a.name.localeCompare(b.name));
});

// Filtering Logic
const filteredTransactions = computed(() => {
  let filtered = transactions.value;

  // Search filter
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase();
    filtered = filtered.filter(tx =>
      (tx.merchant_name && tx.merchant_name.toLowerCase().includes(q)) ||
      (tx.description && tx.description.toLowerCase().includes(q)) ||
      (tx.categories?.name && tx.categories.name.toLowerCase().includes(q)) ||
      (tx.accounts?.name && tx.accounts.name.toLowerCase().includes(q)) ||
      (tx.credit_cards?.name && tx.credit_cards.name.toLowerCase().includes(q))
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

  // Category filter (OR logic)
  if (selectedCategories.value.length > 0) {
      filtered = filtered.filter(tx => tx.categories && selectedCategories.value.includes(tx.categories.id));
  }

  return filtered;
});

const previousBalance = ref(0);

const fetchPreviousBalance = async () => {
    // Extrato de cartão lista a fatura isolada — não há saldo acumulado de
    // meses anteriores pra carregar.
    if (isCardStatement.value) {
      previousBalance.value = 0;
      return;
    }
    if (!currentWorkspace.value?.id) return;
    
    // Get the first day of the selected month
    const year = selectedMonth.value.getFullYear();
    const month = selectedMonth.value.getMonth();
    const firstDay = new Date(year, month, 1);
    
    // Adjust for timezone if needed, or send as ISO string (RPC expects timestamp with time zone)
    // Using simple ISO string of the date object should work as it represents that moment in time
    
    // effectiveAccountId/effectiveCreditCardId (rota/prop) têm prioridade —
    // nesse contexto já é uma conta ou cartão específico e o dropdown de
    // filtro nem aparece. Fora daí, usa o filtro de conta da página (cartão
    // fica de fora do Extrato normal por enquanto — sempre "accounts_only").
    const rpcParams: Record<string, unknown> = {
        p_workspace_id: currentWorkspace.value.id,
        p_date: firstDay.toISOString()
    };
    if (effectiveCreditCardId.value) {
        rpcParams.p_credit_card_id = effectiveCreditCardId.value;
    } else if (effectiveAccountId.value) {
        rpcParams.p_account_id = effectiveAccountId.value;
    } else if (accountCardFilter.value.scope === 'account') {
        rpcParams.p_account_id = accountCardFilter.value.id;
    } else {
        rpcParams.p_scope = 'accounts_only';
    }

    const { data, error } = await supabase.rpc('get_balance_before_date', rpcParams);
    
    if (error) {
        console.error('Error fetching previous balance:', error);
        return;
    }
    
    previousBalance.value = Number(data) || 0;
};

// Grouping Logic
const groupedTransactions = computed(() => {
  const groups: Record<string, any[]> = {};
  
  filteredTransactions.value.forEach(tx => {
      // Handle date grouping using local date components to avoid timezone shifts
      let dateKey = tx.date; 
      if (tx.date.includes('T')) {
          const d = new Date(tx.date);
          const year = d.getFullYear();
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          dateKey = `${year}-${month}-${day}`;
      }
      
      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      groups[dateKey].push(tx);
  });

  const sortedDates = Object.keys(groups).sort((a, b) => a.localeCompare(b));
  
  // Initialize running total with previous balance
  let runningTotal = previousBalance.value;

  return sortedDates.map(date => {
      const items = groups[date];
      const dailyTotal = items.reduce((acc, tx) => {
          let amount = Number(tx.amount);
          const fees = Number(tx.fees || 0);

          if (tx.type === 'expense') {
              amount = -(Math.abs(amount) + fees);
          } else if (tx.type === 'income') {
              amount = Math.abs(amount) - fees;
          }
          // Transfers allow native sign (no fee adjustment)
          return acc + amount;
      }, 0);

      runningTotal += dailyTotal;

      return {
          date,
          items,
          dailyTotal,
          runningBalance: runningTotal
      };
  });
});

const totalBalance = computed(() => {
    // Extrato de cartão: espelha invoices.total_amount (mesmo número do cartão).
    if (isCardStatement.value) {
      return Number(cardInvoice.value?.total_amount) || 0;
    }

    // If no transactions, just return previous balance
    if (filteredTransactions.value.length === 0) return previousBalance.value;
    
    // Otherwise, sum filtered transactions + previous balance
    const currentPeriodTotal = filteredTransactions.value.reduce((acc, tx) => {
        let amount = Number(tx.amount);
        const fees = Number(tx.fees || 0);

        if (tx.type === 'expense') {
             amount = -(Math.abs(amount) + fees);
        } else if (tx.type === 'income') {
             amount = Math.abs(amount) - fees;
        }
        return acc + amount;
    }, 0);
    
    return previousBalance.value + currentPeriodTotal;
});



const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL'
    }).format(value);
};

// Helpers
const formatDateHeader = (dateStr: string) => {
  if (!dateStr) return '';
  
  let cleanDate = dateStr;
  
  // Ensure we are working with YYYY-MM-DD
  if (dateStr.includes('T')) {
      cleanDate = dateStr.split('T')[0];
  }

  // Construct date as Noon Local time to ensure no day shift
  const date = new Date(cleanDate + 'T12:00:00');
  
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  if (date.toDateString() === tomorrow.toDateString()) return 'Amanhã';

  return date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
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

  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value);
};

const getAmountColor = (tx: any) => {
  if (tx.type === 'income') return 'text-emerald-600 dark:text-emerald-400';
  if (tx.type === 'expense') return 'text-red-600 dark:text-red-400';
  if (tx.type === 'transfer') {
      return tx.amount < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400';
  }
  return 'text-gray-900 dark:text-white';
};

const getDay = (dateStr: string) => {
  if (!dateStr) return '';
  // Safe parsing for YYYY-MM-DD
  if (dateStr.includes('T')) {
      return new Date(dateStr).getDate();
  }
  return dateStr.split('-')[2];
};

const getWeekday = (dateStr: string) => {
  if (!dateStr) return '';
  let cleanDate = dateStr;
  if (dateStr.includes('T')) {
      cleanDate = dateStr.split('T')[0];
  }
  // Force noon to avoid TZ issues
  const d = new Date(cleanDate + 'T12:00:00');
  return d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').toUpperCase().slice(0,3);
};

const getIconStyle = (tx: any) => {
    if (tx.categories?.color) {
        return { backgroundColor: tx.categories.color };
    }
  if (tx.type === 'income') return { backgroundColor: '#d1fae5', color: '#059669' }; // emerald-100, emerald-600
  if (tx.type === 'expense') return { backgroundColor: '#fee2e2', color: '#dc2626' }; // red-100, red-600
  if (tx.type === 'transfer') {
      return tx.amount < 0 ? { backgroundColor: 'rgb(245, 158, 11)', color: '#ffffff' } : { backgroundColor: '#3b82f6', color: '#ffffff' };
  }
  return { backgroundColor: '#f3f4f6', color: '#4b5563' }; // gray-100, gray-600
};

const openDetails = (tx: any) => {
    // Embutido (ex: dentro de outra tela) não tem rota própria — mantém o
    // comportamento antigo, sem navegar.
    if (props.embedded) {
        selectedTransaction.value = tx;
        isDetailsModalOpen.value = true;
        return;
    }
    router.push({ path: `${statementBasePath.value}/${tx.id}`, query: route.query });
};

// Fecha o modal de detalhe voltando a URL pra lista (sem :txId) — só navega
// se a rota atual realmente tem o :txId (evita push redundante quando a
// origem foi o FAB "Nova Transação", que nunca muda a rota).
const closeToList = () => {
    if (props.embedded) {
        isDetailsModalOpen.value = false;
        return;
    }
    if (transactionIdParam.value) router.push({ path: statementBasePath.value, query: route.query });
};

const toggleTag = (tagId: string) => {
    if (selectedTags.value.includes(tagId)) {
        selectedTags.value = selectedTags.value.filter(id => id !== tagId);
    } else {
        selectedTags.value.push(tagId);
    }
};

const toggleCategory = (categoryId: string) => {
    if (selectedCategories.value.includes(categoryId)) {
        selectedCategories.value = selectedCategories.value.filter(id => id !== categoryId);
    } else {
        selectedCategories.value.push(categoryId);
    }
};

const clearAllFilters = () => {
    selectedTags.value = [];
    selectedCategories.value = [];
    accountCardFilter.value = { scope: 'all', id: null };
    searchQuery.value = '';
};

const handleCategorizePending = async () => {
  if (!currentWorkspace.value) return;
  categorizingPending.value = true;
  try {
    const r = await callEdgeFunction<{ processed: number; categorized: number; remaining: number }>(
      'categorize-pending-transactions',
      { workspaceId: currentWorkspace.value.id },
    );
    toast.success(`${r.categorized} de ${r.processed} transações categorizadas por IA.${r.remaining ? ` ${r.remaining} ainda pendentes.` : ''}`);
    await fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao categorizar pendentes.');
  } finally {
    categorizingPending.value = false;
  }
};

const handleSuggestTagsPending = async () => {
  if (!currentWorkspace.value) return;
  suggestingTagsPending.value = true;
  try {
    const r = await callEdgeFunction<{ processed: number; tagged: number; remaining: number }>(
      'suggest-tags-pending-transactions',
      { workspaceId: currentWorkspace.value.id },
    );
    toast.success(`${r.tagged} de ${r.processed} transações receberam tags por IA.${r.remaining ? ` ${r.remaining} ainda pendentes.` : ''}`);
    await fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao sugerir tags.');
  } finally {
    suggestingTagsPending.value = false;
  }
};

const handleEdit = (tx: any) => {
  if (props.embedded) {
    isDetailsModalOpen.value = false;
    editingTransaction.value = tx;
    showTransactionModal.value = true;
    return;
  }
  router.push({ path: `${statementBasePath.value}/${tx.id}/edit`, query: route.query });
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

const resetCardTransactionPrefill = () => {
  cardTransactionType.value = undefined;
  cardTransactionPresetId.value = undefined;
  cardTransactionPrefilledAmount.value = undefined;
  cardTransactionPrefilledDescription.value = undefined;
};

const handleCloseTransactionModal = () => {
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
  resetCardTransactionPrefill();
  closeToList();
};

const handleTransactionSaved = () => {
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
  resetCardTransactionPrefill();
  closeToList();
  fetchTransactions();
};

// Reajustar Fatura
const openAdjustInvoiceModal = () => {
  if (!currentCard.value || !cardInvoice.value) {
    toast.error('Não há fatura pra reajustar nessa visualização.');
    return;
  }
  adjustInvoiceModal.value = { show: true };
};

const closeAdjustInvoiceModal = () => {
  adjustInvoiceModal.value = { show: false };
};

const handleAdjustInvoiceSave = async ({ option, newBalance, diff }: BalanceAdjustmentPayload) => {
  const card = currentCard.value;
  const invoice = cardInvoice.value;
  if (!card || !invoice) {
    closeAdjustInvoiceModal();
    return;
  }

  if (option === 'manual') {
    cardTransactionPresetId.value = card.id;
    cardTransactionPrefilledAmount.value = Math.abs(diff);
    cardTransactionPrefilledDescription.value = 'Ajuste de Fatura';
    cardTransactionType.value = diff >= 0 ? 'expense' : 'income';
    showTransactionModal.value = true;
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
      const adjustType = diff >= 0 ? 'expense' : 'income';
      const { data: adjustCategory } = await supabase
        .from('categories')
        .select('id')
        .is('workspace_id', null)
        .eq('type', adjustType)
        .eq('name', 'Ajuste de Saldo')
        .maybeSingle();
      const { error: insErr } = await supabase.from('transactions').insert({
        workspace_id: currentWorkspace.value!.id,
        credit_card_id: card.id,
        invoice_id: invoice.id,
        amount: Math.abs(diff),
        type: adjustType,
        category_id: adjustCategory?.id || null,
        merchant_name: 'Ajuste de Fatura',
        date: new Date().toISOString(),
        done: true,
      });
      if (insErr) throw insErr;
      const { error: updErr } = await supabase
        .from('invoices')
        .update({ total_amount: newBalance })
        .eq('id', invoice.id);
      if (updErr) throw updErr;
    }
    toast.success('Fatura reajustada com sucesso!');
    closeAdjustInvoiceModal();
    await resolveCardInvoice();
    await fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao reajustar fatura.');
  } finally {
    adjustInvoiceLoading.value = false;
  }
};

// Registrar Pagamento
const openRegisterPaymentModal = () => {
  if (!currentCard.value || !cardInvoice.value) {
    toast.error('Não há fatura pra registrar pagamento nessa visualização.');
    return;
  }
  registerPaymentModal.value = { show: true };
};

const closeRegisterPaymentModal = () => {
  registerPaymentModal.value = { show: false };
};

const handleRegisterPaymentSaved = async () => {
  closeRegisterPaymentModal();
  await resolveCardInvoice();
  await fetchTransactions();
};

const handleGoToParcelarFromPayment = () => {
  closeRegisterPaymentModal();
  openParcelarFaturaModal();
};

// Parcelar Fatura
const openParcelarFaturaModal = () => {
  if (!currentCard.value || !cardInvoice.value) {
    toast.error('Não há fatura pra parcelar nessa visualização.');
    return;
  }
  parcelarFaturaModal.value = { show: true };
};

const closeParcelarFaturaModal = () => {
  parcelarFaturaModal.value = { show: false };
};

const handleParcelarFaturaSaved = async () => {
  closeParcelarFaturaModal();
  await resolveCardInvoice();
  await fetchTransactions();
};

const handleDelete = (tx: any) => {
  closeToList();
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

    // total_amount da fatura não é recalculado por trigger nenhum — cada
    // lugar que grava/apaga transação é responsável por ajustar manualmente
    // (mesmo padrão do delete_transaction do Cato, cato-core.ts). Faltava
    // aqui: apagar transação de cartão pelo extrato deixava a fatura com o
    // valor antigo.
    if (tx.invoice_id) {
      const signedAmount = tx.type === 'expense' ? -Number(tx.amount) : Number(tx.amount);
      const { data: inv } = await supabase.from('invoices').select('total_amount').eq('id', tx.invoice_id).single();
      if (inv) await supabase.from('invoices').update({ total_amount: Number(inv.total_amount) + signedAmount }).eq('id', tx.invoice_id);
    }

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

const handleChangeValue = (tx: any) => {
  closeToList();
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
    // Transferência guarda sinal (origem negativa/destino positiva) — o
    // calculator só devolve magnitude, então preserva o sinal que a
    // transação já tinha (senão inverte origem/destino sem querer).
    const amount = tx.type === 'transfer' ? Math.abs(value) * Math.sign(tx.amount || 1) : value;
    const { error } = await supabase.from('transactions').update({ amount }).eq('id', tx.id);
    if (error) throw error;
    toast.success('Valor atualizado com sucesso!');
    showValueCalculator.value = false;
    valueCalculatorTransaction.value = null;
    fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao atualizar valor.');
  }
};

const handleCardExpense = async (tx: any) => {
  if (tx.type !== 'expense' || !tx.account_id) {
    toast.warning('Só é possível converter despesas de conta bancária em despesa de cartão.');
    return;
  }
  closeToList();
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

// Data Fetching
const resolveCardInvoice = async () => {
  cardInvoice.value = null;
  if (!isCardStatement.value || !currentWorkspace.value || !effectiveCreditCardId.value) return;

  const invoiceId = typeof route.query.invoice === 'string' ? route.query.invoice : null;
  if (invoiceId) {
    const { data, error } = await supabase
      .from('invoices')
      .select('id, month, year, total_amount, status, due_date')
      .eq('id', invoiceId)
      .eq('credit_card_id', effectiveCreditCardId.value)
      .eq('workspace_id', currentWorkspace.value.id)
      .maybeSingle();
    if (error) {
      console.error('Error fetching invoice by id:', error);
      return;
    }
    cardInvoice.value = data;
    return;
  }

  const month = Number(route.query.month) || (selectedMonth.value.getMonth() + 1);
  const year = Number(route.query.year) || selectedMonth.value.getFullYear();
  const { data, error } = await supabase
    .from('invoices')
    .select('id, month, year, total_amount, status, due_date')
    .eq('credit_card_id', effectiveCreditCardId.value)
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('month', month)
    .eq('year', year)
    .maybeSingle();
  if (error) {
    console.error('Error fetching invoice by month:', error);
    return;
  }
  cardInvoice.value = data;
};

const fetchTransactions = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  
  // Calculate start/end using Local Time components to ensure we get the full local month
  const year = selectedMonth.value.getFullYear();
  const month = selectedMonth.value.getMonth(); // 0-indexed
  
  // dayFilter (vindo do calendário, ?date=YYYY-MM-DD) estreita o range pro
  // próprio dia em vez do mês inteiro — startOfMonth/endOfMonth são os
  // limites de fato usados na query abaixo (via toISOString()).
  const startOfMonth = dayFilter ? new Date(dayFilter + 'T00:00:00') : new Date(year, month, 1);
  const endOfMonth = dayFilter ? new Date(dayFilter + 'T23:59:59') : new Date(year, month + 1, 0);

  try {
    if (isCardStatement.value) {
      await resolveCardInvoice();
      if (!cardInvoice.value?.id) {
        transactions.value = [];
        return;
      }
    }

    let query = supabase
      .from('transactions')
      .select(`
        *,
        categories (id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (id, name),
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
      .order('date', { ascending: false });

    if (effectiveCreditCardId.value) {
      // Extrato do Cartão: só transações da fatura resolvida (não o mês civil).
      query = query
        .eq('credit_card_id', effectiveCreditCardId.value)
        .eq('invoice_id', cardInvoice.value!.id);
    } else {
      // Extrato normal (menu principal) — cartão fica de fora por enquanto.
      query = query
        .is('credit_card_id', null)
        .gte('date', startOfMonth.toISOString())
        .lte('date', endOfMonth.toISOString());
      if (effectiveAccountId.value) {
        query = query.eq('account_id', effectiveAccountId.value);
      } else if (accountCardFilter.value.scope === 'account') {
        query = query.eq('account_id', accountCardFilter.value.id);
      }
    }

    const { data, error } = await query;

    if (error) throw error;
    transactions.value = data || [];
  } catch (error) {
    console.error('Error fetching transactions:', error);
  } finally {
    loading.value = false;
  }
};

// Watches
watch(
  [currentWorkspace, selectedMonth, effectiveAccountId, effectiveCreditCardId, accountCardFilter, () => route.query.invoice, () => route.query.month, () => route.query.year],
  () => {
    fetchCurrentCard();
    fetchPreviousBalance();
    fetchTransactions();
  },
  { immediate: true, deep: true }
);

// Sincroniza os modais de detalhe/edição com a URL (:txId e :txId/edit) —
// permite compartilhar link direto pra uma transação e faz o botão voltar do
// navegador fechar o modal em vez de sair da página. Não se aplica a
// instâncias embutidas (sem rota própria). Só abre se a transação já
// estiver na lista carregada (mês/fatura atual); um link direto pra uma
// transação fora do período aberto não abre sozinho (limitação conhecida).
const syncModalsWithRoute = () => {
  if (props.embedded) return;
  const id = transactionIdParam.value;
  if (!id) {
    isDetailsModalOpen.value = false;
    if (!fabTransactionType.value) {
      showTransactionModal.value = false;
      editingTransaction.value = null;
    }
    return;
  }
  const tx = transactions.value.find((t: any) => t.id === id);
  if (!tx) return;
  if (route.path.endsWith('/edit')) {
    isDetailsModalOpen.value = false;
    selectedTransaction.value = null;
    editingTransaction.value = tx;
    showTransactionModal.value = true;
  } else {
    selectedTransaction.value = tx;
    isDetailsModalOpen.value = true;
    showTransactionModal.value = false;
  }
};
watch(transactions, syncModalsWithRoute);
watch(() => [transactionIdParam.value, route.path], syncModalsWithRoute, { immediate: true });

// Reaplica o filtro de conta/cartão a partir da URL a cada navegação (ex:
// clicar em "Extrato" pelo menu não deve manter o filtro da visita anterior;
// já um link com ?account=/?card= — como o atalho no dropdown de uma conta —
// deve abrir já filtrado).
watch([() => route.query.account], ([accountQuery]) => {
    selectedTags.value = [];
    if (accountQuery) {
        accountCardFilter.value = { scope: 'account', id: accountQuery as string };
    } else {
        accountCardFilter.value = { scope: 'all', id: null };
    }
});

// Handle URL Tag Parameter
watch([() => route.query.tag, tags], ([newTagQuery, currentTags]) => {
    const newQueryStr = newTagQuery ? (Array.isArray(newTagQuery) ? newTagQuery.join(',') : String(newTagQuery)) : null;

    if (newTagQuery && currentTags.length) {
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

        if (newSelectedIds.length > 0 && JSON.stringify(newSelectedIds.sort()) !== JSON.stringify(selectedTags.value.sort())) {
            selectedTags.value = newSelectedIds;
            isTagFilterOpen.value = true;
        }
        
        lastProcessedTag.value = newQueryStr;
    } else if (!newTagQuery) {
        lastProcessedTag.value = null;
    }
}, { immediate: true });

onMounted(() => {
    // Initial fetch handled by watch immediate
});
</script>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
    width: 4px;
}
.custom-scrollbar::-webkit-scrollbar-track {
    background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
    background-color: #e2e8f0;
    border-radius: 20px;
}
.dark .custom-scrollbar::-webkit-scrollbar-thumb {
    background-color: #374151;
}

/* Modal Animations */
@keyframes zoom-in {
    from {
        opacity: 0;
        transform: scale(0.95);
    }
    to {
        opacity: 1;
        transform: scale(1);
    }
}

.zoom-in {
    animation-name: zoom-in;
}

.fade-in {
    animation-name: fade-in;
}

@keyframes fade-in {
    from {
        opacity: 0;
    }
    to {
        opacity: 1;
    }
}
</style>
