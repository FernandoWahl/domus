<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    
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

            <!-- Account/Credit Card Filter -->
            <AccountCardFilter v-model="accountCardFilter" />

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
                  v-if="transactionType !== 'transfer'"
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

      <!-- Discreto, não bloqueia — as features de IA funcionam sem chave,
           simplesmente ficam escondidas nessa tela. -->
      <p v-if="hasOpenRouterKey === false" class="mb-6 text-sm text-gray-500 dark:text-gray-400">
        <router-link to="/settings/openrouter" class="font-medium text-brand-600 hover:underline dark:text-brand-400">Configure sua chave de IA</router-link>
        pra categorizar pendentes e sugerir tags.
      </p>

      <!-- Month Carousel -->
      <div class="mb-6">
        <MonthCarousel v-model="selectedMonth" full-width bordered />
      </div>

      <!-- Content -->
      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="groupedTransactions.length === 0"
        title="Nenhuma transação encontrada"
        description="Nenhum registro encontrado para este mês ou filtro."
      />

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

    </PageCard>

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
            :initial-date="initialDateFromQuery ?? undefined"
            :transaction-to-edit="editingTransaction"
            :allowed-methods="['account']"
            @close="handleCloseTransactionModal"
            @save="handleTransactionSaved"
        />
    </Teleport>

    <!-- Details Modal -->
    <TransactionDetailsModal
      :show="isDetailsModalOpen"
      :transaction="selectedTransaction"
      @close="closeToList"
      @edit="handleEdit"
      @delete="handleDelete"
      @toggle-done="fetchTransactions"
      @switch-transaction="handleSwitchTransaction"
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

  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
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
import TransactionDetailsModal from '@/components/financial/TransactionDetailsModal.vue';
import Calculator from '@/components/common/Calculator.vue';
import AccountCardFilter, { type AccountCardFilterValue } from '@/components/financial/AccountCardFilter.vue';
import vClickOutside from '@/components/common/v-click-outside.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';

const route = useRoute();
const router = useRouter();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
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
const initialDateFromQuery = ref<string | null>(null);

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

// Category Filter State
const selectedCategories = ref<string[]>([]);
const isCategoryFilterOpen = ref(false);
const categorySearchQuery = ref('');

// IA — categorizar/tag pendentes em lote + busca em linguagem natural
const categorizingPending = ref(false);
const suggestingTagsPending = ref(false);
// Computed Logic
// Todas as tags do workspace (não só as que aparecem nas transações já
// carregadas) — senão um filtro passado por parâmetro (?tag=/?category=) de
// uma tag/categoria sem lançamento no mês atual nunca é encontrado e o
// filtro não aplica.
const allTags = ref<any[]>([]);
const allCategories = ref<any[]>([]);

const tags = computed(() => allTags.value);

const transactionType = computed(() => {
  const path = route.path;
  if (path.includes('/income')) return 'income';
  if (path.includes('/expense')) return 'expense';
  if (path.includes('/transfer')) return 'transfer';
  return 'all';
});

// Categorias do tipo certo pra essa página (Receitas só mostra categorias de
// receita, Despesas só as de despesa) — lista completa do workspace, não só
// as que já têm lançamento no mês (ver comentário de `allTags` acima).
const categoriesInView = computed(() => {
  if (transactionType.value === 'income') return allCategories.value.filter(c => c.type === 'income' || c.type === 'both');
  if (transactionType.value === 'expense') return allCategories.value.filter(c => c.type === 'expense' || c.type === 'both');
  return allCategories.value;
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

  // Category filter (OR logic)
  if (selectedCategories.value.length > 0) {
      filtered = filtered.filter(tx => tx.categories && selectedCategories.value.includes(tx.categories.id));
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

// Fecha o modal de detalhe voltando a URL pra lista (sem :id) — só navega se
// a rota atual realmente tem o :id (evita push redundante quando a origem
// foi o FAB "Nova Transação", que nunca muda a rota).
const closeToList = () => {
  if (route.params.id) router.push({ path: `/transactions/${transactionType.value}`, query: route.query });
};

const handleEdit = (tx: any) => {
  router.push({ path: `/transactions/${transactionType.value}/${tx.id}/edit`, query: route.query });
};

// Troca pra outra perna de uma transferência sem depender dela estar na lista
// carregada (pode estar em outra conta filtrada) — modal já traz o objeto
// completo buscado direto no banco.
const handleSwitchTransaction = (tx: any) => {
  selectedTransaction.value = tx;
  router.replace({ path: `/transactions/transfer/${tx.id}`, query: route.query });
};

const handleDelete = (tx: any) => {
  closeToList();
  deleteModal.value = { show: true, loading: false, transaction: tx };
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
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
    // aqui: apagar transação de cartão por essa tela deixava a fatura com o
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

const openDetailsModal = (tx: any) => {
    router.push({ path: `/transactions/${transactionType.value}/${tx.id}`, query: route.query });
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

// IA — categorizar pendentes / sugerir tags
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

// Todas as tags/categorias do workspace (independente do mês) — usadas pelos
// filtros e pela validação de ?tag=/?category= vindo por URL.
const fetchFilterOptions = async () => {
  if (!currentWorkspace.value) return;
  const workspaceId = currentWorkspace.value.id;
  try {
    const [tagsRes, categoriesRes] = await Promise.all([
      supabase.from('tags').select('*').eq('workspace_id', workspaceId).order('name', { ascending: true }),
      supabase.from('categories').select('id, name, color, icon_slug, type').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).order('name', { ascending: true })
    ]);
    allTags.value = tagsRes.data || [];
    allCategories.value = categoriesRes.data || [];
  } catch (err) {
    console.error('Erro ao buscar tags/categorias para filtro:', err);
  }
};

// Início/fim do mês selecionado no MonthCarousel.
const computeMonthRange = (month: Date) => {
  const year = month.getFullYear();
  const monthNum = month.getMonth() + 1;
  const startDate = `${year}-${String(monthNum).padStart(2, '0')}-01`;
  const lastDay = new Date(year, monthNum, 0).getDate();
  const endDate = `${year}-${String(monthNum).padStart(2, '0')}-${lastDay} 23:59:59`;
  return { startDate, endDate };
};

// Data Fetching
const fetchTransactions = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    // Busca NL com range livre (ex: "últimos 3 meses") sobrepõe o mês do
    // carousel — limpo ao trocar de mês manualmente ou em "Limpar Filtros".
    const { startDate, endDate } = computeMonthRange(selectedMonth.value);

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
  initialDateFromQuery.value = null;
  closeToList();
};

const handleTransactionSaved = () => {
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
  closeToList();
  fetchTransactions();
};

// Watches
watch([currentWorkspace, selectedMonth, transactionType, accountCardFilter], () => {
    fetchTransactions();
}, { immediate: true, deep: true });

// Sincroniza os modais de detalhe/edição com a URL (/transactions/<tipo>/:id
// e /:id/edit) — permite compartilhar link direto pra uma transação e faz o
// botão voltar do navegador fechar o modal em vez de sair da página. Só abre
// se a transação já estiver na lista carregada (mês atual); um link direto
// pra uma transação de outro mês não abre sozinho (limitação conhecida).
const syncModalsWithRoute = () => {
  const id = route.params.id as string | undefined;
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
watch(() => [route.params.id, route.path], syncModalsWithRoute, { immediate: true });

watch(currentWorkspace, (w) => {
    if (w) fetchFilterOptions();
}, { immediate: true });

// Reset filters when changing views (transaction type) — a menos que a
// navegação já traga um filtro de conta/cartão explícito na URL (ex: atalho
// "Receita"/"Despesa" no dropdown de ações de uma conta específica).
watch([transactionType, () => route.query.account], ([, accountQuery]) => {
    searchQuery.value = '';
    selectedTags.value = [];
    selectedCategories.value = [];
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

// Handle URL Category Parameter (ex: link "Ver lançamentos" de um orçamento)
const lastProcessedCategory = ref<string | null>(null);
watch([() => route.query.category, categoriesInView], ([newCategoryQuery, currentCategories]) => {
    const newQueryStr = newCategoryQuery ? (Array.isArray(newCategoryQuery) ? newCategoryQuery.join(',') : String(newCategoryQuery)) : null;

    if (newCategoryQuery && currentCategories.length) {
        if (newQueryStr === lastProcessedCategory.value) {
            return;
        }

        const categoryIds = Array.isArray(newCategoryQuery) ? newCategoryQuery : [newCategoryQuery];
        const validIds: string[] = categoryIds.filter((id: any) => typeof id === 'string' && currentCategories.some(c => c.id === id)) as string[];

        if (validIds.length > 0 && JSON.stringify(validIds.sort()) !== JSON.stringify(selectedCategories.value.sort())) {
            selectedCategories.value = validIds;
        }

        lastProcessedCategory.value = newQueryStr;
    } else if (!newCategoryQuery) {
        lastProcessedCategory.value = null;
    }
}, { immediate: true });

onMounted(() => {
    // Initial fetch handled by watch immediate

    // Vindo do calendário (?date=YYYY-MM-DD) — abre o modal já com a data
    // do dia clicado, em vez do usuário ter que digitar de novo.
    const dateQuery = route.query.date as string | undefined;
    if (dateQuery) {
        initialDateFromQuery.value = dateQuery;
        openNewTransaction(transactionType.value === 'all' ? 'expense' : transactionType.value);
    }
});
</script>
