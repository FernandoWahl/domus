<template>
  <TransitionRoot appear :show="isOpen" as="template">
    <Dialog as="div" @close="closeModal" class="relative z-[99999]">
      <TransitionChild
        as="template"
        enter="duration-300 ease-out"
        enter-from="opacity-0"
        enter-to="opacity-100"
        leave="duration-200 ease-in"
        leave-from="opacity-100"
        leave-to="opacity-0"
      >
        <div class="fixed inset-0 bg-black/70 backdrop-blur-sm" />
      </TransitionChild>

      <div class="fixed inset-0 overflow-y-auto">
        <div class="flex min-h-full items-center justify-center p-4 text-center">
          <TransitionChild
            as="template"
            enter="duration-300 ease-out"
            enter-from="opacity-0 scale-95"
            enter-to="opacity-100 scale-100"
            leave="duration-200 ease-in"
            leave-from="opacity-100 scale-100"
            leave-to="opacity-0 scale-95"
          >
            <DialogPanel class="w-[800px] max-w-[90vw] h-[90vh] flex flex-col transform overflow-hidden rounded-2xl bg-white dark:bg-gray-900 p-6 text-left align-middle shadow-xl transition-all border border-gray-200 dark:border-gray-800">
              
              <!-- Header -->
              <div class="flex items-center justify-between mb-4">
                <DialogTitle as="h3" class="text-lg font-semibold text-gray-800 dark:text-white/90">
                  {{ isEditing ? 'Editar Transação' : 'Nova Transação' }}
                </DialogTitle>
                <button @click="closeModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
                  <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <!-- Type Toggle -->
              <div class="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl mb-6">
                <button
                  type="button"
                  @click="form.type = 'income'"
                  class="flex-1 py-2 text-sm font-medium rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
                  :class="form.type === 'income' ? 'bg-white dark:bg-gray-700 text-green-600 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
                >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 10l7-7m0 0l7 7m-7-7v18"></path></svg>
                    Receita
                </button>
                <button
                  type="button"
                  @click="form.type = 'expense'"
                  class="flex-1 py-2 text-sm font-medium rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
                  :class="form.type === 'expense' ? 'bg-white dark:bg-gray-700 text-red-500 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
                >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3"></path></svg>
                    Despesa
                </button>
                <button
                  type="button"
                  @click="form.type = 'transfer'"
                  class="flex-1 py-2 text-sm font-medium rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
                  :class="form.type === 'transfer' ? 'bg-white dark:bg-gray-700 text-blue-500 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
                >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"></path></svg>
                    Transferência
                </button>
              </div>

              <!-- Form -->
              <form @submit.prevent="handleSubmit" class="flex-1 flex flex-col min-h-0 space-y-4">
                <div class="flex-1 overflow-y-auto pr-2 custom-scrollbar -mr-2">
                  <div class="space-y-4">
                <div class="grid grid-cols-2 gap-6">
                    
                    

                    <!-- Amount -->
                    <div class="col-span-1">
                       <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Valor</label>
                       <div class="relative">
                          <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                            R$
                          </span>
                          <input
                            ref="amountInput"
                            type="text"
                            :value="formattedAmount"
                            @input="handleAmountInput"
                            class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] pr-[50px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                            placeholder="0,00"
                            required
                          />
                          <button
                            @click="openCalculator('amount')"
                            type="button"
                            class="absolute right-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                          >
                            <VIcon name="fa-calculator" class="w-4 h-4" />
                          </button>
                       </div>
                    </div>

                    <!-- Description -->
                    <div class="col-span-1">
                      <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Descrição</label>
                      <input
                        v-model="form.description"
                        type="text"
                        :required="form.type !== 'transfer'"
                        placeholder="Ex: Supermercado, Salário..."
                        class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
                      />
                    </div>

                    <!-- Category -->
                    <div class="col-span-1" v-if="form.type !== 'transfer'">
                      <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Categoria</label>
                      <div class="relative">
                        <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                          <div v-if="form.category_id" class="w-5 h-5 rounded overflow-hidden flex items-center justify-center" :style="{ backgroundColor: getSelectedCategory()?.color }">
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
                          autocomplete="off"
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

                    <!-- Due Date -->
                    <div class="col-span-1" v-if="form.type !== 'transfer'">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Vencimento</label>
                        <div class="relative">
                            <flat-pickr
                                v-model="form.due_date"
                                :config="flatpickrConfig"
                                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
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

                    <!-- Fees -->
                    <div class="col-span-1" v-if="form.type !== 'transfer'">
                         <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Juros / Multa</label>
                       <div class="relative">
                          <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                             R$
                          </span>
                          <input
                            type="text"
                            :value="formattedFees"
                            @input="handleFeesInput"
                            class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] pr-[50px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                            placeholder="0,00"
                          />
                          <button
                            @click="openCalculator('fees')"
                            type="button"
                            class="absolute right-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                          >
                            <VIcon name="fa-calculator" class="w-4 h-4" />
                          </button>
                       </div>
                    </div>

                     <!-- Payment Method -->
                    <div class="col-span-1" v-if="allowedMethods.length > 1 && form.type !== 'transfer'">
                      <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Método de Pagamento</label>
                      <select
                        v-model="paymentMethod"
                        @change="handlePaymentMethodChange"
                        required
                        class="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
                      >
                        <option value="">Selecione o método</option>
                        <option value="account" v-if="allowedMethods.includes('account')">Conta Bancária</option>
                        <option value="credit_card" v-if="form.type === 'expense' && allowedMethods.includes('credit_card')">Cartão de Crédito</option>
                      </select>
                    </div>

                    <!-- Installments (só despesa via conta bancária — create_installment_transaction não suporta cartão) -->
                    <div class="col-span-1" v-if="form.type === 'expense' && paymentMethod === 'account' && !isEditing">
                      <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Parcelas</label>
                      <input
                        v-model.number="form.installments"
                        type="number"
                        min="1"
                        max="60"
                        title="Número de parcelas"
                        class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:focus:border-brand-800"
                      />
                      <p v-if="form.installments > 1" class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                        {{ form.installments }}x de {{ formatCurrencyShort(form.amount / form.installments) }} — resto fica na 1ª parcela
                      </p>
                    </div>

                    <!-- Source Account (Reused Account Selection) -->
                    <div class="col-span-1" v-if="(paymentMethod === 'account' || form.type === 'transfer') && !initialAccountId">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{{ form.type === 'transfer' ? 'Conta de Origem' : 'Conta' }}</label>
                        <div class="relative">
                          <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                            <div v-if="form.account_id" class="w-5 h-5 rounded overflow-hidden">
                              <img v-if="getSelectedAccount()?.institutions?.logo_base64" :src="getSelectedAccount()?.institutions?.logo_base64" alt="" class="w-full h-full object-cover" />
                              <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                              </svg>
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
                            :placeholder="form.type === 'transfer' ? 'Buscar conta de origem...' : 'Buscar conta...'"
                            class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                            autocomplete="off"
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

                    <!-- Destination Account (Only for Transfer) -->
                    <div class="col-span-1" v-if="form.type === 'transfer'">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta de Destino</label>
                        <div class="relative">
                          <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                            <div v-if="form.destination_account_id" class="w-5 h-5 rounded overflow-hidden">
                              <img v-if="getSelectedDestinationAccount()?.institutions?.logo_base64" :src="getSelectedDestinationAccount()?.institutions?.logo_base64" alt="" class="w-full h-full object-cover" />
                              <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                              </svg>
                            </div>
                            <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                            </svg>
                          </span>
                          <input
                            v-model="destinationAccountSearch"
                            @focus="showDestinationAccountDropdown = true"
                            @blur="hideDestinationAccountDropdown"
                            type="text"
                            required
                            placeholder="Buscar conta de destino..."
                            class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                            autocomplete="off"
                          />
                          
                          <!-- Dropdown -->
                          <div
                            v-if="showDestinationAccountDropdown"
                            class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
                          >
                            <div
                              @mousedown="selectDestinationAccount(null)"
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
                              v-for="account in filteredDestinationAccounts"
                              :key="account.id"
                              @mousedown="selectDestinationAccount(account)"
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

                    <!-- Credit Card Selection -->
                    <div class="col-span-1" v-if="paymentMethod === 'credit_card'">
                         <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cartão de Crédito</label>
                        <div class="relative">
                          <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
                            <div v-if="form.credit_card_id" class="w-5 h-5 rounded overflow-hidden flex items-center justify-center">
                              <VIcon :name="getBrandIcon(getSelectedCreditCard()?.brand || '')" class="w-5 h-5 text-gray-600 dark:text-gray-300" />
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
                            autocomplete="off"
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
                                <VIcon :name="getBrandIcon(card.brand || '')" class="w-4 h-4 text-gray-600 dark:text-gray-300" />
                              </div>
                              <span class="text-gray-900 dark:text-white">{{ card.name }}</span>
                            </div>
                          </div>
                        </div>
                    </div>
                </div>


                
                <!-- Tags -->
                <div v-if="availableTags.length > 0" class="mt-6">
                    <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tags</label>
                    <TagMultiSelect
                        v-model="form.tags"
                        :options="availableTags"
                    />
                </div>

                <!-- Status & Effective Date -->
                <div class="mt-6">
                    <!-- Status (Done) -->
                    <div class="flex items-center justify-between bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-300 dark:border-gray-600">
                        <span class="text-sm font-medium text-gray-900 dark:text-gray-300">
                            {{ form.done ? 'Efetivada' : 'Pendente' }}
                        </span>
                        <label class="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" v-model="form.done" class="sr-only peer">
                            <div 
                                class="w-11 h-6 rounded-full transition-colors duration-200 relative peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 dark:peer-focus:ring-brand-800 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600"
                                :class="form.done ? 'bg-brand-500 after:translate-x-full rtl:after:-translate-x-full after:border-white' : 'bg-gray-200 dark:bg-gray-700'"
                            ></div>
                        </label>
                    </div>

                    <!-- Effective Date (Conditional) -->
                    <div v-if="form.done" class="animate-in fade-in slide-in-from-top-2 duration-200 mt-4">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data Efetivação</label>
                        <div class="relative w-full">
                            <flat-pickr
                                v-model="form.date"
                                :config="flatpickrConfig"
                                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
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
                </div>

                 <!-- Launch Date (created_at) -->
                <div class="mt-6" v-if="form.type !== 'transfer'">
                    <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data de Lançamento</label>
                     <div class="relative w-full">
                        <flat-pickr
                            v-model="form.created_at"
                            :config="launchDateConfig"
                            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
                            placeholder="dd/mm/aaaa hh:mm"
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
                
                 <!-- Notes -->
                <div class="mt-6" v-if="form.type !== 'transfer'">
                   <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Observações</label>
                   <textarea
                     v-model="form.notes"
                     rows="3"
                     class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:text-white resize-none"
                     placeholder="Detalhes adicionais..."
                   ></textarea>
                </div>
                </div>
                </div>
                <!-- Footer Actions -->
                <div class="mt-8 flex justify-end gap-3 pt-6 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="button"
                    class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
                    @click="closeModal"
                    :disabled="loading"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    class="px-4 py-2 text-sm font-medium text-white bg-brand-600 border border-transparent rounded-lg hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    :disabled="loading"
                  >
                    <span v-if="loading" class="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></span>
                    {{ isEditing ? 'Salvar Alterações' : 'Criar Transação' }}
                  </button>
                </div>
              </form>

            </DialogPanel>
          </TransitionChild>
        </div>
      </div>
    </Dialog>
  </TransitionRoot>

  <Calculator
    :show="showCalculator"
    :initial-value="currentCalculatorValue"
    @close="closeCalculator"
    @confirm="confirmCalculatorValue"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { TransitionRoot, TransitionChild, Dialog, DialogPanel, DialogTitle } from '@headlessui/vue';
import flatPickr from 'vue-flatpickr-component'
import 'flatpickr/dist/flatpickr.css'
import { Portuguese } from 'flatpickr/dist/l10n/pt.js'
import Calculator from '@/components/common/Calculator.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { useToast } from '@/composables/useToast';
import { useAuth } from '@/composables/useAuth';
import TagMultiSelect from '@/components/common/TagMultiSelect.vue';

const props = defineProps({
  isOpen: Boolean,
  initialType: {
    type: String as () => 'income' | 'expense' | 'transfer',
    default: 'expense'
  },
  initialAccountId: {
      type: String,
      default: null
  },
  transactionToEdit: {
      type: Object,
      default: null
  },
  allowedMethods: {
      type: Array as () => ('account' | 'credit_card')[],
      default: () => ['account', 'credit_card']
  }
});

const emit = defineEmits(['close', 'save', 'type-change']);

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { user } = useAuth();
const { success, error: showError } = useToast();

interface Category {
    id: string;
    name: string;
    type: 'income' | 'expense';
    color?: string;
    icon_slug?: string;
    parent_id?: string | null;
}

interface Tag {
    id: string;
    name: string;
    color: string; // Required by TagMultiSelect
}

interface Account {
    id: string;
    name: string;
    institutions?: {
        logo_base64?: string;
    };
}

interface CreditCard {
    id: string;
    name: string;
    brand?: string;
}

interface TransactionPayload {
    amount: number;
    merchant_name: string;
    date: string;
    category_id?: string;
    workspace_id: string;
    type: 'income' | 'expense' | 'transfer';
    done: boolean;
    account_id: string | null;
    credit_card_id: string | null;
    notes: string;
    due_date: string | null;
    fees: number;
    created_at: string;
    destination_account_id?: string | null;
}

// State
const loading = ref(false);
const categories = ref<Category[]>([]);
const availableTags = ref<Tag[]>([]);
const accounts = ref<Account[]>([]);
const creditCards = ref<CreditCard[]>([]);

const form = ref({
  type: 'expense' as 'income' | 'expense' | 'transfer',
  amount: 0,
  description: '', // Maps to merchant_name in DB
  date: new Date().toISOString().split('T')[0],
  category_id: '',
  done: true,
  tags: [] as string[],
  notes: '',
  due_date: '',
  fees: 0,
  // New: decoupled source IDs
  account_id: '' as string | null,
  destination_account_id: '' as string | null,
  credit_card_id: '' as string | null,
  created_at: new Date().toISOString(),
  // Parcelamento (create_installment_transaction) — 1 = transação normal
  installments: 1
});

const formatCurrencyShort = (value: number) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
};

// UI State for Selection
const paymentMethod = ref(''); // 'account' | 'credit_card'
const accountSearch = ref('');
const destinationAccountSearch = ref('');
const creditCardSearch = ref('');
const showAccountDropdown = ref(false);
const showDestinationAccountDropdown = ref(false);
const showCreditCardDropdown = ref(false);

const amountInput = ref<HTMLInputElement | null>(null);

const isEditing = computed(() => !!props.transactionToEdit);

// FlatPickr Config
const flatpickrConfig = {
  dateFormat: 'Y-m-d', // Keep internal format as YYYY-MM-DD for consistency with DB
  altInput: true,
  altFormat: 'd/m/Y', // User sees DD/MM/YYYY
  wrap: false,
  static: false,
  position: 'auto' as const,
  allowInput: true,
  locale: Portuguese,
};

const launchDateConfig = computed(() => ({
    ...flatpickrConfig,
    enableTime: paymentMethod.value === 'credit_card',
    time_24hr: true,
    dateFormat: paymentMethod.value === 'credit_card' ? 'Y-m-d H:i' : 'Y-m-d',
    altFormat: paymentMethod.value === 'credit_card' ? 'd/m/Y H:i' : 'd/m/Y'
}));

// Calculator State
const showCalculator = ref(false);
const calculatorTarget = ref<'amount' | 'fees'>('amount');

const currentCalculatorValue = computed(() => {
    if (calculatorTarget.value === 'amount') return form.value.amount || 0;
    if (calculatorTarget.value === 'fees') return form.value.fees || 0;
    return 0;
});

const openCalculator = (target: 'amount' | 'fees') => {
  calculatorTarget.value = target;
  showCalculator.value = true;
};

const closeCalculator = () => {
  showCalculator.value = false;
};

const confirmCalculatorValue = (value: number) => {
  if (calculatorTarget.value === 'amount') {
      form.value.amount = value;
  } else if (calculatorTarget.value === 'fees') {
      form.value.fees = value;
  }
  showCalculator.value = false;
};

const applyDateMask = (event: Event) => {
  const input = event.target as HTMLInputElement;
  let value = input.value.replace(/\D/g, '');
  if (value.length >= 2) value = value.substring(0, 2) + '/' + value.substring(2);
  if (value.length >= 5) value = value.substring(0, 5) + '/' + value.substring(5, 9);
};

// Custom Category Selector State
const showCategoryDropdown = ref(false);
const categorySearch = ref('');
const filteredCategories = ref<Category[]>([]);

// Computed
const formattedAmount = computed(() => {
    if (!form.value.amount) return '';
    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(form.value.amount);
});

const formattedFees = computed(() => {
    if (!form.value.fees) return '';
    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(form.value.fees);
});

const availableCategories = computed(() => {
    if (form.value.type === 'transfer') return [];
    return categories.value.filter(cat => cat.type === form.value.type);
});

const filteredAccounts = computed(() => {
    if (!accountSearch.value) return accounts.value;
    return accounts.value.filter(acc => acc.name.toLowerCase().includes(accountSearch.value.toLowerCase()));
});

const filteredDestinationAccounts = computed(() => {
    // Exclude source account from destination list
    let list = accounts.value;
    if (form.value.account_id) {
        list = list.filter(a => a.id !== form.value.account_id);
    }
    
    if (!destinationAccountSearch.value) return list;
    return list.filter(acc => acc.name.toLowerCase().includes(destinationAccountSearch.value.toLowerCase()));
});

const filteredCreditCards = computed(() => {
    if (!creditCardSearch.value) return creditCards.value;
    return creditCards.value.filter(card => card.name.toLowerCase().includes(creditCardSearch.value.toLowerCase()));
});

// Category Methods
const filterCategories = () => {
    const search = categorySearch.value.toLowerCase();
    
    if (!search) {
        // Recursive sort for tree structure
        const buildFlatTree = (parentId: string | null = null): Category[] => {
            const result: Category[] = [];
            const children = availableCategories.value.filter(cat => cat.parent_id === parentId);
            
            for (const category of children) {
                result.push(category);
                result.push(...buildFlatTree(category.id));
            }
            return result;
        };
        filteredCategories.value = buildFlatTree();
    } else {
        filteredCategories.value = availableCategories.value.filter(cat => 
            cat.name.toLowerCase().includes(search)
        );
    }
};

const getSelectedCategory = () => {
    return categories.value.find(c => c.id === form.value.category_id);
};

const selectCategory = (category: Category | null) => {
    if (category) {
        form.value.category_id = category.id;
        categorySearch.value = category.name;
    } else {
        form.value.category_id = '';
        categorySearch.value = '';
    }
    showCategoryDropdown.value = false;
};

const hideCategoryDropdown = () => {
    setTimeout(() => { showCategoryDropdown.value = false; }, 200);
};

// Account Methods
const getSelectedAccount = () => {
    return accounts.value.find(a => a.id === form.value.account_id);
};

const getSelectedDestinationAccount = () => {
    return accounts.value.find(a => a.id === form.value.destination_account_id);
};

const selectAccount = (account: Account | null) => {
    if (account) {
        form.value.account_id = account.id;
        accountSearch.value = account.name;
    } else {
        form.value.account_id = null;
        accountSearch.value = '';
    }
    showAccountDropdown.value = false;
};

const filterAccounts = () => {
    // Logic handled by computed property, just triggering reactivity if needed
};

const selectDestinationAccount = (account: Account | null) => {
    if (account) {
        form.value.destination_account_id = account.id;
        destinationAccountSearch.value = account.name;
    } else {
        form.value.destination_account_id = null;
        destinationAccountSearch.value = '';
    }
    showDestinationAccountDropdown.value = false;
};

const hideAccountDropdown = () => {
    setTimeout(() => { showAccountDropdown.value = false; }, 200);
};

const hideDestinationAccountDropdown = () => {
    setTimeout(() => { showDestinationAccountDropdown.value = false; }, 200);
};

// Credit Card Methods
const getSelectedCreditCard = () => {
    return creditCards.value.find(c => c.id === form.value.credit_card_id);
};

const selectCreditCard = (card: CreditCard | null) => {
    if (card) {
        form.value.credit_card_id = card.id;
        creditCardSearch.value = card.name;
    } else {
        form.value.credit_card_id = null;
        creditCardSearch.value = '';
    }
    showCreditCardDropdown.value = false;
};

const filterCreditCards = () => {
    // Logic handled in computed
};

const hideCreditCardDropdown = () => {
    setTimeout(() => { showCreditCardDropdown.value = false; }, 200);
};

const getBrandIcon = (brand: string) => {
    // Helper to map brand to icon slug if needed, or if brand matches icon_slug
    return `fa-cc-${brand?.toLowerCase() || 'visa'}`; // Default fallback
};




const handlePaymentMethodChange = () => {
    // Clear selections when method changes
    if (paymentMethod.value === 'account') {
        form.value.credit_card_id = null;
        creditCardSearch.value = '';
    } else if (paymentMethod.value === 'credit_card') {
        form.value.account_id = null;
        accountSearch.value = '';
        form.value.installments = 1; // create_installment_transaction não suporta cartão
    } else {
        form.value.account_id = null;
        form.value.credit_card_id = null;
        accountSearch.value = '';
        creditCardSearch.value = '';
        form.value.installments = 1;
    }
};

// Methods
const handleAmountInput = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const value = input.value;
    const numbers = value.replace(/\D/g, '');
    form.value.amount = numbers ? parseInt(numbers) / 100 : 0;
    
    // Force update input value if it contains non-digits (Vue might not update if model value is same)
    if (value !== formattedAmount.value) {
        input.value = formattedAmount.value;
    }
};

const handleFeesInput = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const value = input.value;
    const numbers = value.replace(/\D/g, '');
    form.value.fees = numbers ? parseInt(numbers) / 100 : 0;
    
    // Force update input value
    if (value !== formattedFees.value) {
        input.value = formattedFees.value;
    }
};

const closeModal = () => {
  emit('close');
};

const fetchDependencies = async () => {
    if (!currentWorkspace.value) return;

    try {
        const { data: cats } = await supabase.from('categories').select('*').or(`workspace_id.eq.${currentWorkspace.value.id},workspace_id.is.null`).order('name');
        if (cats) categories.value = cats;

        const { data: accs } = await supabase.from('accounts').select('*, institutions(logo_base64)').eq('workspace_id', currentWorkspace.value.id).order('name');
        if (accs) accounts.value = accs;

        const { data: cards } = await supabase.from('credit_cards').select('*').eq('workspace_id', currentWorkspace.value.id).order('name');
        if (cards) creditCards.value = cards;

        const { data: tags } = await supabase.from('tags').select('*').eq('workspace_id', currentWorkspace.value.id).order('name');
        if (tags) availableTags.value = tags;

    } catch (err) {
        console.error('Error fetching dependencies:', err);
    }
};

const handleSubmit = async () => {
    if (!currentWorkspace.value || !user.value) return;
    
    // Basic validations
    if (!form.value.amount) {
         showError('Por favor, informe o valor.');
         return;
    }

    if (!form.value.description && form.value.type !== 'transfer') {
        showError('Por favor, informe a descrição.');
        return;
    }

    // Validation for normal transactions
    if (form.value.type !== 'transfer') {
        if (!form.value.category_id) {
            showError('Por favor, selecione uma categoria.');
            return;
        }

        if (!paymentMethod.value) {
            showError('Selecione um método de pagamento.');
            return;
        }
        if (paymentMethod.value === 'account' && !form.value.account_id) {
            showError('Selecione uma conta.');
            return;
        }
        if (paymentMethod.value === 'credit_card' && !form.value.credit_card_id) {
            showError('Selecione um cartão de crédito.');
            return;
        }
        if (form.value.installments > 1 && (!Number.isInteger(form.value.installments) || form.value.installments > 60)) {
            showError('Número de parcelas inválido (máximo 60).');
            return;
        }
    } else {
        // Validation for Transfer
        if (!form.value.account_id) {
             showError('Selecione a conta de origem.');
             return;
        }
        if (!form.value.destination_account_id) {
             showError('Selecione a conta de destino.');
             return;
        }
        if (form.value.account_id === form.value.destination_account_id) {
            showError('A conta de origem e destino devem ser diferentes.');
            return;
        }
    }

    loading.value = true;
    try {
        if (form.value.type === 'transfer') {
             // Handle Transfer via RPC
             const { error } = await supabase.rpc('create_transfer', {
                p_workspace_id: currentWorkspace.value.id,
                p_origin_account_id: form.value.account_id,
                p_destination_account_id: form.value.destination_account_id,
                p_amount: form.value.amount,
                p_date: form.value.date,
                p_description: form.value.description || 'Transferência',
             });
             
             if (error) throw error;
             success('Transferência realizada com sucesso!');

        } else if (form.value.type === 'expense' && form.value.installments > 1 && !isEditing.value) {
            // Compra parcelada (create_installment_transaction) — só despesa
            // via conta bancária, gera 1 transação por parcela vinculada por
            // installment_group_id. Editar uma parcela isolada não é suportado
            // (campo Parcelas some no modo edição, ver template).
            const { data: groupId, error } = await supabase.rpc('create_installment_transaction', {
                p_workspace_id: currentWorkspace.value.id,
                p_account_id: form.value.account_id,
                p_category_id: form.value.category_id || null,
                p_merchant_name: form.value.description,
                p_amount_total: form.value.amount,
                p_installments_count: form.value.installments,
                p_first_due_date: form.value.due_date || form.value.date,
                p_description: form.value.description
            });

            if (error) throw error;

            if (form.value.tags.length > 0 && groupId) {
                const { data: installmentTxs } = await supabase
                    .from('transactions')
                    .select('id')
                    .eq('installment_group_id', groupId);

                if (installmentTxs?.length) {
                    const tagInserts = installmentTxs.flatMap(tx =>
                        form.value.tags.map(tagId => ({ transaction_id: tx.id, tag_id: tagId }))
                    );
                    await supabase.from('transaction_tags').insert(tagInserts);
                }
            }

            success(`Compra parcelada em ${form.value.installments}x criada com sucesso!`);
        } else {
            // Normal Insert (Income/Expense)
            const payload: TransactionPayload = {
                amount: form.value.amount,
                merchant_name: form.value.description, 
                date: form.value.date,
                category_id: form.value.category_id,
                workspace_id: currentWorkspace.value.id,
                type: form.value.type,
                done: form.value.done,
                account_id: form.value.account_id,
                credit_card_id: form.value.credit_card_id,
                notes: form.value.notes,
                due_date: form.value.due_date || null,
                fees: form.value.fees || 0,
                created_at: form.value.created_at
            };

            let transactionId = null;

            // If editing
            if (isEditing.value && props.transactionToEdit) {
                transactionId = props.transactionToEdit.id;
                const { error } = await supabase
                    .from('transactions')
                    .update(payload)
                    .eq('id', transactionId);
                if (error) throw error;
                success('Transação atualizada com sucesso!');
            } else {
                const { data, error } = await supabase
                    .from('transactions')
                    .insert(payload)
                    .select('id')
                    .single();
                if (error) throw error;
                transactionId = data.id;
                success('Transação criada com sucesso!');
            }

            // Handle Tags
            if (transactionId) {
                 if (isEditing.value) {
                     await supabase.from('transaction_tags').delete().eq('transaction_id', transactionId);
                 }
                 if (form.value.tags.length > 0) {
                     const tagInserts = form.value.tags.map(tagId => ({
                         transaction_id: transactionId,
                         tag_id: tagId
                     }));
                     await supabase.from('transaction_tags').insert(tagInserts);
                 }
            }
        }

        emit('save');
        closeModal();

    } catch (err: unknown) {
        console.error('Error saving transaction:', err);
        const errorMessage = err instanceof Error ? err.message : String(err);
        showError('Erro ao salvar transação: ' + errorMessage);
    } finally {
        loading.value = false;
    }
};

// Life Cycle & Watches
onMounted(() => {
    fetchDependencies();
});

watch(() => props.isOpen, (newVal) => {
    if (newVal) {
        if (props.transactionToEdit) {
            const tx = props.transactionToEdit;
            form.value = {
                type: tx.type,
                amount: Math.abs(tx.amount),
                description: tx.merchant_name || tx.description,
                date: tx.date.split('T')[0],
                category_id: tx.category_id,
                done: tx.done,
                tags: [],
                notes: tx.notes || '',
                due_date: tx.due_date || '',
                fees: tx.fees || 0,
                account_id: tx.account_id,
                destination_account_id: null,
                credit_card_id: tx.credit_card_id,
                created_at: tx.created_at || new Date().toISOString(),
                installments: 1
            };
            
            // Set payment method state
            if (tx.account_id) {
                paymentMethod.value = 'account';
            } else if (tx.credit_card_id) {
                paymentMethod.value = 'credit_card';
            } else {
                 // Check if restricted
                 if (props.allowedMethods.length === 1) {
                     paymentMethod.value = props.allowedMethods[0];
                 } else {
                     paymentMethod.value = '';
                 }
            }

            // Init Search Texts
            const cat = categories.value.find(c => c.id === tx.category_id);
            if (cat) categorySearch.value = cat.name;

            const acc = accounts.value.find(a => a.id === tx.account_id);
            if (acc) accountSearch.value = acc.name;

            const card = creditCards.value.find(c => c.id === tx.credit_card_id);
            if (card) creditCardSearch.value = card.name;

            // Fetch Tags
            (async () => {
                const { data } = await supabase
                    .from('transaction_tags')
                    .select('tag_id')
                    .eq('transaction_id', tx.id);
                if (data) {
                    form.value.tags = data.map(t => t.tag_id);
                }
            })();
        } else {
            // Reset
            form.value = {
                type: props.initialType,
                amount: 0,
                description: '',
                date: new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'), // YYYY-MM-DD in local time
                category_id: '',
                done: true,
                tags: [],
                notes: '',
                due_date: new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'), // YYYY-MM-DD in local time
                fees: 0,
                account_id: props.initialAccountId || null,
                destination_account_id: null,
                credit_card_id: null,
                created_at: new Date().toISOString(),
                installments: 1
            };
            categorySearch.value = '';
            
            // Set initial payment method based on restrictions or initialAccountId
            if (props.initialType === 'transfer') {
                 // For transfer, we just default the source account if provided
                 accountSearch.value = '';
                 destinationAccountSearch.value = '';
                 // Source Account is 'account_id'
                 if (props.initialAccountId) {
                    const acc = accounts.value.find(a => a.id === props.initialAccountId);
                    if (acc) accountSearch.value = acc.name;
                 }
            } else {
                if (props.allowedMethods.length === 1) {
                    paymentMethod.value = props.allowedMethods[0];
                } else if (props.initialAccountId) {
                    paymentMethod.value = 'account';
                } else {
                    paymentMethod.value = '';
                }

                if (props.initialAccountId && paymentMethod.value === 'account') {
                    const acc = accounts.value.find(a => a.id === props.initialAccountId);
                    if (acc) accountSearch.value = acc.name;
                } else {
                    accountSearch.value = '';
                }
                creditCardSearch.value = '';
            }
        }
        
        filterCategories();
        setTimeout(() => amountInput.value?.focus(), 100);
    }
});

watch(() => form.value.type, (newType) => {
    form.value.category_id = '';
    categorySearch.value = '';
    filterCategories();
    
    // Switch Payment Method if invalid
    if (newType === 'income' && paymentMethod.value === 'credit_card') {
        paymentMethod.value = 'account';
        form.value.credit_card_id = null;
        creditCardSearch.value = '';
    }

    // Parcelamento só existe pra despesa
    if (newType !== 'expense') {
        form.value.installments = 1;
    }

    emit('type-change', newType);
});

watch(() => props.initialType, (newType) => {
    if (newType && newType !== form.value.type) {
        form.value.type = newType;
    }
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
</style>
