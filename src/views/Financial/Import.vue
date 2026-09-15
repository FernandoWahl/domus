<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <PageCard bare>
      <div class="mb-6 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Baixe o modelo XLSX, preencha e suba o arquivo para lançar várias transações de uma vez.
          </p>
          <Button variant="outline" size="sm" :disabled="downloadingTemplate" :on-click="handleDownloadTemplate">
            {{ downloadingTemplate ? 'Gerando modelo...' : `Baixar modelo (${importType === 'account' ? 'Conta' : 'Cartão de Crédito'})` }}
          </Button>
        </div>

        <PillTabs
          :model-value="importType"
          @update:model-value="(v) => onTypeChange(v as ImportType)"
          :options="[
            { value: 'account', label: 'Conta' },
            { value: 'credit_card', label: 'Cartão de Crédito' },
          ]"
        />
      </div>

      <div class="space-y-6">
        <!-- Conta -->
        <div v-if="importType === 'account'" class="max-w-md">
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta</label>
          <div class="relative">
            <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
              <div v-if="targetId" class="w-5 h-5 rounded overflow-hidden">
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
              v-model="targetSearch"
              @focus="showTargetDropdown = true"
              @blur="hideTargetDropdown"
              type="text"
              required
              placeholder="Buscar conta..."
              class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              autocomplete="off"
            />
            <div
              v-if="showTargetDropdown"
              class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
            >
              <div
                @mousedown="selectTarget(null)"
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
                @mousedown="selectTarget(account)"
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

        <!-- Cartão de Crédito -->
        <div v-else class="max-w-md">
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cartão de Crédito</label>
          <div class="relative">
            <span class="absolute left-0 top-1/2 -translate-y-1/2 px-3.5 py-3 text-gray-500 dark:text-gray-400">
              <div v-if="targetId" class="w-5 h-5 rounded overflow-hidden flex items-center justify-center">
                <VIcon :name="getBrandIcon(getSelectedCreditCard()?.brand || '')" class="w-5 h-5 text-gray-600 dark:text-gray-300" />
              </div>
              <VIcon v-else name="fa-credit-card" class="w-5 h-5" />
            </span>
            <input
              v-model="targetSearch"
              @focus="showTargetDropdown = true"
              @blur="hideTargetDropdown"
              type="text"
              required
              placeholder="Buscar cartão..."
              class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              autocomplete="off"
            />
            <div
              v-if="showTargetDropdown"
              class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
            >
              <div
                @mousedown="selectTarget(null)"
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
                @mousedown="selectTarget(card)"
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

        <!-- Upload -->
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Arquivo preenchido</label>

          <div v-if="selectedFile" class="flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl max-w-md">
            <span class="text-sm text-gray-600 dark:text-gray-300 truncate">{{ selectedFile.name }}</span>
            <button type="button" class="text-sm font-medium text-red-600 hover:text-red-700 hover:underline shrink-0 ml-3" @click="clearFile">
              Remover
            </button>
          </div>

          <label
            v-else
            for="import-file-input"
            class="flex flex-col items-center justify-center gap-1 px-4 py-6 border-2 border-dashed rounded-xl cursor-pointer transition-colors max-w-md"
            :class="isDragging ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/10' : 'border-gray-300 dark:border-gray-600 hover:border-brand-400 dark:hover:border-brand-500'"
            @dragover.prevent="isDragging = true"
            @dragleave.prevent="isDragging = false"
            @drop.prevent="onDrop"
          >
            <span class="text-sm text-gray-600 dark:text-gray-300 text-center">
              Arraste o XLSX aqui ou <span class="text-brand-600 dark:text-brand-400 font-medium">clique para selecionar</span>
            </span>
            <input
              id="import-file-input"
              ref="fileInputRef"
              type="file"
              accept=".xlsx"
              class="hidden"
              @change="onFileSelected"
            />
          </label>

          <div v-if="hasOpenRouterKey !== false" class="mt-3">
            <label class="flex items-center gap-2 cursor-pointer w-fit" title="Manda as linhas sem categoria pra IA sugerir automaticamente — pode demorar em arquivos grandes">
              <input type="checkbox" v-model="useAiCategorization" class="sr-only peer" />
              <span
                class="w-9 h-5 rounded-full transition-colors duration-200 relative after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-gray-600"
                :class="useAiCategorization ? 'bg-brand-500 after:translate-x-full after:border-white' : 'bg-gray-200 dark:bg-gray-700'"
              ></span>
              <span class="text-sm text-gray-600 dark:text-gray-300">Sugerir categorias por IA</span>
            </label>
          </div>

          <div class="mt-3">
            <Button variant="primary" size="sm" :disabled="!canValidate" :on-click="handleValidate">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {{ validating ? 'Validando...' : 'Validar arquivo' }}
            </Button>
          </div>

          <!-- Discreto, não bloqueia — o import funciona sem IA (categoria
               fica em branco), só perde a sugestão automática. -->
          <p v-if="hasOpenRouterKey === false" class="mt-3 text-sm text-gray-500 dark:text-gray-400">
            <router-link to="/settings/openrouter" class="font-medium text-brand-600 hover:underline dark:text-brand-400">Configure sua chave de IA</router-link>
            pra sugestão automática de categoria.
          </p>
        </div>

        <div v-if="validating" class="flex flex-col items-center gap-3 py-4">
          <LoadingSpinner />
          <div class="text-center">
            <p class="text-sm text-gray-600 dark:text-gray-300">{{ validationProgress?.message || 'Validando arquivo...' }}</p>
            <template v-if="validationProgress?.total">
              <div class="mt-2 h-1.5 w-56 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                <div
                  class="h-full bg-brand-500 transition-all"
                  :style="{ width: `${Math.round(((validationProgress.current ?? 0) / validationProgress.total) * 100)}%` }"
                ></div>
              </div>
              <p class="mt-1 text-xs text-gray-400 dark:text-gray-500">{{ validationProgress.current ?? 0 }} / {{ validationProgress.total }}</p>
            </template>
          </div>
        </div>

        <!-- Preview -->
        <div v-if="previewRows.length > 0" class="space-y-4">
          <p v-if="categorizationSkippedCount > 0" class="text-sm text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2">
            Arquivo grande — pulamos a sugestão automática de categoria pra {{ categorizationSkippedCount }} linhas sem categoria (evita travar a importação).
            Depois de importar, use
            <router-link to="/transactions/statement" class="font-medium text-brand-600 hover:underline dark:text-brand-400">Extrato → Categorizar pendentes</router-link>
            pra categorizar em lote.
          </p>

          <div class="flex flex-wrap gap-2">
            <span
              class="inline-flex items-center rounded-full px-3 py-1 text-xs font-medium"
              :class="summary.ok > 0 ? 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400' : 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-600'"
            >
              {{ summary.ok }} válidas
            </span>
            <span
              class="inline-flex items-center rounded-full px-3 py-1 text-xs font-medium"
              :class="summary.duplicate > 0 ? 'bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400' : 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-600'"
            >
              {{ summary.duplicate }} duplicatas
            </span>
            <span
              class="inline-flex items-center rounded-full px-3 py-1 text-xs font-medium"
              :class="summary.error > 0 ? 'bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400' : 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-600'"
            >
              {{ summary.error }} com erro
            </span>
          </div>

          <div class="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
            <table class="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead class="bg-gray-50 dark:bg-white/[0.03]">
                <tr>
                  <th class="w-10 px-3 py-3"></th>
                  <th class="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Linha</th>
                  <th class="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Data</th>
                  <th class="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Descrição</th>
                  <th class="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Tipo</th>
                  <th class="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Valor</th>
                  <th v-if="importType === 'credit_card'" class="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Fatura</th>
                  <th class="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Categoria</th>
                  <th class="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Tags</th>
                  <th class="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
                <template v-for="(row, idx) in sortedPreviewRows" :key="row.rowNumber">
                  <tr class="transition-colors hover:bg-gray-100/70 dark:hover:bg-white/[0.05]" :class="rowBgClass(row, idx)">
                    <td class="px-3 py-3">
                      <input
                        type="checkbox"
                        class="h-4 w-4 rounded border-gray-300 accent-brand-500 dark:border-gray-600"
                        :disabled="row.status === 'error'"
                        v-model="selectedRows[row.rowNumber]"
                      />
                    </td>
                    <td class="px-3 py-3 text-gray-500 dark:text-gray-400">{{ row.rowNumber }}</td>
                    <td class="px-3 py-3 text-gray-700 dark:text-gray-300">{{ formatDate(row.date) }}</td>
                    <td class="px-3 py-3 text-gray-900 dark:text-white/90">
                      {{ row.description }}
                    </td>
                    <td class="px-3 py-3">
                      <span
                        v-if="importType === 'credit_card' && row.type === 'income'"
                        class="inline-flex items-center rounded-full bg-warning-50 px-2 py-0.5 text-xs font-medium text-warning-700 dark:bg-warning-500/15 dark:text-warning-400"
                      >
                        Estorno
                      </span>
                      <span
                        v-else-if="row.type === 'income'"
                        class="inline-flex items-center rounded-full bg-success-50 px-2 py-0.5 text-xs font-medium text-success-700 dark:bg-success-500/15 dark:text-success-400"
                      >
                        Receita
                      </span>
                      <span
                        v-else
                        class="inline-flex items-center rounded-full bg-error-50 px-2 py-0.5 text-xs font-medium text-error-700 dark:bg-error-500/15 dark:text-error-400"
                      >
                        Despesa
                      </span>
                    </td>
                    <td class="px-3 py-3 text-right font-medium tabular-nums text-gray-900 dark:text-white/90">{{ formatCurrency(row.amount) }}</td>
                    <td v-if="importType === 'credit_card'" class="px-3 py-3 text-gray-700 dark:text-gray-300">
                      {{ formatInvoice(row) }}
                    </td>
                    <td class="px-3 py-3 text-gray-700 dark:text-gray-300 min-w-[220px]">
                      <div class="flex items-center gap-1.5">
                        <div class="w-44">
                          <CategoryPicker
                            :model-value="row.categoryId"
                            :categories="categories"
                            :type="row.type"
                            @update:model-value="handleCategoryChange(row, $event)"
                          />
                        </div>
                        <button
                          v-if="hasOpenRouterKey !== false"
                          type="button"
                          :disabled="aiSuggestingRows[row.rowNumber]"
                          @click="handleSuggestCategoryForRow(row)"
                          title="Sugerir categoria com IA"
                          class="shrink-0 h-9 w-9 flex items-center justify-center rounded-md border border-gray-300 text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-gray-600 dark:text-brand-400 dark:hover:bg-brand-500/10"
                        >
                          <svg v-if="aiSuggestingRows[row.rowNumber]" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                          </svg>
                          <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                          </svg>
                        </button>
                        <span
                          v-if="row.categorySource === 'ai'"
                          class="inline-flex items-center rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-600 dark:bg-brand-500/15 dark:text-brand-400"
                          title="Sugerida por IA"
                        >
                          IA
                        </span>
                        <span
                          v-else-if="isUncategorized(row)"
                          class="inline-flex items-center rounded-full bg-warning-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning-700 dark:bg-warning-500/15 dark:text-warning-400"
                          title="Sem categoria"
                        >
                          Sem categoria
                        </span>
                      </div>
                    </td>
                    <td class="px-3 py-3 min-w-[220px]">
                      <div class="flex items-center gap-1.5">
                        <div class="w-44">
                          <TagMultiSelect :model-value="row.tagIds" :options="tags" @update:model-value="row.tagIds = $event" />
                        </div>
                        <button
                          v-if="hasOpenRouterKey !== false"
                          type="button"
                          :disabled="aiSuggestingTagsRows[row.rowNumber]"
                          @click="handleSuggestTagsForRow(row)"
                          title="Sugerir tags com IA"
                          class="shrink-0 h-9 w-9 flex items-center justify-center rounded-md border border-gray-300 text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-gray-600 dark:text-brand-400 dark:hover:bg-brand-500/10"
                        >
                          <svg v-if="aiSuggestingTagsRows[row.rowNumber]" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                          </svg>
                          <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                          </svg>
                        </button>
                      </div>
                    </td>
                    <td class="px-3 py-3">
                      <span v-if="row.status === 'ok'" class="inline-flex items-center rounded-full bg-success-50 px-2.5 py-1 text-xs font-medium text-success-700 dark:bg-success-500/15 dark:text-success-400">OK</span>
                      <span v-else-if="row.status === 'duplicate'" class="inline-flex items-center rounded-full bg-warning-50 px-2.5 py-1 text-xs font-medium text-warning-700 dark:bg-warning-500/15 dark:text-warning-400">Possível duplicata</span>
                      <span v-else class="inline-flex items-center rounded-full bg-error-50 px-2.5 py-1 text-xs font-medium text-error-700 dark:bg-error-500/15 dark:text-error-400">Erro</span>
                    </td>
                  </tr>
                  <tr v-if="row.errors.length > 0" :class="rowBgClass(row, idx)">
                    <td></td>
                    <td :colspan="importType === 'credit_card' ? 9 : 8" class="px-3 pb-3 text-sm text-error-600 dark:text-error-400">
                      {{ row.errors.join(' ') }}
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>

          <Button variant="primary" :disabled="!canCommit" :on-click="handleCommit">
            {{ committing ? 'Importando...' : `Importar ${selectedCount} transações` }}
          </Button>
        </div>
      </div>
    </PageCard>
  </AdminLayout>
</template>

<script setup lang="ts">
defineOptions({
  name: 'TransactionsImport'
})

import { ref, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { useWorkspaceStore } from '@/stores/workspace'
import { storeToRefs } from 'pinia'
import { useToast } from '@/composables/useToast'
import { callEdgeFunction } from '@/composables/useEdgeFunction'
import AdminLayout from '@/components/layout/AdminLayout.vue'
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue'
import PageCard from '@/components/ui/PageCard.vue'
import PillTabs from '@/components/ui/PillTabs.vue'
import Button from '@/components/ui/Button.vue'
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue'
import CategoryPicker from '@/components/financial/CategoryPicker.vue'
import TagMultiSelect from '@/components/common/TagMultiSelect.vue'
import { generateAccountImportTemplate, generateCreditCardImportTemplate, downloadWorkbookBuffer } from '@/utils/importTemplate'

type ImportType = 'account' | 'credit_card'

interface AccountOption {
  id: string
  name: string
  institutions?: {
    logo_base64?: string
  }
}

interface CreditCardOption {
  id: string
  name: string
  brand?: string
}

interface CategoryOption {
  id: string
  name: string
  type: 'income' | 'expense' | 'both'
  color?: string | null
  icon_slug?: string | null
  parent_id?: string | null
}

interface TagOption {
  id: string
  name: string
  color: string
}

interface ValidatedRow {
  rowNumber: number
  date: string | null
  amount: number | null
  description: string
  type: 'income' | 'expense'
  categoryId: string | null
  categoryName: string | null
  categorySource: 'manual' | 'ai' | null
  tagIds: string[]
  paid: boolean
  installments: number
  invoiceMonth: number | null
  invoiceYear: number | null
  notes: string
  status: 'ok' | 'error' | 'duplicate'
  errors: string[]
}

const workspaceStore = useWorkspaceStore()
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore)
const { success, error: showError } = useToast()

const currentPageTitle = ref('Importar Transações')
const importType = ref<ImportType>('account')
const accounts = ref<AccountOption[]>([])
const categories = ref<CategoryOption[]>([])
const tags = ref<TagOption[]>([])
const creditCards = ref<CreditCardOption[]>([])
const targetId = ref<string>('')
const targetSearch = ref('')
const showTargetDropdown = ref(false)

const selectedFile = ref<File | null>(null)
const isDragging = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)

const validating = ref(false)
const committing = ref(false)
const downloadingTemplate = ref(false)

const previewRows = ref<ValidatedRow[]>([])
const selectedRows = ref<Record<number, boolean>>({})
const categorizationSkippedCount = ref(0)
const validationProgress = ref<{ message: string; current?: number; total?: number } | null>(null)
const useAiCategorization = ref(true)

const filteredAccounts = computed(() => {
  if (!targetSearch.value) return accounts.value
  return accounts.value.filter((a) => a.name.toLowerCase().includes(targetSearch.value.toLowerCase()))
})

const filteredCreditCards = computed(() => {
  if (!targetSearch.value) return creditCards.value
  return creditCards.value.filter((c) => c.name.toLowerCase().includes(targetSearch.value.toLowerCase()))
})

const canValidate = computed(() => !!targetId.value && !!selectedFile.value && !validating.value)

const summary = computed(() => ({
  ok: previewRows.value.filter((r) => r.status === 'ok').length,
  duplicate: previewRows.value.filter((r) => r.status === 'duplicate').length,
  error: previewRows.value.filter((r) => r.status === 'error').length,
}))

const isUncategorized = (row: ValidatedRow) => row.status !== 'error' && !row.categoryId

// Linha sem categoria primeiro, pra ficar fácil de achar o que falta revisar
// — sort é estável (ES2019+), preserva a ordem original dentro de cada grupo.
const sortedPreviewRows = computed(() =>
  [...previewRows.value].sort((a, b) => Number(isUncategorized(b)) - Number(isUncategorized(a))),
)

const selectedCount = computed(() => Object.values(selectedRows.value).filter(Boolean).length)
const canCommit = computed(() => selectedCount.value > 0 && !committing.value)

const getSelectedAccount = () => accounts.value.find((a) => a.id === targetId.value)
const getSelectedCreditCard = () => creditCards.value.find((c) => c.id === targetId.value)
const getBrandIcon = (brand: string) => `fa-cc-${brand?.toLowerCase() || 'visa'}`

const onTypeChange = (value: ImportType) => {
  importType.value = value
  targetId.value = ''
  targetSearch.value = ''
  showTargetDropdown.value = false
  resetPreview()
}

const selectTarget = (option: AccountOption | CreditCardOption | null) => {
  if (!option) {
    targetId.value = ''
    targetSearch.value = ''
  } else {
    targetId.value = option.id
    targetSearch.value = option.name
  }
  showTargetDropdown.value = false
  resetPreview()
}

const hideTargetDropdown = () => {
  setTimeout(() => {
    showTargetDropdown.value = false
  }, 200)
}

const resetPreview = () => {
  previewRows.value = []
  selectedRows.value = {}
  selectedFile.value = null
}

const fetchDependencies = async () => {
  if (!currentWorkspace.value) return
  const { data: accs } = await supabase
    .from('accounts')
    .select('id, name, institutions(logo_base64)')
    .eq('workspace_id', currentWorkspace.value.id)
    .order('name')
  if (accs) accounts.value = accs as AccountOption[]
  const { data: cards } = await supabase
    .from('credit_cards')
    .select('id, name, brand')
    .eq('workspace_id', currentWorkspace.value.id)
    .order('name')
  if (cards) creditCards.value = cards as CreditCardOption[]
  const { data: cats } = await supabase
    .from('categories')
    .select('id, name, type, color, icon_slug, parent_id')
    .or(`workspace_id.eq.${currentWorkspace.value.id},workspace_id.is.null`)
    .order('name')
  if (cats) categories.value = cats as CategoryOption[]
  const { data: tagRows } = await supabase
    .from('tags')
    .select('id, name, color')
    .eq('workspace_id', currentWorkspace.value.id)
    .order('name')
  if (tagRows) tags.value = tagRows as TagOption[]
}

// Edição de categoria direto na tabela de preview (manual, via CategoryPicker,
// ou por IA, via botão por linha) — cobre tanto quem não quer usar IA quanto
// o caso de import grande (categorização automática pulada acima de
// AI_CATEGORIZE_IMPORT_ROW_LIMIT no backend): dá pra ir preenchendo linha por
// linha antes de importar, sem depender só do "Categorizar pendentes" pós-import.
const handleCategoryChange = (row: ValidatedRow, categoryId: string | null, source: 'manual' | 'ai' = 'manual') => {
  if (!categoryId) {
    row.categoryId = null
    row.categoryName = null
    row.categorySource = null
    return
  }
  const category = categories.value.find((c) => c.id === categoryId)
  row.categoryId = categoryId
  row.categoryName = category?.name ?? null
  row.categorySource = source

  // Linha com erro só por causa da categoria da planilha (nome errado/tipo
  // incompatível) — escolher uma categoria válida aqui resolve o erro,
  // libera o checkbox de novo. Outros erros (data/valor/tag inválidos)
  // continuam bloqueando.
  if (row.status === 'error') {
    row.errors = row.errors.filter((e) => !e.startsWith('Categoria '))
    if (row.errors.length === 0) {
      row.status = 'ok'
      selectedRows.value[row.rowNumber] = true
    }
  }
}

const aiSuggestingRows = ref<Record<number, boolean>>({})

const handleSuggestCategoryForRow = async (row: ValidatedRow) => {
  if (!currentWorkspace.value) return
  aiSuggestingRows.value[row.rowNumber] = true
  try {
    const result = await callEdgeFunction<{ categoryId: string | null; categoryName: string | null }>(
      'suggest-transaction-category',
      {
        workspaceId: currentWorkspace.value.id,
        description: row.description,
        amount: row.amount ?? 0,
        type: row.type,
      },
    )
    if (result.categoryId) {
      handleCategoryChange(row, result.categoryId, 'ai')
    } else {
      showError('IA não encontrou uma categoria adequada pra essa linha.')
    }
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Erro ao sugerir categoria por IA.')
  } finally {
    aiSuggestingRows.value[row.rowNumber] = false
  }
}

const aiSuggestingTagsRows = ref<Record<number, boolean>>({})

const handleSuggestTagsForRow = async (row: ValidatedRow) => {
  if (!currentWorkspace.value) return
  aiSuggestingTagsRows.value[row.rowNumber] = true
  try {
    const result = await callEdgeFunction<{ tags: { id: string; name: string }[] }>(
      'suggest-transaction-tags',
      {
        workspaceId: currentWorkspace.value.id,
        description: row.description,
        amount: row.amount ?? 0,
        type: row.type,
      },
    )
    if (result.tags?.length) {
      // Tag pode ter sido criada agora pela IA — entra na lista local (com
      // uma cor default) pra já aparecer selecionada no TagMultiSelect sem
      // precisar recarregar a página.
      for (const tag of result.tags) {
        if (!tags.value.some((t) => t.id === tag.id)) {
          tags.value.push({ id: tag.id, name: tag.name, color: '#64748b' })
        }
      }
      const newIds = result.tags.map((t) => t.id)
      row.tagIds = Array.from(new Set([...row.tagIds, ...newIds]))
    } else {
      showError('IA não encontrou (ou não criou) nenhuma tag adequada pra essa linha.')
    }
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Erro ao sugerir tags por IA.')
  } finally {
    aiSuggestingTagsRows.value[row.rowNumber] = false
  }
}

const ACCEPTED_EXTENSIONS = ['.xlsx']

const validateFile = (file: File): boolean => {
  const isValidExtension = ACCEPTED_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext))
  if (!isValidExtension) {
    showError('Envie um arquivo .xlsx')
    return false
  }
  return true
}

const onFileSelected = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] || null
  if (!file || !validateFile(file)) {
    if (input) input.value = ''
    return
  }
  selectedFile.value = file
  previewRows.value = []
  selectedRows.value = {}
}

const onDrop = (event: DragEvent) => {
  isDragging.value = false
  const file = event.dataTransfer?.files?.[0] || null
  if (!file || !validateFile(file)) return
  selectedFile.value = file
  previewRows.value = []
  selectedRows.value = {}
}

const clearFile = () => {
  selectedFile.value = null
  if (fileInputRef.value) fileInputRef.value.value = ''
  previewRows.value = []
  selectedRows.value = {}
}

const handleDownloadTemplate = async () => {
  if (!currentWorkspace.value) return
  downloadingTemplate.value = true
  try {
    const { data: cats } = await supabase
      .from('categories')
      .select('name, type')
      .or(`workspace_id.eq.${currentWorkspace.value.id},workspace_id.is.null`)
      .order('name')
    const { data: tags } = await supabase.from('tags').select('name').eq('workspace_id', currentWorkspace.value.id).order('name')

    const buffer =
      importType.value === 'account'
        ? await generateAccountImportTemplate(cats ?? [], tags ?? [])
        : await generateCreditCardImportTemplate(cats ?? [], tags ?? [])

    const filename = importType.value === 'account' ? 'modelo-importacao-conta.xlsx' : 'modelo-importacao-cartao.xlsx'
    downloadWorkbookBuffer(buffer, filename)
  } catch (err) {
    showError('Erro ao gerar modelo: ' + (err instanceof Error ? err.message : String(err)))
  } finally {
    downloadingTemplate.value = false
  }
}

const invokeImportFunction = async (formData: FormData) => {
  const { data, error: invokeError } = await supabase.functions.invoke('import-transactions', { body: formData })
  if (invokeError) {
    let errMsg = 'Erro na comunicação com o servidor'
    try {
      const errBody = await invokeError.context?.json()
      if (errBody?.error) errMsg = errBody.error
    } catch {
      // corpo não era JSON parseável; mantém mensagem genérica
    }
    throw new Error(errMsg)
  }
  return data
}

// A validação (categorização por IA) pode levar bastante tempo em arquivos
// grandes. Progresso real via Realtime Broadcast (canal import-progress-
// <jobId>, a function manda os eventos) em vez de ler a resposta HTTP aos
// poucos — streaming NDJSON não atravessa de forma confiável o gateway da
// Supabase hospedada (Kong buferiza a resposta inteira até a function
// terminar), então a barra ficava presa em "0 / N" até tudo acabar de uma
// vez. Com Broadcast (WebSocket, caminho separado do gateway HTTP) os
// eventos chegam de verdade conforme cada lote é processado.
interface ImportValidateDoneEvent {
  rows: ValidatedRow[]
  categorizationAvailable: boolean
  categorizationSkipped: boolean
  categorizationSkippedCount: number
}

const invokeImportValidate = async (
  formData: FormData,
  jobId: string,
  onProgress: (p: { current: number; total: number }) => void,
): Promise<ImportValidateDoneEvent> => {
  console.log('[import-validate] iniciando jobId=', jobId)
  const channel = supabase.channel(`import-progress-${jobId}`)
  channel.on('broadcast', { event: 'progress' }, ({ payload }) => {
    console.log('[import-validate] progresso recebido via broadcast:', payload)
    onProgress(payload as { current: number; total: number })
  })

  // Nunca travar o import esperando o canal Realtime — se ele falhar/demorar
  // (auth do canal, rede), a barra de progresso fica sem atualizar, mas o
  // fetch abaixo tem que rodar do mesmo jeito.
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      console.warn('[import-validate] timeout (5s) esperando subscribe do canal Realtime — seguindo sem barra de progresso')
      resolve()
    }, 5000)
    channel.subscribe((status, err) => {
      console.log('[import-validate] status do canal Realtime:', status, err ?? '')
      if (status === 'SUBSCRIBED') {
        clearTimeout(timeout)
        resolve()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        clearTimeout(timeout)
        console.warn('[import-validate] canal Realtime falhou (', status, ') — seguindo sem barra de progresso')
        resolve()
      }
    })
  })

  try {
    console.log('[import-validate] chamando edge function import-transactions (action=validate)')
    const { data: { session } } = await supabase.auth.getSession()
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/import-transactions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session?.access_token}` },
      body: formData,
    })
    console.log('[import-validate] resposta recebida — status:', response.status, 'ok:', response.ok)

    const data = await response.json().catch((e) => {
      console.error('[import-validate] falha ao parsear JSON da resposta:', e)
      return null
    })
    if (!response.ok) {
      console.error('[import-validate] resposta com erro:', data)
      throw new Error(data?.error || 'Erro na comunicação com o servidor')
    }
    if (!data) throw new Error('Resposta inválida do servidor')
    console.log('[import-validate] sucesso — linhas:', data.rows?.length, 'categorizationAvailable:', data.categorizationAvailable)
    return data as ImportValidateDoneEvent
  } finally {
    console.log('[import-validate] removendo canal Realtime')
    await supabase.removeChannel(channel)
  }
}

const handleValidate = async () => {
  if (!selectedFile.value || !targetId.value) return
  validating.value = true
  previewRows.value = []
  selectedRows.value = {}
  categorizationSkippedCount.value = 0
  validationProgress.value = null
  try {
    const jobId = crypto.randomUUID()
    const formData = new FormData()
    formData.append('action', 'validate')
    formData.append('type', importType.value)
    formData.append('targetId', targetId.value)
    formData.append('file', selectedFile.value)
    formData.append('jobId', jobId)
    formData.append('useAiCategorization', String(useAiCategorization.value))

    const data = await invokeImportValidate(formData, jobId, (p) => { validationProgress.value = { message: 'Sugerindo categorias por IA...', ...p } })
    previewRows.value = data.rows
    categorizationSkippedCount.value = data.categorizationSkipped ? data.categorizationSkippedCount : 0
    const initialSelection: Record<number, boolean> = {}
    for (const row of data.rows as ValidatedRow[]) {
      initialSelection[row.rowNumber] = row.status === 'ok'
    }
    selectedRows.value = initialSelection
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Erro ao validar arquivo')
  } finally {
    validating.value = false
    validationProgress.value = null
  }
}

const handleCommit = async () => {
  if (!targetId.value) return
  const rowsToCommit = previewRows.value.filter((r) => selectedRows.value[r.rowNumber])
  if (rowsToCommit.length === 0) return

  committing.value = true
  try {
    const formData = new FormData()
    formData.append('action', 'commit')
    formData.append('type', importType.value)
    formData.append('targetId', targetId.value)
    formData.append('rows', JSON.stringify(rowsToCommit))

    const data = await invokeImportFunction(formData)
    success(`${data.summary.success} transações importadas com sucesso.${data.summary.failed > 0 ? ` ${data.summary.failed} falharam.` : ''}`)
    resetPreview()
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Erro ao importar transações')
  } finally {
    committing.value = false
  }
}

const formatDate = (iso: string | null) => {
  if (!iso) return '-'
  const [year, month, day] = iso.split('-')
  return `${day}/${month}/${year}`
}

const formatInvoice = (row: ValidatedRow) => {
  if (row.invoiceMonth && row.invoiceYear) {
    return `${row.invoiceMonth.toString().padStart(2, '0')}/${row.invoiceYear}`
  }
  return 'Automática'
}

const formatCurrency = (value: number | null) => {
  if (value === null) return '-'
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}

const rowBgClass = (row: ValidatedRow, idx: number) => {
  if (row.status === 'error') return 'bg-error-50/50 dark:bg-error-500/[0.06]'
  if (row.status === 'duplicate') return 'bg-warning-50/50 dark:bg-warning-500/[0.06]'
  if (isUncategorized(row)) return 'bg-warning-50/30 dark:bg-warning-500/[0.04]'
  return idx % 2 === 1 ? 'bg-gray-50/60 dark:bg-white/[0.02]' : ''
}

watch(currentWorkspace, fetchDependencies, { immediate: true })
</script>
