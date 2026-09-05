<template>
  <AdminLayout v-if="!props.embedded">
    <PageBreadcrumb :pageTitle="'Extrato'" />
    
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

      <div v-else class="space-y-6">
        
        <!-- Previous Balance Row -->
        <div class="px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800 flex justify-between items-center mb-4">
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

        <div v-if="groupedTransactions.length === 0" class="text-center py-12 text-gray-500 dark:text-gray-400">
            Nenhuma transação encontrada para este período.
        </div>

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
                        {{ tx.type === 'income' ? 'Receita' : tx.type === 'expense' ? 'Despesa' : `Transferência ${tx.amount < 0 ? ' (Saída)' : ' (Entrada)'}` }}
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
                    />
                  </div>
              </div>
              </div>
             <!-- Daily Balance Row -->
             <div class="px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] border-t border-gray-100 dark:border-gray-800 flex justify-between items-center">
                <span class="text-xs font-semibold text-gray-500 uppercase tracking-wider pl-2">Saldo</span>
                <span class="text-sm font-bold" :class="group.runningBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                    {{ formatCurrency(group.runningBalance) }}
                </span>
            </div>
            </div>
          </div>
        <!-- Total Balance Footer -->
        <div class="mt-6 p-6 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex justify-between items-center text-gray-900 dark:text-white">
            <span class="text-lg font-semibold">Saldo Total</span>
            <span class="text-2xl font-bold" :class="totalBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                {{ formatCurrency(totalBalance) }}
            </span>
        </div>
      </div>

    </div>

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
            @click="isDetailsModalOpen = false"
            ></div>

            <!-- Modal Content -->
            <div class="relative w-full max-w-md h-[90vh] flex flex-col rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-900 border border-gray-200 dark:border-gray-800 z-10" @click.stop>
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
                            <a :href="selectedTransaction.receipt_url" target="_blank" class="text-sm font-medium text-brand-600 hover:text-brand-700 hover:underline">
                                Visualizar Recibo
                            </a>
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

       <!-- Month Carousel -->
      <div class="mb-6">
        <MonthCarousel v-model="selectedMonth" full-width bordered />
      </div>

       <div v-if="loading" class="flex justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else class="space-y-6">
        <!-- Previous Balance Row -->
        <div class="px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-gray-800 flex justify-between items-center mb-4">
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

        <div v-if="groupedTransactions.length === 0" class="text-center py-12 text-gray-500 dark:text-gray-400">
            Nenhuma transação encontrada para este período.
        </div>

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
                        {{ tx.type === 'income' ? 'Receita' : tx.type === 'expense' ? 'Despesa' : 'Transferência' }}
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
                    />
                  </div>
                </div>

                </div>
                 <!-- Daily Balance Row -->
                 <div class="px-4 py-3 bg-gray-50/50 dark:bg-white/[0.02] border-t border-gray-100 dark:border-gray-700 flex justify-between items-center">
                    <span class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Saldo</span>
                    <span class="text-sm font-bold" :class="group.runningBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                        {{ formatCurrency(group.runningBalance) }}
                    </span>
                </div>
             </div>
          </div>
           <!-- Total Balance Footer -->
           <div class="mt-6 p-6 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex justify-between items-center text-gray-900 dark:text-white">
               <span class="text-lg font-semibold">Saldo Total</span>
               <span class="text-2xl font-bold" :class="totalBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                   {{ formatCurrency(totalBalance) }}
               </span>
           </div>
      </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';

defineOptions({
  name: 'FinancialStatement'
});
import { useRoute } from 'vue-router';
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from "pinia";
import { useToast } from "@/composables/useToast";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import Button from '@/components/ui/Button.vue';

const props = defineProps<{
    embedded?: boolean;
    accountId?: string;
}>();

const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const toast = useToast();

const effectiveAccountId = computed(() => props.accountId || route.params.id as string);

// State
const loading = ref(false);
const transactions = ref<any[]>([]);
const selectedMonth = ref(new Date());

const isDetailsModalOpen = ref(false);
const selectedTransaction = ref<any>(null);

// Tag Filter State
const selectedTags = ref<string[]>([]);
const isTagFilterOpen = ref(false);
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

// Filtering Logic
const filteredTransactions = computed(() => {
  let filtered = transactions.value;

  // Tag filter (OR logic)
  if (selectedTags.value.length > 0) {
      filtered = filtered.filter(tx => {
          if (!tx.transaction_tags || !tx.transaction_tags.length) return false;
          // Check if any of the tx tags is in selectedTags
          return tx.transaction_tags.some((t: any) => selectedTags.value.includes(t.tags.id));
      });
  }
  return filtered;
});

const previousBalance = ref(0);

const fetchPreviousBalance = async () => {
    if (!currentWorkspace.value?.id) return;
    
    // Get the first day of the selected month
    const year = selectedMonth.value.getFullYear();
    const month = selectedMonth.value.getMonth();
    const firstDay = new Date(year, month, 1);
    
    // Adjust for timezone if needed, or send as ISO string (RPC expects timestamp with time zone)
    // Using simple ISO string of the date object should work as it represents that moment in time
    
    const { data, error } = await supabase.rpc('get_balance_before_date', { 
        p_workspace_id: currentWorkspace.value.id,
        p_date: firstDay.toISOString(),
        p_account_id: effectiveAccountId.value || null
    });
    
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

const handleEdit = (tx: any) => {
  console.log('Edit', tx);
};

const handleDelete = (tx: any) => {
  console.log('Delete', tx);
};

const handleDuplicate = (tx: any) => {
  console.log('Duplicate', tx);
};

const handleChangeValue = (tx: any) => {
  console.log('Change Value', tx);
};

const handleCardExpense = (tx: any) => {
  console.log('Card Expense', tx);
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
  { 
    label: 'Despesa Cartão', 
    icon: 'md-creditcard',
    onClick: () => handleCardExpense(tx) 
  },
  { 
    label: 'Excluir', 
    icon: 'md-delete',
    onClick: () => handleDelete(tx) 
  }
];

// Data Fetching
const fetchTransactions = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  
  // Calculate start/end using Local Time components to ensure we get the full local month
  const year = selectedMonth.value.getFullYear();
  const month = selectedMonth.value.getMonth(); // 0-indexed
  
  const startOfMonth = new Date(year, month, 1);
  const endOfMonth = new Date(year, month + 1, 0);

  // Format as YYYY-MM-DD using local time
  const from = `${startOfMonth.getFullYear()}-${String(startOfMonth.getMonth() + 1).padStart(2, '0')}-${String(startOfMonth.getDate()).padStart(2, '0')}`;
  const to = `${endOfMonth.getFullYear()}-${String(endOfMonth.getMonth() + 1).padStart(2, '0')}-${String(endOfMonth.getDate()).padStart(2, '0')}`;

  try {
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
      .gte('date', startOfMonth.toISOString())
      .lte('date', endOfMonth.toISOString())
      .order('date', { ascending: false });

    if (effectiveAccountId.value) {
      query = query.eq('account_id', effectiveAccountId.value);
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
watch([currentWorkspace, selectedMonth, effectiveAccountId], () => {
    fetchPreviousBalance();
    fetchTransactions();
}, { immediate: true });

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
