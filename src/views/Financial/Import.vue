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

          <div class="mt-3">
            <Button variant="primary" size="sm" :disabled="!canValidate" :on-click="handleValidate">
              {{ validating ? 'Validando...' : 'Validar arquivo' }}
            </Button>
          </div>
        </div>

        <LoadingSpinner v-if="validating" />

        <!-- Preview -->
        <div v-if="previewRows.length > 0" class="space-y-3">
          <div class="flex flex-wrap gap-4 text-sm">
            <span class="text-green-600 dark:text-green-400">{{ summary.ok }} válidas</span>
            <span class="text-amber-600 dark:text-amber-400">{{ summary.duplicate }} duplicatas</span>
            <span class="text-red-600 dark:text-red-400">{{ summary.error }} com erro</span>
          </div>

          <div class="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl">
            <table class="min-w-full text-sm">
              <thead class="bg-gray-50 dark:bg-gray-800/50">
                <tr>
                  <th class="px-3 py-2 text-left w-10"></th>
                  <th class="px-3 py-2 text-left">Linha</th>
                  <th class="px-3 py-2 text-left">Data</th>
                  <th class="px-3 py-2 text-left">Descrição</th>
                  <th class="px-3 py-2 text-right">Valor</th>
                  <th v-if="importType === 'credit_card'" class="px-3 py-2 text-left">Fatura</th>
                  <th class="px-3 py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                <template v-for="row in previewRows" :key="row.rowNumber">
                  <tr class="border-t border-gray-100 dark:border-gray-800">
                    <td class="px-3 py-2">
                      <input
                        type="checkbox"
                        :disabled="row.status === 'error'"
                        v-model="selectedRows[row.rowNumber]"
                      />
                    </td>
                    <td class="px-3 py-2 text-gray-500 dark:text-gray-400">{{ row.rowNumber }}</td>
                    <td class="px-3 py-2">{{ formatDate(row.date) }}</td>
                    <td class="px-3 py-2">
                      {{ row.description }}
                      <span v-if="importType === 'credit_card' && row.type === 'income'" class="ml-1 text-xs text-blue-600 dark:text-blue-400">(Estorno)</span>
                    </td>
                    <td class="px-3 py-2 text-right">{{ formatCurrency(row.amount) }}</td>
                    <td v-if="importType === 'credit_card'" class="px-3 py-2 text-gray-500 dark:text-gray-400">
                      {{ formatInvoice(row) }}
                    </td>
                    <td class="px-3 py-2">
                      <span v-if="row.status === 'ok'" class="text-green-600 dark:text-green-400">OK</span>
                      <span v-else-if="row.status === 'duplicate'" class="text-amber-600 dark:text-amber-400">Possível duplicata</span>
                      <span v-else class="text-red-600 dark:text-red-400">Erro</span>
                    </td>
                  </tr>
                  <tr v-if="row.errors.length > 0" class="bg-red-50 dark:bg-red-900/10">
                    <td></td>
                    <td :colspan="importType === 'credit_card' ? 6 : 5" class="px-3 py-1 text-xs text-red-600 dark:text-red-400">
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
import AdminLayout from '@/components/layout/AdminLayout.vue'
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue'
import PageCard from '@/components/ui/PageCard.vue'
import PillTabs from '@/components/ui/PillTabs.vue'
import Button from '@/components/ui/Button.vue'
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue'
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

interface ValidatedRow {
  rowNumber: number
  date: string | null
  amount: number | null
  description: string
  type: 'income' | 'expense'
  categoryId: string | null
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
const { currentWorkspace } = storeToRefs(workspaceStore)
const { success, error: showError } = useToast()

const currentPageTitle = ref('Importar Transações')
const importType = ref<ImportType>('account')
const accounts = ref<AccountOption[]>([])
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

const handleValidate = async () => {
  if (!selectedFile.value || !targetId.value) return
  validating.value = true
  previewRows.value = []
  selectedRows.value = {}
  try {
    const formData = new FormData()
    formData.append('action', 'validate')
    formData.append('type', importType.value)
    formData.append('targetId', targetId.value)
    formData.append('file', selectedFile.value)

    const data = await invokeImportFunction(formData)
    previewRows.value = data.rows
    const initialSelection: Record<number, boolean> = {}
    for (const row of data.rows as ValidatedRow[]) {
      initialSelection[row.rowNumber] = row.status === 'ok'
    }
    selectedRows.value = initialSelection
  } catch (err) {
    showError(err instanceof Error ? err.message : 'Erro ao validar arquivo')
  } finally {
    validating.value = false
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

watch(currentWorkspace, fetchDependencies, { immediate: true })
</script>
