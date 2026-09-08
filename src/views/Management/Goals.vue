<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Objetivos" />
    <div class="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/[0.03] lg:p-6">
      <!-- Header -->
      <div class="mb-6 space-y-4">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Defina metas de valor com prazo e acompanhe o progresso — por conta vinculada ou por depósitos manuais.
        </p>

        <!-- Toggle Em andamento / Realizados -->
        <div class="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl w-fit">
          <button
            type="button"
            @click="statusTab = 'progress'"
            class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
            :class="statusTab === 'progress' ? 'bg-white dark:bg-gray-700 text-brand-600 dark:text-brand-400 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
          >
            Em andamento
            <span class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-600 rounded-full">{{ inProgressGoals.length }}</span>
          </button>
          <button
            type="button"
            @click="statusTab = 'done'"
            class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
            :class="statusTab === 'done' ? 'bg-white dark:bg-gray-700 text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
          >
            Realizados
            <span class="ml-1.5 px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-600 rounded-full">{{ doneGoals.length }}</span>
          </button>
        </div>
      </div>

      <div v-if="loading" class="flex items-center justify-center py-12">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500"></div>
      </div>

      <div v-else-if="filteredGoals.length === 0" class="text-center py-12">
        <svg class="w-12 h-12 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <h3 class="text-lg font-medium text-gray-900 dark:text-white mb-2">
          {{ statusTab === 'progress' ? 'Nenhum objetivo em andamento' : 'Nenhum objetivo realizado ainda' }}
        </h3>
        <p class="text-gray-500 dark:text-gray-400">Use o botão "+" pra criar o primeiro.</p>
      </div>

      <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div
          v-for="g in filteredGoals"
          :key="g.id"
          class="p-4 bg-gray-50 rounded-xl dark:bg-gray-800/50 border border-gray-100 dark:border-gray-700"
        >
          <div class="flex items-start justify-between mb-3">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                :style="{ backgroundColor: (g.color || '#6b7280') + '33' }"
              >
                <VIcon :name="g.icon_slug || 'md-flag'" class="w-4.5 h-4.5" :style="{ color: g.color || '#6b7280' }" />
              </div>
              <div class="min-w-0">
                <h4 class="font-medium text-gray-900 dark:text-white truncate">{{ g.name }}</h4>
                <p class="text-xs text-gray-400 truncate">
                  {{ g.mode === 'account' ? `Conta: ${accountName(g.account_id)}` : 'Depósitos manuais' }}
                </p>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button v-if="g.mode === 'deposits'" @click="openDepositsListModal(g)" class="p-1.5 text-gray-400 hover:text-brand-500" title="Ver depósitos">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h7" /></svg>
              </button>
              <button @click="openEditModal(g)" class="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" title="Editar">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
              </button>
              <button @click="confirmDelete(g)" class="p-1.5 text-gray-400 hover:text-red-500" title="Excluir">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              </button>
            </div>
          </div>

          <p v-if="g.description" class="text-xs text-gray-500 dark:text-gray-400 mb-2 truncate">{{ g.description }}</p>

          <div class="grid grid-cols-2 gap-2 text-xs mb-2">
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Atual</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(currentAmount(g)) }}</span>
            </div>
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Meta</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(g.target_amount) }}</span>
            </div>
          </div>

          <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2">
            <div
              class="h-2 rounded-full transition-all duration-300"
              :class="isDone(g) ? 'bg-emerald-500' : 'bg-brand-500'"
              :style="{ width: `${Math.min(percentage(g), 100)}%` }"
            ></div>
          </div>

          <p v-if="g.target_date" class="text-xs text-gray-400">Até {{ formatShortDate(g.target_date) }}</p>
        </div>
      </div>
    </div>

    <!-- FAB Novo Objetivo -->
    <button
      @click="openCreateModal"
      class="fixed bottom-6 right-6 w-14 h-14 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center justify-center z-50 group"
      title="Novo Objetivo"
    >
      <svg class="w-6 h-6 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
      </svg>
    </button>

    <!-- Modal Criar/Editar Objetivo -->
    <div v-if="modal.show" class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999">
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" aria-hidden="true" @click="closeModal"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-full max-w-3xl relative z-10 max-h-[85vh] overflow-y-auto">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
            {{ modal.isEdit ? 'Editar Objetivo' : 'Novo Objetivo' }}
          </h3>
          <button @click="closeModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <form @submit.prevent="saveGoal" class="space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 md:items-start">
            <div class="md:col-span-2">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
              <input
                v-model="modal.form.name"
                type="text"
                required
                placeholder="Ex: Viagem, Reserva de emergência..."
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Como acompanhar o progresso</label>
              <div class="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl w-fit">
                <button
                  type="button"
                  @click="modal.form.mode = 'deposits'"
                  class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
                  :class="modal.form.mode === 'deposits' ? 'bg-white dark:bg-gray-700 text-brand-600 dark:text-brand-400 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
                >
                  Depósitos manuais
                </button>
                <button
                  type="button"
                  @click="modal.form.mode = 'account'"
                  class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
                  :class="modal.form.mode === 'account' ? 'bg-white dark:bg-gray-700 text-brand-600 dark:text-brand-400 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
                >
                  Vincular a uma conta
                </button>
              </div>
            </div>

            <IconSelector v-model="modal.form.icon_slug" />

            <div v-if="modal.form.mode === 'account'">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta</label>
              <select
                v-model="modal.form.account_id"
                required
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              >
                <option value="" disabled>Selecione uma conta</option>
                <option v-for="acc in accounts" :key="acc.id" :value="acc.id">{{ acc.name }}</option>
              </select>
              <p class="text-xs text-gray-500 mt-1">O progresso é o saldo real dessa conta — todas as transações contam.</p>
            </div>

            <div v-else>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Saldo inicial</label>
              <div class="relative">
                <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">R$</span>
                <input
                  type="text"
                  :value="formattedInitialBalance"
                  @input="handleInitialBalanceInput"
                  placeholder="0,00"
                  class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[38px] pr-[50px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                />
                <button @click="openCalculator('initial_balance')" type="button" class="absolute right-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300">
                  <VIcon name="fa-calculator" class="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cor (opcional)</label>
              <div class="flex items-center gap-3">
                <input v-model="modal.form.color" type="color" class="w-12 h-10 border border-gray-300 rounded-lg cursor-pointer dark:border-gray-600" />
                <input
                  v-model="modal.form.color"
                  type="text"
                  placeholder="#f59e0b"
                  class="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Meta</label>
              <div class="relative">
                <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">R$</span>
                <input
                  type="text"
                  :value="formattedTargetAmount"
                  @input="handleTargetAmountInput"
                  placeholder="0,00"
                  required
                  class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[38px] pr-[50px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                />
                <button @click="openCalculator('target_amount')" type="button" class="absolute right-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300">
                  <VIcon name="fa-calculator" class="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data que espera alcançar</label>
              <div class="relative">
                <flat-pickr
                  v-model="modal.form.target_date"
                  :config="flatpickrConfig"
                  class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
                  placeholder="dd/mm/aaaa"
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

            <div class="md:col-span-2">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Motivação</label>
              <textarea
                v-model="modal.form.motivation"
                rows="2"
                placeholder="Por que esse objetivo importa pra você?"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              ></textarea>
            </div>
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <button type="button" @click="closeModal" class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
              Cancelar
            </button>
            <button type="submit" :disabled="modal.loading" class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50">
              {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar Objetivo') }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal Lista de Depósitos -->
    <div v-if="depositsListModal.show" class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999">
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" aria-hidden="true" @click="closeDepositsListModal"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-full max-w-lg relative z-10 max-h-[85vh] overflow-y-auto">
        <div class="flex items-center justify-between mb-4">
          <div class="min-w-0">
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">Depósitos</h3>
            <p class="text-sm text-gray-400 truncate">{{ depositsListModal.goal?.name }}</p>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button @click="openDepositModal(depositsListModal.goal!)" class="p-1.5 text-gray-400 hover:text-brand-500" title="Novo depósito">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" /></svg>
            </button>
            <button @click="closeDepositsListModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
        </div>

        <div v-if="depositsListModal.loading" class="flex items-center justify-center py-8">
          <div class="animate-spin rounded-full h-6 w-6 border-b-2 border-brand-500"></div>
        </div>

        <div v-else-if="depositsListModal.deposits.length === 0" class="text-center py-8 text-sm text-gray-500 dark:text-gray-400">
          Nenhum depósito registrado ainda.
        </div>

        <div v-else class="space-y-2">
          <div
            v-for="d in depositsListModal.deposits"
            :key="d.id"
            class="flex items-center justify-between gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-700"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold" :class="d.is_withdrawal ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'">
                  {{ d.is_withdrawal ? '-' : '+' }}{{ formatCurrency(d.amount) }}
                </span>
                <span class="text-xs text-gray-400">{{ formatShortDate(d.date) }}</span>
              </div>
              <p v-if="d.notes" class="text-xs text-gray-500 dark:text-gray-400 truncate">{{ d.notes }}</p>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button @click="openEditDepositModal(depositsListModal.goal!, d)" class="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" title="Editar">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
              </button>
              <button @click="confirmDeleteDeposit(d)" class="p-1.5 text-gray-400 hover:text-red-500" title="Excluir">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Depositar -->
    <div v-if="depositModal.show" class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999">
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" aria-hidden="true" @click="closeDepositModal"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <div class="min-w-0">
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ depositModal.isEdit ? 'Editar depósito' : 'Novo depósito' }}</h3>
            <p class="text-sm text-gray-400 truncate">{{ depositModal.goal?.name }}</p>
          </div>
          <button @click="closeDepositModal" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <form @submit.prevent="saveDeposit" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tipo</label>
            <div class="flex p-1 bg-gray-100 dark:bg-gray-800 rounded-xl w-fit">
              <button
                type="button"
                @click="depositModal.form.is_withdrawal = false"
                class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
                :class="!depositModal.form.is_withdrawal ? 'bg-white dark:bg-gray-700 text-emerald-600 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
              >
                Entrada
              </button>
              <button
                type="button"
                @click="depositModal.form.is_withdrawal = true"
                class="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200"
                :class="depositModal.form.is_withdrawal ? 'bg-white dark:bg-gray-700 text-red-500 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400'"
              >
                Saída
              </button>
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Valor</label>
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">R$</span>
              <input
                type="text"
                :value="formattedDepositAmount"
                @input="handleDepositAmountInput"
                placeholder="0,00"
                required
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[38px] pr-[50px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              <button @click="openCalculator('deposit_amount')" type="button" class="absolute right-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300">
                <VIcon name="fa-calculator" class="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data</label>
            <div class="relative">
              <flat-pickr
                v-model="depositModal.form.date"
                :config="flatpickrConfig"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
                placeholder="dd/mm/aaaa"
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
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Observação</label>
            <textarea
              v-model="depositModal.form.notes"
              rows="2"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            ></textarea>
          </div>

          <div class="flex justify-end gap-3 pt-4">
            <button type="button" @click="closeDepositModal" class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
              Cancelar
            </button>
            <button type="submit" :disabled="depositModal.loading" class="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50">
              {{ depositModal.loading ? 'Salvando...' : 'Salvar' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal Confirmação de Exclusão de Depósito -->
    <div v-if="depositDeleteModal.show" class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999">
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" aria-hidden="true" @click="depositDeleteModal.show = false"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-red-600 dark:text-red-400">Excluir Depósito</h3>
          <button @click="depositDeleteModal.show = false" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div class="mb-6">
          <p class="text-gray-700 dark:text-gray-300 mb-2">Tem certeza que deseja excluir este depósito:</p>
          <p class="font-semibold text-gray-900 dark:text-white">
            {{ depositDeleteModal.deposit?.is_withdrawal ? '-' : '+' }}{{ formatCurrency(depositDeleteModal.deposit?.amount || 0) }}
            <span class="text-sm text-gray-400 font-normal">— {{ depositDeleteModal.deposit ? formatShortDate(depositDeleteModal.deposit.date) : '' }}</span>
          </p>
          <p class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita.</p>
        </div>
        <div class="flex justify-end gap-3">
          <button @click="depositDeleteModal.show = false" class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
            Cancelar
          </button>
          <button @click="deleteDeposit" :disabled="depositDeleteModal.loading" class="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50">
            {{ depositDeleteModal.loading ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Modal Confirmação de Exclusão -->
    <div v-if="deleteModal.show" class="fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999">
      <div class="fixed inset-0 h-full w-full bg-black/70 backdrop-blur-sm" aria-hidden="true" @click="deleteModal.show = false"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-96 max-w-[90vw] relative z-10">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-red-600 dark:text-red-400">Excluir Objetivo</h3>
          <button @click="deleteModal.show = false" class="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div class="mb-6">
          <p class="text-gray-700 dark:text-gray-300 mb-2">Tem certeza que deseja excluir o objetivo:</p>
          <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.goal?.name }}"</p>
          <p class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita — os depósitos registrados também serão apagados.</p>
        </div>
        <div class="flex justify-end gap-3">
          <button @click="deleteModal.show = false" class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
            Cancelar
          </button>
          <button @click="deleteGoal" :disabled="deleteModal.loading" class="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50">
            {{ deleteModal.loading ? 'Excluindo...' : 'Excluir' }}
          </button>
        </div>
      </div>
    </div>
  </AdminLayout>

  <Calculator
    :show="showCalculator"
    :initial-value="currentCalculatorValue"
    @close="closeCalculator"
    @confirm="confirmCalculatorValue"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import IconSelector from "@/components/common/IconSelector.vue";
import Calculator from "@/components/common/Calculator.vue";
import flatPickr from "vue-flatpickr-component";
import { Portuguese } from "flatpickr/dist/l10n/pt.js";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { storeToRefs } from "pinia";

const flatpickrConfig = {
  dateFormat: "Y-m-d",
  altInput: true,
  altFormat: "d/m/Y",
  wrap: false,
  static: false,
  position: "auto" as const,
  allowInput: true,
  locale: Portuguese,
};

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success, error } = useNotification();

interface Goal {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon_slug: string | null;
  mode: "account" | "deposits";
  account_id: string | null;
  initial_balance: number;
  target_amount: number;
  motivation: string | null;
  target_date: string | null;
}

interface AccountOption {
  id: string;
  name: string;
}

interface GoalDeposit {
  id: string;
  amount: number;
  is_withdrawal: boolean;
  date: string;
  notes: string | null;
}

const loading = ref(false);
const goals = ref<Goal[]>([]);
const accounts = ref<AccountOption[]>([]);
const accountBalances = ref<Record<string, number>>({});
const depositTotals = ref<Record<string, number>>({});
const statusTab = ref<"progress" | "done">("progress");

const todayIso = () => new Date().toLocaleDateString("pt-BR").split("/").reverse().join("-");

const currentAmount = (g: Goal) => {
  if (g.mode === "account") return g.account_id ? accountBalances.value[g.account_id] || 0 : 0;
  return Number(g.initial_balance || 0) + (depositTotals.value[g.id] || 0);
};

const percentage = (g: Goal) => (g.target_amount > 0 ? (currentAmount(g) / g.target_amount) * 100 : 0);
const isDone = (g: Goal) => g.target_amount > 0 && currentAmount(g) >= g.target_amount;

const inProgressGoals = computed(() => goals.value.filter(g => !isDone(g)));
const doneGoals = computed(() => goals.value.filter(g => isDone(g)));
const filteredGoals = computed(() => (statusTab.value === "progress" ? inProgressGoals.value : doneGoals.value));

const accountName = (accountId: string | null) => accounts.value.find(a => a.id === accountId)?.name || "—";

const formatCurrency = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value || 0);
const formatShortDate = (dateStr: string) => new Date(dateStr + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from("accounts").select("id, name").eq("workspace_id", currentWorkspace.value.id).eq("archived", false);
  accounts.value = data || [];
};

// Progresso do modo "conta" usa a mesma RPC do resto do app (Dashboard,
// Calendário) — saldo real da conta, sem filtro de data (todas as
// transações contam, conforme pedido).
const fetchAccountBalances = async () => {
  if (!currentWorkspace.value) return;
  const now = new Date();
  const monthDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const { data } = await supabase.rpc("get_balances_for_month", { p_month: monthDate, p_workspace_id: currentWorkspace.value.id });
  const map: Record<string, number> = {};
  (data || []).forEach((r: any) => { map[r.account_id] = Number(r.saldo_atual) || 0; });
  accountBalances.value = map;
};

const fetchDepositTotals = async (goalIds: string[]) => {
  if (!goalIds.length) { depositTotals.value = {}; return; }
  const { data } = await supabase.from("goal_deposits").select("goal_id, amount, is_withdrawal").in("goal_id", goalIds);
  const totals: Record<string, number> = {};
  (data || []).forEach((d: any) => {
    const signed = d.is_withdrawal ? -Number(d.amount) : Number(d.amount);
    totals[d.goal_id] = (totals[d.goal_id] || 0) + signed;
  });
  depositTotals.value = totals;
};

const fetchGoals = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const { data } = await supabase.from("goals").select("*").eq("workspace_id", currentWorkspace.value.id).order("created_at", { ascending: false });
    goals.value = data || [];
    const depositGoalIds = goals.value.filter(g => g.mode === "deposits").map(g => g.id);
    await Promise.all([fetchAccountBalances(), fetchDepositTotals(depositGoalIds)]);
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os objetivos.");
  } finally {
    loading.value = false;
  }
};

// Modal Criar/Editar
const emptyForm = () => ({
  name: "",
  description: "",
  color: "#f59e0b",
  icon_slug: "",
  mode: "deposits" as "account" | "deposits",
  account_id: "",
  initial_balance: 0,
  target_amount: 0,
  motivation: "",
  target_date: "",
});

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  goal: null as Goal | null,
  form: emptyForm(),
});

const openCreateModal = () => {
  modal.value = { show: true, loading: false, isEdit: false, goal: null, form: emptyForm() };
};

const openEditModal = (g: Goal) => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    goal: g,
    form: {
      name: g.name,
      description: g.description || "",
      color: g.color || "#f59e0b",
      icon_slug: g.icon_slug || "",
      mode: g.mode,
      account_id: g.account_id || "",
      initial_balance: g.initial_balance || 0,
      target_amount: g.target_amount,
      motivation: g.motivation || "",
      target_date: g.target_date || "",
    },
  };
};

const closeModal = () => { modal.value.show = false; };

const saveGoal = async () => {
  if (!currentWorkspace.value) return;
  modal.value.loading = true;
  try {
    const f = modal.value.form;
    const payload = {
      workspace_id: currentWorkspace.value.id,
      name: f.name,
      description: f.description || null,
      color: f.color || null,
      icon_slug: f.icon_slug || null,
      mode: f.mode,
      account_id: f.mode === "account" ? f.account_id || null : null,
      initial_balance: f.mode === "deposits" ? Number(f.initial_balance) || 0 : 0,
      target_amount: Number(f.target_amount),
      motivation: f.motivation || null,
      target_date: f.target_date || null,
    };

    if (modal.value.isEdit && modal.value.goal) {
      const { error: err } = await supabase.from("goals").update(payload).eq("id", modal.value.goal.id);
      if (err) throw err;
      success("Sucesso", "Objetivo atualizado.");
    } else {
      const { error: err } = await supabase.from("goals").insert(payload);
      if (err) throw err;
      success("Sucesso", "Objetivo criado.");
    }
    closeModal();
    await fetchGoals();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra salvar o objetivo.");
  } finally {
    modal.value.loading = false;
  }
};

// Modal Depositar
const depositModal = ref({
  show: false,
  loading: false,
  isEdit: false,
  depositId: null as string | null,
  goal: null as Goal | null,
  form: { amount: 0, is_withdrawal: false, date: todayIso(), notes: "" },
});

const openDepositModal = (g: Goal) => {
  depositModal.value = { show: true, loading: false, isEdit: false, depositId: null, goal: g, form: { amount: 0, is_withdrawal: false, date: todayIso(), notes: "" } };
};

const openEditDepositModal = (g: Goal, d: GoalDeposit) => {
  depositModal.value = {
    show: true,
    loading: false,
    isEdit: true,
    depositId: d.id,
    goal: g,
    form: { amount: Number(d.amount), is_withdrawal: d.is_withdrawal, date: d.date, notes: d.notes || "" },
  };
};

const closeDepositModal = () => { depositModal.value.show = false; };

// Modal Lista de Depósitos
const depositsListModal = ref({
  show: false,
  loading: false,
  goal: null as Goal | null,
  deposits: [] as GoalDeposit[],
});

const fetchGoalDeposits = async (goalId: string) => {
  depositsListModal.value.loading = true;
  try {
    const { data, error: err } = await supabase
      .from("goal_deposits")
      .select("id, amount, is_withdrawal, date, notes")
      .eq("goal_id", goalId)
      .order("date", { ascending: false });
    if (err) throw err;
    depositsListModal.value.deposits = data || [];
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os depósitos.");
  } finally {
    depositsListModal.value.loading = false;
  }
};

const openDepositsListModal = async (g: Goal) => {
  depositsListModal.value = { show: true, loading: true, goal: g, deposits: [] };
  await fetchGoalDeposits(g.id);
};

const closeDepositsListModal = () => { depositsListModal.value.show = false; };

const refreshDepositsListIfOpen = async () => {
  if (depositsListModal.value.show && depositsListModal.value.goal) {
    await fetchGoalDeposits(depositsListModal.value.goal.id);
  }
};

const saveDeposit = async () => {
  if (!currentWorkspace.value || !depositModal.value.goal) return;
  depositModal.value.loading = true;
  try {
    const f = depositModal.value.form;
    const payload = {
      amount: Number(f.amount),
      is_withdrawal: f.is_withdrawal,
      date: f.date,
      notes: f.notes || null,
    };
    if (depositModal.value.isEdit && depositModal.value.depositId) {
      const { error: err } = await supabase.from("goal_deposits").update(payload).eq("id", depositModal.value.depositId);
      if (err) throw err;
      success("Sucesso", "Depósito atualizado.");
    } else {
      const { error: err } = await supabase.from("goal_deposits").insert({
        goal_id: depositModal.value.goal.id,
        workspace_id: currentWorkspace.value.id,
        ...payload,
      });
      if (err) throw err;
      success("Sucesso", "Movimentação registrada.");
    }
    closeDepositModal();
    await fetchGoals();
    await refreshDepositsListIfOpen();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra salvar o depósito.");
  } finally {
    depositModal.value.loading = false;
  }
};

// Excluir Depósito
const depositDeleteModal = ref({ show: false, loading: false, deposit: null as GoalDeposit | null });

const confirmDeleteDeposit = (d: GoalDeposit) => { depositDeleteModal.value = { show: true, loading: false, deposit: d }; };

const deleteDeposit = async () => {
  if (!depositDeleteModal.value.deposit) return;
  depositDeleteModal.value.loading = true;
  try {
    const { error: err } = await supabase.from("goal_deposits").delete().eq("id", depositDeleteModal.value.deposit.id);
    if (err) throw err;
    success("Sucesso", "Depósito excluído.");
    depositDeleteModal.value.show = false;
    await fetchGoals();
    await refreshDepositsListIfOpen();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra excluir o depósito.");
  } finally {
    depositDeleteModal.value.loading = false;
  }
};

// Excluir
const deleteModal = ref({ show: false, loading: false, goal: null as Goal | null });

const confirmDelete = (g: Goal) => { deleteModal.value = { show: true, loading: false, goal: g }; };

const deleteGoal = async () => {
  if (!deleteModal.value.goal) return;
  deleteModal.value.loading = true;
  try {
    const { error: err } = await supabase.from("goals").delete().eq("id", deleteModal.value.goal.id);
    if (err) throw err;
    success("Sucesso", "Objetivo excluído.");
    deleteModal.value.show = false;
    await fetchGoals();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra excluir o objetivo.");
  } finally {
    deleteModal.value.loading = false;
  }
};

// Calculadora — mesmo componente/padrão usado em TransactionModal.vue,
// compartilhada pelos 3 campos de valor (saldo inicial, meta, depósito).
type CalculatorField = "initial_balance" | "target_amount" | "deposit_amount";
const showCalculator = ref(false);
const calculatorField = ref<CalculatorField>("target_amount");

const formatMoney = (value: number) => (value ? new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2 }).format(value) : "");
const parseMoneyInput = (e: Event): number => {
  const input = e.target as HTMLInputElement;
  const numbers = input.value.replace(/\D/g, "");
  return numbers ? parseInt(numbers, 10) / 100 : 0;
};

const formattedInitialBalance = computed(() => formatMoney(modal.value.form.initial_balance));
const handleInitialBalanceInput = (e: Event) => { modal.value.form.initial_balance = parseMoneyInput(e); };

const formattedTargetAmount = computed(() => formatMoney(modal.value.form.target_amount));
const handleTargetAmountInput = (e: Event) => { modal.value.form.target_amount = parseMoneyInput(e); };

const formattedDepositAmount = computed(() => formatMoney(depositModal.value.form.amount));
const handleDepositAmountInput = (e: Event) => { depositModal.value.form.amount = parseMoneyInput(e); };

const currentCalculatorValue = computed(() => {
  if (calculatorField.value === "initial_balance") return modal.value.form.initial_balance || 0;
  if (calculatorField.value === "target_amount") return modal.value.form.target_amount || 0;
  return depositModal.value.form.amount || 0;
});

const openCalculator = (field: CalculatorField) => {
  calculatorField.value = field;
  showCalculator.value = true;
};

const closeCalculator = () => { showCalculator.value = false; };

const confirmCalculatorValue = (value: number) => {
  if (calculatorField.value === "initial_balance") modal.value.form.initial_balance = value;
  else if (calculatorField.value === "target_amount") modal.value.form.target_amount = value;
  else depositModal.value.form.amount = value;
  showCalculator.value = false;
};

watch(currentWorkspace, () => {
  fetchAccounts();
  fetchGoals();
}, { immediate: true });
</script>
