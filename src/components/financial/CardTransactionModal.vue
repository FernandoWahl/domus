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
                  {{ isEditing ? 'Editar Transação de Cartão' : 'Nova Transação de Cartão' }}
                </DialogTitle>
                <button @click="closeModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
                  <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <!-- Type Toggle: Despesa / Estorno -->
              <div class="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl mb-6">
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
                  @click="form.type = 'income'"
                  class="flex-1 py-2 text-sm font-medium rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
                  :class="form.type === 'income' ? 'bg-white dark:bg-gray-700 text-green-600 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
                >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                    Estorno
                </button>
              </div>

              <!-- Form -->
              <form @submit.prevent="handleSubmit" class="flex-1 flex flex-col min-h-0 space-y-4">
                <div class="flex-1 overflow-y-auto pr-2 custom-scrollbar -mr-2">
                  <div class="space-y-4">
                <!-- Grupo: Valor / Descrição -->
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
                        required
                        placeholder="Ex: Supermercado, Estorno de compra..."
                        class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
                      />
                    </div>
                </div>

                <!-- Grupo: Vencimento / Categoria / Juros -->
                <div class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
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

                <!-- Parcelas (só despesa, só criação — estorno e edição não parcelam) -->
                <div
                  class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4"
                  v-if="form.type === 'expense' && !isEditing"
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

                <!-- Cartão de Crédito -->
                <div class="mt-4">
                     <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cartão de Crédito</label>

                     <!-- Travado (preset via botão "Adicionar Despesa/Estorno" de um cartão específico) -->
                     <div
                       v-if="presetCreditCardId"
                       class="h-11 w-full flex items-center gap-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 px-4 text-sm text-gray-800 dark:text-white/90"
                     >
                        <VIcon :name="getBrandIcon(getSelectedCreditCard()?.brand || '')" class="w-5 h-5 text-gray-600 dark:text-gray-300" />
                        {{ getSelectedCreditCard()?.name || 'Carregando...' }}
                     </div>

                     <!-- Busca (aberto pelo "+" geral — usuário escolhe o cartão) -->
                     <div v-else class="relative">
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

                <!-- Fatura (parcelamento decide as faturas sozinho, não mostra aqui) -->
                <div class="mt-4" v-if="!(form.type === 'expense' && form.installments > 1)">
                     <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Fatura</label>
                     <select
                       v-model="selectedInvoiceKey"
                       required
                       :disabled="!form.credit_card_id"
                       class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11 disabled:opacity-50 disabled:cursor-not-allowed"
                     >
                        <option value="" disabled>{{ form.credit_card_id ? 'Selecione a fatura' : 'Selecione o cartão primeiro' }}</option>
                        <option v-for="opt in invoiceOptions" :key="opt.key" :value="opt.key">{{ invoiceOptionLabel(opt) }}</option>
                     </select>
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
                    <div class="col-span-1">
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
                <div class="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div class="flex flex-col">
                       <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Observações</label>
                       <textarea
                         v-model="form.notes"
                         rows="3"
                         class="w-full flex-1 px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:text-white resize-none"
                         placeholder="Detalhes adicionais..."
                       ></textarea>
                    </div>

                    <div class="flex flex-col">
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
                         for="card-receipt-file-input"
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
                             id="card-receipt-file-input"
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

                <!-- Confirmação: fatura escolhida não está aberta -->
                <div
                  v-if="pendingConfirmClosedInvoice"
                  class="mt-3 p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 text-sm text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3"
                >
                  <span>Essa fatura já está {{ selectedInvoiceStatusLabel }}. Lançar mesmo assim?</span>
                  <div class="flex gap-3 shrink-0">
                    <button type="button" @click="pendingConfirmClosedInvoice = false" class="text-sm font-medium underline">Cancelar</button>
                    <button type="button" @click="confirmClosedInvoiceAndSubmit" class="px-3 py-1 text-sm font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700">Sim, lançar</button>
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
                    {{ isEditing ? 'Salvar Alterações' : (form.type === 'expense' ? 'Criar Despesa' : 'Criar Estorno') }}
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

// Modal dedicado de Despesa/Estorno de Cartão — cópia trimada de
// TransactionModal.vue (sem conta/transferência/método de pagamento, sempre
// cartão de crédito). Grava direto na tabela `transactions` (mesma tabela,
// nada de RPC nova) mas resolve invoice_id via get_or_create_invoice_for_card
// (já existente) e ajusta invoices.total_amount manualmente — gap que o
// TransactionModal original nunca fechou pro caso não-parcelado.
const props = defineProps({
  isOpen: Boolean,
  initialType: {
    type: String as () => 'expense' | 'income',
    default: 'expense'
  },
  presetCreditCardId: {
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
  transactionToEdit: {
    type: Object,
    default: null
  }
});

const emit = defineEmits(['close', 'save']);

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
    color: string;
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
    category_id: string | null;
    workspace_id: string;
    type: 'income' | 'expense';
    done: boolean;
    account_id: null;
    credit_card_id: string;
    invoice_id: string;
    notes: string;
    due_date: string | null;
    fees: number;
    created_at: string;
}

// State
const loading = ref(false);
const categories = ref<Category[]>([]);
const availableTags = ref<Tag[]>([]);
const creditCards = ref<CreditCard[]>([]);

const form = ref({
  type: 'expense' as 'income' | 'expense',
  amount: 0,
  description: '',
  date: new Date().toISOString().split('T')[0],
  category_id: '',
  done: true,
  tags: [] as string[],
  notes: '',
  due_date: '',
  fees: 0,
  credit_card_id: '' as string | null,
  created_at: new Date().toISOString(),
  installments: 1,
  receipt_url: null as string | null
});

const selectedReceiptFile = ref<File | null>(null);
const removeExistingReceipt = ref(false);
const RECEIPT_MAX_SIZE_BYTES = 10 * 1024 * 1024;
const RECEIPT_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

const formatCurrencyShort = (value: number) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
};

const creditCardSearch = ref('');
const showCreditCardDropdown = ref(false);

interface InvoiceOption {
    key: string;
    month: number;
    year: number;
    id: string | null;
    status: string | null;
    total_amount: number | null;
}

const invoiceOptions = ref<InvoiceOption[]>([]);
const selectedInvoiceKey = ref('');
const pendingConfirmClosedInvoice = ref(false);
const confirmedClosedInvoice = ref(false);

const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const invoiceStatusLabel = (status: string | null) => {
    if (status === 'closed') return 'fechada';
    if (status === 'paid') return 'paga';
    return 'aberta';
};

const invoiceOptionLabel = (opt: InvoiceOption) => {
    const base = `${MONTH_NAMES[opt.month - 1]}/${opt.year}`;
    if (!opt.id) return `${base} — nova fatura`;
    const amount = opt.total_amount != null ? ` · ${formatCurrencyShort(opt.total_amount)}` : '';
    return `${base} — ${invoiceStatusLabel(opt.status)}${amount}`;
};

const selectedInvoiceOption = computed(() => invoiceOptions.value.find(o => o.key === selectedInvoiceKey.value) || null);
const selectedInvoiceStatusLabel = computed(() => invoiceStatusLabel(selectedInvoiceOption.value?.status ?? null));

// Janela de 12 meses pra trás / 12 pra frente relativa a HOJE (não à data
// escolhida no form) — busca as faturas já existentes desse cartão e monta
// as 25 opções, marcando "nova fatura" onde ainda não existe.
const loadInvoiceOptions = async (cardId: string | null, preselectInvoiceId?: string | null) => {
    invoiceOptions.value = [];
    selectedInvoiceKey.value = '';
    if (!cardId) return;

    const { data } = await supabase
        .from('invoices')
        .select('id, month, year, status, total_amount')
        .eq('credit_card_id', cardId);
    const existing = new Map((data || []).map((inv: any) => [`${inv.year}-${inv.month}`, inv]));

    const today = new Date();
    const options: InvoiceOption[] = [];
    for (let offset = -12; offset <= 12; offset++) {
        const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
        const month = d.getMonth() + 1;
        const year = d.getFullYear();
        const key = `${year}-${month}`;
        const inv = existing.get(key);
        options.push({
            key,
            month,
            year,
            id: inv?.id ?? null,
            status: inv?.status ?? null,
            total_amount: inv?.total_amount ?? null,
        });
    }

    // Transação sendo editada pode ter fatura fora da janela de 25 meses
    // (caso raro) — injeta como opção extra pra não desaparecer do form.
    if (preselectInvoiceId && !options.some(o => o.id === preselectInvoiceId)) {
        const { data: outlier } = await supabase
            .from('invoices')
            .select('id, month, year, status, total_amount')
            .eq('id', preselectInvoiceId)
            .maybeSingle();
        if (outlier) {
            options.unshift({
                key: `${outlier.year}-${outlier.month}`,
                month: outlier.month,
                year: outlier.year,
                id: outlier.id,
                status: outlier.status,
                total_amount: outlier.total_amount,
            });
        }
    }

    invoiceOptions.value = options;
    if (preselectInvoiceId) {
        const match = options.find(o => o.id === preselectInvoiceId);
        if (match) selectedInvoiceKey.value = match.key;
    } else {
        // Transação nova — pré-seleciona a fatura aberta atual do cartão
        // (mesma RPC de resolução de período usada em Statement/Transactions),
        // não o mês calendário de hoje (que pode já ter fechado).
        const { data: currentInvoiceId } = await supabase.rpc('get_or_create_invoice_for_card', {
            p_card_id: cardId,
            p_date: new Date().toISOString().split('T')[0],
        });
        if (currentInvoiceId) {
            const match = options.find(o => o.id === currentInvoiceId);
            if (match) {
                selectedInvoiceKey.value = match.key;
            } else {
                const { data: current } = await supabase
                    .from('invoices')
                    .select('id, month, year, status, total_amount')
                    .eq('id', currentInvoiceId)
                    .maybeSingle();
                if (current) {
                    const key = `${current.year}-${current.month}`;
                    invoiceOptions.value = [
                        { key, month: current.month, year: current.year, id: current.id, status: current.status, total_amount: current.total_amount },
                        ...invoiceOptions.value,
                    ];
                    selectedInvoiceKey.value = key;
                }
            }
        }
    }
};

const amountInput = ref<HTMLInputElement | null>(null);

const isEditing = computed(() => !!props.transactionToEdit);

const flatpickrConfig = {
  dateFormat: 'Y-m-d',
  altInput: true,
  altFormat: 'd/m/Y',
  wrap: false,
  static: false,
  position: 'auto' as const,
  allowInput: true,
  locale: Portuguese,
};

const launchDateConfig = {
    ...flatpickrConfig,
    enableTime: true,
    time_24hr: true,
    dateFormat: 'Y-m-d H:i',
    altFormat: 'd/m/Y H:i'
};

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

const showCategoryDropdown = ref(false);
const categorySearch = ref('');
const filteredCategories = ref<Category[]>([]);

const formattedAmount = computed(() => {
    if (!form.value.amount) return '';
    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(form.value.amount);
});

const formattedFees = computed(() => {
    if (!form.value.fees) return '';
    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(form.value.fees);
});

const availableCategories = computed(() => {
    return categories.value.filter(cat => cat.type === form.value.type);
});

const filteredCreditCards = computed(() => {
    let list = creditCards.value.filter(card => !card.archived || card.id === form.value.credit_card_id);
    if (!creditCardSearch.value) return list;
    return list.filter(card => card.name.toLowerCase().includes(creditCardSearch.value.toLowerCase()));
});

const filterCategories = () => {
    const search = categorySearch.value.toLowerCase();

    if (!search) {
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
    loadInvoiceOptions(form.value.credit_card_id);
};

const filterCreditCards = () => {
    // Lógica no computed
};

const hideCreditCardDropdown = () => {
    setTimeout(() => { showCreditCardDropdown.value = false; }, 200);
};

const getBrandIcon = (brand: string) => {
    return `fa-cc-${brand?.toLowerCase() || 'visa'}`;
};

const handleAmountInput = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const value = input.value;
    const numbers = value.replace(/\D/g, '');
    form.value.amount = numbers ? parseInt(numbers) / 100 : 0;

    if (value !== formattedAmount.value) {
        input.value = formattedAmount.value;
    }
};

const handleFeesInput = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const value = input.value;
    const numbers = value.replace(/\D/g, '');
    form.value.fees = numbers ? parseInt(numbers) / 100 : 0;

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

const viewReceipt = async (path: string) => {
    const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 60);
    if (error || !data) {
        showError('Não foi possível abrir o recibo.');
        return;
    }
    window.open(data.signedUrl, '_blank');
};

// Fatura escolhida no seletor — se já existe, usa o id direto; senão pega/cria
// via get_or_create_invoice_for_card_period (RPC que resolve por mês/ano
// direto, sem inferir de uma data de compra).
const getInvoiceIdForSubmit = async (): Promise<string> => {
    const opt = selectedInvoiceOption.value;
    if (!opt) throw new Error('Selecione a fatura.');
    if (opt.id) return opt.id;
    const { data, error } = await supabase.rpc('get_or_create_invoice_for_card_period', {
        p_card_id: form.value.credit_card_id,
        p_month: opt.month,
        p_year: opt.year
    });
    if (error) throw error;
    return data;
};

// invoices.total_amount não tem trigger automático — todo insert/edição de
// transação de cartão precisa ajustar manualmente (mesmo padrão de
// create_credit_card_complete/create_installment_transaction_card/seed).
const adjustInvoiceTotal = async (invoiceId: string | null, delta: number) => {
    if (!invoiceId || !delta) return;
    const { data: invoiceRow, error: readErr } = await supabase
        .from('invoices')
        .select('total_amount')
        .eq('id', invoiceId)
        .single();
    if (readErr) throw readErr;
    const { error: updErr } = await supabase
        .from('invoices')
        .update({ total_amount: Number(invoiceRow.total_amount) + delta })
        .eq('id', invoiceId);
    if (updErr) throw updErr;
};

// Estorno reduz o que se deve na fatura — despesa soma.
const signedAmount = (type: 'income' | 'expense', amount: number) => (type === 'expense' ? amount : -amount);

const handleSubmit = async () => {
    if (!currentWorkspace.value || !user.value) return;

    if (!form.value.amount) {
         showError('Por favor, informe o valor.');
         return;
    }
    if (!form.value.description) {
        showError('Por favor, informe a descrição.');
        return;
    }
    if (!form.value.category_id) {
        showError('Por favor, selecione uma categoria.');
        return;
    }
    if (!form.value.credit_card_id) {
        showError('Selecione um cartão de crédito.');
        return;
    }
    if (form.value.installments > 1 && (!Number.isInteger(form.value.installments) || form.value.installments > 60)) {
        showError('Número de parcelas inválido (máximo 60).');
        return;
    }

    const isInstallmentPurchase = form.value.type === 'expense' && form.value.installments > 1 && !isEditing.value;

    if (!isInstallmentPurchase) {
        if (!selectedInvoiceKey.value) {
            showError('Selecione a fatura.');
            return;
        }
        if (selectedInvoiceOption.value?.status && selectedInvoiceOption.value.status !== 'open' && !confirmedClosedInvoice.value) {
            pendingConfirmClosedInvoice.value = true;
            return;
        }
    }

    loading.value = true;
    try {
        if (isInstallmentPurchase) {
            // Compra parcelada — mesma RPC já usada em TransactionModal.vue,
            // sem nenhuma mudança nela.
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
        } else if (isEditing.value && props.transactionToEdit) {
            const tx = props.transactionToEdit;
            const oldInvoiceId: string | null = tx.invoice_id || null;
            const oldSignedAmount = tx.invoice_id ? signedAmount(tx.type, Math.abs(tx.amount)) : 0;

            const newInvoiceId = await getInvoiceIdForSubmit();
            const newSignedAmount = signedAmount(form.value.type, form.value.amount);

            const payload: TransactionPayload = {
                amount: form.value.amount,
                merchant_name: form.value.description,
                date: form.value.date,
                category_id: form.value.category_id || null,
                workspace_id: currentWorkspace.value.id,
                type: form.value.type,
                done: form.value.done,
                account_id: null,
                credit_card_id: form.value.credit_card_id,
                invoice_id: newInvoiceId,
                notes: form.value.notes,
                due_date: form.value.due_date || null,
                fees: form.value.fees || 0,
                created_at: form.value.created_at
            };

            const { error } = await supabase.from('transactions').update(payload).eq('id', tx.id);
            if (error) throw error;

            if (oldInvoiceId && oldInvoiceId === newInvoiceId) {
                await adjustInvoiceTotal(newInvoiceId, newSignedAmount - oldSignedAmount);
            } else {
                if (oldInvoiceId) await adjustInvoiceTotal(oldInvoiceId, -oldSignedAmount);
                await adjustInvoiceTotal(newInvoiceId, newSignedAmount);
            }

            await supabase.from('transaction_tags').delete().eq('transaction_id', tx.id);
            if (form.value.tags.length > 0) {
                const tagInserts = form.value.tags.map(tagId => ({ transaction_id: tx.id, tag_id: tagId }));
                await supabase.from('transaction_tags').insert(tagInserts);
            }

            if (selectedReceiptFile.value) {
                if (props.transactionToEdit?.receipt_url) {
                    await supabase.storage.from('receipts').remove([props.transactionToEdit.receipt_url]);
                }
                const path = `${currentWorkspace.value.id}/${tx.id}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
                const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
                if (uploadError) throw uploadError;
                await supabase.from('transactions').update({ receipt_url: path }).eq('id', tx.id);
            } else if (removeExistingReceipt.value && props.transactionToEdit?.receipt_url) {
                await supabase.storage.from('receipts').remove([props.transactionToEdit.receipt_url]);
                await supabase.from('transactions').update({ receipt_url: null }).eq('id', tx.id);
            }

            success('Transação atualizada com sucesso!');
        } else {
            // Criação normal (1x, não editando) — resolve a fatura e ajusta
            // total_amount na mão (mesmo padrão das outras RPCs de cartão).
            const invoiceId = await getInvoiceIdForSubmit();

            const payload: TransactionPayload = {
                amount: form.value.amount,
                merchant_name: form.value.description,
                date: form.value.date,
                category_id: form.value.category_id || null,
                workspace_id: currentWorkspace.value.id,
                type: form.value.type,
                done: form.value.done,
                account_id: null,
                credit_card_id: form.value.credit_card_id,
                invoice_id: invoiceId,
                notes: form.value.notes,
                due_date: form.value.due_date || null,
                fees: form.value.fees || 0,
                created_at: form.value.created_at
            };

            const { data, error } = await supabase.from('transactions').insert(payload).select('id').single();
            if (error) throw error;
            const transactionId = data.id;

            await adjustInvoiceTotal(invoiceId, signedAmount(form.value.type, form.value.amount));

            if (form.value.tags.length > 0) {
                const tagInserts = form.value.tags.map(tagId => ({ transaction_id: transactionId, tag_id: tagId }));
                await supabase.from('transaction_tags').insert(tagInserts);
            }

            if (selectedReceiptFile.value) {
                const path = `${currentWorkspace.value.id}/${transactionId}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
                const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
                if (uploadError) throw uploadError;
                await supabase.from('transactions').update({ receipt_url: path }).eq('id', transactionId);
            }

            success(form.value.type === 'expense' ? 'Despesa de cartão criada com sucesso!' : 'Estorno de cartão criado com sucesso!');
        }

        emit('save');
        closeModal();

    } catch (err: unknown) {
        console.error('Error saving card transaction:', err);
        const errorMessage = err instanceof Error ? err.message : String(err);
        showError('Erro ao salvar transação: ' + errorMessage);
    } finally {
        loading.value = false;
    }
};

const confirmClosedInvoiceAndSubmit = () => {
    confirmedClosedInvoice.value = true;
    pendingConfirmClosedInvoice.value = false;
    handleSubmit();
};

onMounted(() => {
    fetchDependencies();
});

watch(() => props.isOpen, (newVal) => {
    if (newVal) {
        pendingConfirmClosedInvoice.value = false;
        confirmedClosedInvoice.value = false;

        if (props.transactionToEdit) {
            const tx = props.transactionToEdit;

            categorySearch.value = '';
            creditCardSearch.value = '';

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
                credit_card_id: props.presetCreditCardId || tx.credit_card_id,
                created_at: tx.created_at || new Date().toISOString(),
                installments: 1,
                receipt_url: tx.receipt_url || null
            };
            selectedReceiptFile.value = null;
            removeExistingReceipt.value = false;

            const cat = categories.value.find(c => c.id === tx.category_id);
            if (cat) categorySearch.value = cat.name;

            const card = creditCards.value.find(c => c.id === form.value.credit_card_id);
            if (card) creditCardSearch.value = card.name;

            loadInvoiceOptions(form.value.credit_card_id, tx.invoice_id);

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
            form.value = {
                type: props.initialType,
                amount: props.initialAmount ?? 0,
                description: props.initialDescription ?? '',
                date: new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'),
                category_id: '',
                done: true,
                tags: [],
                notes: '',
                due_date: new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'),
                fees: 0,
                credit_card_id: props.presetCreditCardId || null,
                created_at: new Date().toISOString(),
                installments: 1,
                receipt_url: null
            };
            selectedReceiptFile.value = null;
            removeExistingReceipt.value = false;
            categorySearch.value = '';
            creditCardSearch.value = '';

            if (props.presetCreditCardId) {
                const card = creditCards.value.find(c => c.id === props.presetCreditCardId);
                if (card) creditCardSearch.value = card.name;
            }

            loadInvoiceOptions(form.value.credit_card_id);

            // Prefill vindo do "Reajustar Fatura" (Cartões): tenta achar uma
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
        }

        filterCategories();
        setTimeout(() => amountInput.value?.focus(), 100);
    }
});

watch(() => form.value.type, () => {
    // Estorno tem categoria global dedicada ("Estorno", income) — pré-seleciona
    // como default (usuário ainda pode trocar), evita ter que caçar na lista.
    const estornoCategory = form.value.type !== 'expense'
        ? categories.value.find(c => c.name === 'Estorno' && c.type === 'income')
        : null;
    form.value.category_id = estornoCategory?.id || '';
    categorySearch.value = estornoCategory ? estornoCategory.name : '';
    filterCategories();

    if (form.value.type !== 'expense') {
        form.value.installments = 1;
    }
});

watch(selectedInvoiceKey, () => {
    pendingConfirmClosedInvoice.value = false;
    confirmedClosedInvoice.value = false;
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
