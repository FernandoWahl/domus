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
            <DialogPanel class="w-[960px] max-w-[90vw] max-h-[90vh] flex flex-col transform overflow-hidden rounded-2xl bg-white dark:bg-gray-900 p-6 text-left align-middle shadow-xl transition-all border border-gray-200 dark:border-gray-800">
              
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
                <!-- Grupo: Valor / Descrição / Categoria -->
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                    <div class="col-span-1 sm:col-span-2">
                      <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Descrição</label>
                      <input
                        v-model="form.description"
                        type="text"
                        :required="form.type !== 'transfer'"
                        placeholder="Ex: Supermercado, Salário..."
                        class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
                      />
                    </div>
                </div>

                <!-- Grupo: Vencimento / Categoria / Juros -->
                <div class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4" v-if="form.type !== 'transfer'">
                    <!-- Due Date -->
                    <div class="col-span-1">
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

                    <!-- Category -->
                    <div class="col-span-1">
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

                    <!-- Fees -->
                    <div class="col-span-1">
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
                </div>

                <!-- Parcelas (só cartão de crédito — parcelamento não existe em conta bancária) -->
                <div
                  class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4"
                  v-if="form.type === 'expense' && paymentMethod === 'credit_card' && !isEditing"
                >
                    <div class="col-span-1">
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
                </div>

                <!-- Grupo: Método de Pagamento / Conta / Cartão / Conta de Destino -->
                <div class="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                     <!-- Payment Method -->
                    <div v-if="allowedMethods.length > 1 && form.type !== 'transfer'" :class="paymentMethod ? '' : 'sm:col-span-2'">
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

                    <!-- Source Account (Reused Account Selection) -->
                    <div
                      v-if="(paymentMethod === 'account' || form.type === 'transfer') && !initialAccountId"
                      :class="form.type === 'transfer' || allowedMethods.length > 1 ? '' : 'sm:col-span-2'"
                    >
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
                    <div v-if="form.type === 'transfer'">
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
                    <div v-if="paymentMethod === 'credit_card'" :class="allowedMethods.length > 1 ? '' : 'sm:col-span-2'">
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
                <div v-if="availableTags.length > 0" class="mt-4">
                    <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tags</label>
                    <TagMultiSelect
                        v-model="form.tags"
                        :options="availableTags"
                    />
                </div>

                <!-- Data Efetivação / Data de Lançamento / Status -->
                <div class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <!-- Effective Date (Conditional) -->
                    <div class="col-span-1" v-if="form.done">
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

                     <!-- Launch Date (created_at) -->
                    <div class="col-span-1" v-if="form.type !== 'transfer'">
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

                    <!-- Status (Done) -->
                    <div class="col-span-1">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">&nbsp;</label>
                        <div class="flex items-center justify-between bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-300 dark:border-gray-600 h-11">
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
                    </div>
                </div>

                <!-- Observações + Recibo -->
                <div class="mt-4 grid grid-cols-1 gap-4" :class="form.type !== 'transfer' ? 'sm:grid-cols-2' : ''">
                    <div class="flex flex-col">
                       <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Observações</label>
                       <textarea
                         v-model="form.notes"
                         rows="3"
                         class="w-full flex-1 px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:text-white resize-none"
                         placeholder="Detalhes adicionais..."
                       ></textarea>
                    </div>

                    <div v-if="form.type !== 'transfer'" class="flex flex-col">
                       <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Recibo / Comprovante</label>

                       <!-- Recibo já existente (edição) -->
                       <div
                         v-if="form.receipt_url && !removeExistingReceipt"
                         class="flex flex-1 items-center justify-between px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl"
                       >
                           <span class="text-sm text-gray-600 dark:text-gray-300">Recibo anexado</span>
                           <div class="flex gap-3">
                               <button type="button" class="text-sm font-medium text-brand-600 hover:text-brand-700 hover:underline" @click="viewReceipt(form.receipt_url)">Ver</button>
                               <button type="button" class="text-sm font-medium text-red-600 hover:text-red-700 hover:underline" @click="removeExistingReceipt = true">Remover</button>
                           </div>
                       </div>

                       <!-- Arquivo novo já selecionado -->
                       <div
                         v-else-if="selectedReceiptFile"
                         class="flex flex-1 items-center justify-between px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl"
                       >
                           <span class="text-sm text-gray-600 dark:text-gray-300 truncate">{{ selectedReceiptFile.name }}</span>
                           <button type="button" class="text-sm font-medium text-red-600 hover:text-red-700 hover:underline shrink-0 ml-3" @click="clearSelectedReceiptFile">Remover</button>
                       </div>

                       <!-- Dropzone (arrastar e soltar ou clicar) -->
                       <label
                         v-else
                         for="receipt-file-input"
                         class="flex flex-1 flex-col items-center justify-center gap-1 px-4 py-2 border-2 border-dashed rounded-xl cursor-pointer transition-colors"
                         :class="isDraggingReceipt ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/10' : 'border-gray-300 dark:border-gray-600 hover:border-brand-400 dark:hover:border-brand-500'"
                         @dragover.prevent="isDraggingReceipt = true"
                         @dragleave.prevent="isDraggingReceipt = false"
                         @drop.prevent="onReceiptDrop"
                       >
                           <svg class="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                               <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 16a4 4 0 01-1-7.874A5 5 0 0115.9 6L16 6a5 5 0 011 9.9M12 12v9m0-9l-3 3m3-3l3 3" />
                           </svg>
                           <span class="text-sm text-gray-600 dark:text-gray-300 text-center">
                               Arraste um arquivo aqui ou <span class="text-brand-600 dark:text-brand-400 font-medium">clique para selecionar</span>
                           </span>
                           <input
                             id="receipt-file-input"
                             ref="receiptFileInputRef"
                             type="file"
                             accept="image/jpeg,image/png,image/webp,application/pdf"
                             class="hidden"
                             @change="onReceiptFileSelected"
                           />
                       </label>
                       <p class="text-xs text-gray-500 mt-1">Imagem (JPG, PNG, WEBP) ou PDF, até 10MB.</p>
                    </div>
                </div>
                </div>
                </div>
                <!-- Footer Actions -->
                <div class="mt-1 flex justify-end gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="button"
                    class="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
                    @click="closeModal"
                    :disabled="loading"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    class="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-white bg-brand-600 border border-transparent rounded-lg hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    :disabled="loading"
                  >
                    <svg v-if="!loading" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                    </svg>
                    <span v-else class="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></span>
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
  initialAmount: {
      type: Number,
      default: null
  },
  initialDescription: {
      type: String,
      default: null
  },
  initialDate: {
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
    archived?: boolean;
    institutions?: {
        logo_base64?: string;
    };
}

interface CreditCard {
    id: string;
    name: string;
    brand?: string;
    archived?: boolean;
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
  installments: 1,
  // Path no bucket "receipts" (não é uma URL de verdade — bucket é privado,
  // a leitura é sempre via signed URL gerada na hora, ver viewReceipt()).
  receipt_url: null as string | null
});

// Anexo de recibo — upload só acontece no Salvar (evita arquivo órfão no
// storage se o usuário cancelar o modal antes de submeter).
const selectedReceiptFile = ref<File | null>(null);
const removeExistingReceipt = ref(false);
const RECEIPT_MAX_SIZE_BYTES = 10 * 1024 * 1024;
const RECEIPT_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

const formatCurrencyShort = (value: number) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
};

// UI State for Selection
const paymentMethod = ref(''); // 'account' | 'credit_card'
const accountSearch = ref('');
const destinationAccountSearch = ref('');
// IDs das 2 transações + linha de transfers ligadas à transferência em edição
// (transactions não guarda destination_account_id — só existe via a tabela
// transfers, que liga as 2 pontas). Usado pra popular "Conta de Destino" e
// pra decidir, no submit, se é update (edição) em vez de criar via RPC.
const editingTransferIds = ref<{ transferId: string; originTransactionId: string; destinationTransactionId: string } | null>(null);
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
    // Esconde contas arquivadas das opções, exceto a que já está selecionada
    // (edição de transação antiga não pode "perder" a conta no picker).
    let list = accounts.value.filter(acc => !acc.archived || acc.id === form.value.account_id);
    if (!accountSearch.value) return list;
    return list.filter(acc => acc.name.toLowerCase().includes(accountSearch.value.toLowerCase()));
});

const filteredDestinationAccounts = computed(() => {
    let list = accounts.value.filter(acc => !acc.archived || acc.id === form.value.destination_account_id);
    // Exclude source account from destination list
    if (form.value.account_id) {
        list = list.filter(a => a.id !== form.value.account_id);
    }

    if (!destinationAccountSearch.value) return list;
    return list.filter(acc => acc.name.toLowerCase().includes(destinationAccountSearch.value.toLowerCase()));
});

const filteredCreditCards = computed(() => {
    let list = creditCards.value.filter(card => !card.archived || card.id === form.value.credit_card_id);
    if (!creditCardSearch.value) return list;
    return list.filter(card => card.name.toLowerCase().includes(creditCardSearch.value.toLowerCase()));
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
        form.value.installments = 1; // parcelamento é conceito de cartão, não de conta
    } else if (paymentMethod.value === 'credit_card') {
        form.value.account_id = null;
        accountSearch.value = '';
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

const isDraggingReceipt = ref(false);
const receiptFileInputRef = ref<HTMLInputElement | null>(null);

const validateReceiptFile = (file: File): boolean => {
    if (!RECEIPT_ACCEPTED_TYPES.includes(file.type)) {
        showError('Formato inválido. Envie uma imagem (JPG, PNG, WEBP) ou PDF.');
        return false;
    }
    if (file.size > RECEIPT_MAX_SIZE_BYTES) {
        showError('Arquivo muito grande. Tamanho máximo: 10MB.');
        return false;
    }
    return true;
};

const onReceiptFileSelected = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    if (!file) {
        selectedReceiptFile.value = null;
        return;
    }
    if (!validateReceiptFile(file)) {
        input.value = '';
        return;
    }
    selectedReceiptFile.value = file;
};

const onReceiptDrop = (event: DragEvent) => {
    isDraggingReceipt.value = false;
    const file = event.dataTransfer?.files?.[0] || null;
    if (!file || !validateReceiptFile(file)) return;
    selectedReceiptFile.value = file;
};

const clearSelectedReceiptFile = () => {
    selectedReceiptFile.value = null;
    if (receiptFileInputRef.value) receiptFileInputRef.value.value = '';
};

// Bucket "receipts" é privado — link de visualização precisa de uma signed
// URL gerada na hora do clique (não dá pra guardar uma URL fixa funcional).
const viewReceipt = async (path: string) => {
    const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 60);
    if (error || !data) {
        showError('Não foi possível abrir o recibo.');
        return;
    }
    window.open(data.signedUrl, '_blank');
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
        if (form.value.type === 'transfer' && isEditing.value && editingTransferIds.value) {
             // Editar transferência = UPDATE direto nos 2 lados + na linha de
             // transfers. NÃO pode chamar create_transfer aqui — isso criaria
             // uma transferência NOVA duplicada, deixando a original intacta
             // (bug corrigido: o código antigo chamava create_transfer sempre,
             // mesmo editando).
             const { originTransactionId, destinationTransactionId, transferId } = editingTransferIds.value;
             const description = form.value.description || 'Transferência';

             const { error: originError } = await supabase
                .from('transactions')
                .update({
                    account_id: form.value.account_id,
                    amount: -Math.abs(form.value.amount),
                    date: form.value.date,
                    merchant_name: description,
                    notes: form.value.notes || null
                })
                .eq('id', originTransactionId);
             if (originError) throw originError;

             const { error: destError } = await supabase
                .from('transactions')
                .update({
                    account_id: form.value.destination_account_id,
                    amount: Math.abs(form.value.amount),
                    date: form.value.date,
                    merchant_name: description,
                    notes: form.value.notes || null
                })
                .eq('id', destinationTransactionId);
             if (destError) throw destError;

             const { error: transferError } = await supabase
                .from('transfers')
                .update({ description })
                .eq('id', transferId);
             if (transferError) throw transferError;

             success('Transferência atualizada com sucesso!');

        } else if (form.value.type === 'transfer') {
             // Handle Transfer via RPC
             const { error } = await supabase.rpc('create_transfer', {
                p_workspace_id: currentWorkspace.value.id,
                p_origin_account_id: form.value.account_id,
                p_destination_account_id: form.value.destination_account_id,
                p_amount: form.value.amount,
                p_date: form.value.date,
                p_description: form.value.description || 'Transferência',
                p_notes: form.value.notes || null,
             });

             if (error) throw error;
             success('Transferência realizada com sucesso!');

        } else if (form.value.type === 'expense' && form.value.installments > 1 && !isEditing.value) {
            // Compra parcelada (create_installment_transaction_card) — só
            // cartão de crédito (parcelamento não existe em conta bancária).
            // Gera 1 transação por parcela, cada uma na fatura do mês
            // correspondente, vinculadas por installment_group_id. Editar uma
            // parcela isolada não é suportado (campo Parcelas some no modo
            // edição, ver template).
            const { data: groupId, error } = await supabase.rpc('create_installment_transaction_card', {
                p_workspace_id: currentWorkspace.value.id,
                p_credit_card_id: form.value.credit_card_id,
                p_category_id: form.value.category_id || null,
                p_merchant_name: form.value.description,
                p_amount_total: form.value.amount,
                p_installments_count: form.value.installments,
                p_first_purchase_date: form.value.due_date || form.value.date,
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

                 // Handle Receipt
                 if (selectedReceiptFile.value) {
                     if (isEditing.value && props.transactionToEdit?.receipt_url) {
                         await supabase.storage.from('receipts').remove([props.transactionToEdit.receipt_url]);
                     }
                     const path = `${currentWorkspace.value.id}/${transactionId}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
                     const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
                     if (uploadError) throw uploadError;
                     await supabase.from('transactions').update({ receipt_url: path }).eq('id', transactionId);
                 } else if (removeExistingReceipt.value && props.transactionToEdit?.receipt_url) {
                     await supabase.storage.from('receipts').remove([props.transactionToEdit.receipt_url]);
                     await supabase.from('transactions').update({ receipt_url: null }).eq('id', transactionId);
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

            // Reseta os campos de busca (categoria/conta/cartão/destino) antes
            // de carregar os dados da transação editada — sem isso, texto
            // digitado numa abertura anterior do modal (ex: criar uma nova
            // transação e cancelar) ficava selecionado por engano se a
            // categoria/conta/cartão real da transação editada ainda não
            // tivesse carregado (lookup abaixo retorna undefined e o valor
            // antigo simplesmente não era sobrescrito).
            categorySearch.value = '';
            accountSearch.value = '';
            creditCardSearch.value = '';
            destinationAccountSearch.value = '';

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
                installments: 1,
                receipt_url: tx.receipt_url || null
            };
            editingTransferIds.value = null;
            selectedReceiptFile.value = null;
            removeExistingReceipt.value = false;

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

            // Transferência: account_id/destination_account_id não existem na
            // linha crua da transação (cada lado é uma transaction separada,
            // ligada via transfers.origin_transaction_id/destination_transaction_id).
            // Busca a outra ponta pra descobrir origem/destino de verdade —
            // sem isso "Conta de Destino" sempre ficava vazia, e "Conta de
            // Origem" mostrava a conta errada quando o usuário clicava editar
            // no lado de ENTRADA da transferência.
            if (tx.type === 'transfer') {
                (async () => {
                    const { data: transferRow } = await supabase
                        .from('transfers')
                        .select('id, origin_transaction_id, destination_transaction_id')
                        .or(`origin_transaction_id.eq.${tx.id},destination_transaction_id.eq.${tx.id}`)
                        .single();
                    if (!transferRow) return;

                    editingTransferIds.value = {
                        transferId: transferRow.id,
                        originTransactionId: transferRow.origin_transaction_id,
                        destinationTransactionId: transferRow.destination_transaction_id
                    };

                    const { data: sides } = await supabase
                        .from('transactions')
                        .select('id, account_id')
                        .in('id', [transferRow.origin_transaction_id, transferRow.destination_transaction_id]);
                    if (!sides) return;

                    const originSide = sides.find(s => s.id === transferRow.origin_transaction_id);
                    const destSide = sides.find(s => s.id === transferRow.destination_transaction_id);

                    form.value.account_id = originSide?.account_id ?? null;
                    form.value.destination_account_id = destSide?.account_id ?? null;

                    const originAcc = accounts.value.find(a => a.id === originSide?.account_id);
                    accountSearch.value = originAcc ? originAcc.name : '';

                    const destAcc = accounts.value.find(a => a.id === destSide?.account_id);
                    destinationAccountSearch.value = destAcc ? destAcc.name : '';
                })();
            }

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
            editingTransferIds.value = null;
            form.value = {
                type: props.initialType,
                amount: props.initialAmount ?? 0,
                description: props.initialDescription ?? '',
                date: props.initialDate || new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'), // YYYY-MM-DD in local time
                category_id: '',
                done: true,
                tags: [],
                notes: '',
                due_date: props.initialDate || new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'), // YYYY-MM-DD in local time
                fees: 0,
                account_id: props.initialAccountId || null,
                destination_account_id: null,
                credit_card_id: null,
                created_at: new Date().toISOString(),
                installments: 1,
                receipt_url: null
            };
            selectedReceiptFile.value = null;
            removeExistingReceipt.value = false;
            categorySearch.value = '';

            // Prefill vindo do "Reajustar Saldo" (Contas): tenta achar uma
            // categoria de ajuste já existente pro tipo — se não achar,
            // segue sem categoria (usuário escolhe na hora).
            if (props.initialDescription) {
                const match = categories.value.find(c =>
                    c.type === props.initialType && c.name.toLowerCase().includes('ajuste')
                );
                if (match) {
                    form.value.category_id = match.id;
                    categorySearch.value = match.name;
                }
            }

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
