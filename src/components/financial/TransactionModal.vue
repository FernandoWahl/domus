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

      <div class="fixed inset-0 sm:overflow-y-auto">
        <div class="flex min-h-full items-stretch justify-center text-center sm:items-center sm:p-4">
          <TransitionChild
            as="template"
            enter="duration-300 ease-out"
            enter-from="opacity-0 scale-95"
            enter-to="opacity-100 scale-100"
            leave="duration-200 ease-in"
            leave-from="opacity-100 scale-100"
            leave-to="opacity-0 scale-95"
          >
            <DialogPanel class="w-full h-dvh rounded-none border-0 sm:w-[960px] sm:max-w-[90vw] sm:h-auto sm:max-h-[90vh] sm:rounded-2xl sm:border flex flex-col transform overflow-hidden bg-white dark:bg-gray-900 p-4 sm:p-6 text-left align-middle shadow-xl transition-all border-gray-200 dark:border-gray-800">

              <!-- Header -->
              <div
                class="flex items-center justify-between mb-4 shrink-0"
                style="padding-top: env(safe-area-inset-top, 0px)"
              >
                <DialogTitle as="h3" class="text-lg font-semibold text-gray-800 dark:text-white/90">
                  {{ isEditing ? 'Editar Transação' : 'Nova Transação' }}
                </DialogTitle>
                <button @click="closeModal" class="flex items-center justify-center w-11 h-11 -m-2.5 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
                  <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <!-- Type Toggle -->
              <div class="mb-6">
                <PillTabs
                  full-width
                  :model-value="form.type"
                  @update:model-value="(v) => (form.type = v as 'income' | 'expense' | 'transfer')"
                  :options="[
                    { value: 'income', label: 'Receita', activeColor: 'text-green-600' },
                    { value: 'expense', label: 'Despesa', activeColor: 'text-red-500' },
                    { value: 'transfer', label: 'Transferência', activeColor: 'text-blue-500' },
                  ]"
                />
              </div>

              <!-- Form -->
              <form @submit.prevent="handleSubmit" class="flex-1 flex flex-col min-h-0 space-y-4">
                <div class="flex-1 overflow-y-auto pr-2 custom-scrollbar -mr-2">
                  <div class="flex flex-col gap-4">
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

                    <!-- Source Account -->
                    <div
                      v-if="(paymentMethod === 'account' || form.type === 'transfer') && !initialAccountId"
                      :class="form.type === 'transfer' || allowedMethods.length > 1 ? '' : 'sm:col-span-2'"
                    >
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{{ form.type === 'transfer' ? 'Conta de Origem' : 'Conta' }}</label>
                        <AccountPicker v-model="form.account_id" :accounts="accounts" />
                    </div>

                    <!-- Destination Account (Only for Transfer) -->
                    <div v-if="form.type === 'transfer'">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta de Destino</label>
                        <AccountPicker v-model="form.destination_account_id" :accounts="destinationAccountOptions" />
                    </div>

                    <!-- Credit Card Selection -->
                    <div v-if="paymentMethod === 'credit_card'" :class="allowedMethods.length > 1 ? '' : 'sm:col-span-2'">
                         <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Cartão de Crédito</label>
                        <CreditCardPicker v-model="form.credit_card_id" :cards="creditCards" />
                    </div>
                </div>

                <!-- Grupo: Valor / Descrição / Categoria -->
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <!-- Amount -->
                    <div class="col-span-1">
                       <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Valor</label>
                       <CurrencyInput ref="amountInput" v-model="form.amount" required />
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
                        <DateInput v-model="form.due_date" />
                    </div>

                    <!-- Category -->
                    <div class="col-span-1">
                      <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Categoria</label>
                      <CategoryPicker :model-value="form.category_id" @update:model-value="(v) => (form.category_id = v || '')" :categories="categories" :type="form.type as 'income' | 'expense'" allow-create @created="(c) => categories.push(c as Category)" />
                    </div>

                    <!-- Fees -->
                    <div class="col-span-1">
                         <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Juros / Multa</label>
                       <CurrencyInput v-model="form.fees" />
                    </div>
                </div>

                <!-- Recorrência (criação) / série da transação (edição) -->
                <div class="mt-4">
                    <RecurrenceField
                      v-if="!isEditing"
                      v-model="recurrence"
                      :amount="form.amount"
                      :first-date="recurrenceFirstDate"
                      :is-card="paymentMethod === 'credit_card'"
                    />
                    <div
                      v-else-if="transactionToEdit?.recurrence_id"
                      class="flex items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5"
                    >
                      <VIcon name="fa-sync-alt" class="w-4 h-4 text-brand-500 shrink-0" />
                      <p class="flex-1 text-sm text-gray-700 dark:text-gray-300">
                        Faz parte de uma série
                        <span v-if="transactionToEdit.installment_number" class="font-semibold">({{ occurrenceLabel(transactionToEdit.installment_number, transactionToEdit.installment_total) }})</span>.
                        Ao salvar você escolhe se muda só esta ou também as próximas.
                      </p>
                    </div>
                </div>


                <!-- Tags -->
                <div class="mt-4">
                    <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tags</label>
                    <TagMultiSelect
                        v-model="form.tags"
                        :options="availableTags"
                        allow-create
                        @created="(t) => availableTags.push(t)"
                    />
                </div>

                <!-- Status / Data Efetivação / Data de Lançamento -->
                <div class="mt-4 grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.35fr] gap-4">
                    <!-- Status (Done) -->
                    <div class="col-span-1">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">&nbsp;</label>
                        <div class="flex items-center justify-between bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-300 dark:border-gray-600 h-11">
                            <span class="text-sm font-medium text-gray-900 dark:text-gray-300">
                                {{ form.done ? 'Efetivada' : 'Pendente' }}
                            </span>
                            <label class="relative inline-flex items-center cursor-pointer">
                                <input type="checkbox" v-model="form.done" @change="onDoneToggle" class="sr-only peer">
                                <div
                                    class="w-11 h-6 rounded-full transition-colors duration-200 relative peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 dark:peer-focus:ring-brand-800 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600"
                                    :class="form.done ? 'bg-brand-500 after:translate-x-full rtl:after:-translate-x-full after:border-white' : 'bg-gray-200 dark:bg-gray-700'"
                                ></div>
                            </label>
                        </div>
                    </div>

                    <!-- Effective Date — só editável quando Efetivada. Quem
                         dispara a efetivação é o Vencimento (due_date), não
                         esse campo: ao ligar o toggle na mão, o valor
                         default é o Vencimento (onDoneToggle); no save
                         automático e no cron (effectuate_due_transactions),
                         quando o Vencimento chega, esse campo também é
                         setado igual ao Vencimento. -->
                    <div class="col-span-1">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data Efetivação</label>
                        <DateInput v-model="form.date" :disabled="!form.done" />
                        <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">Só o dia — define saldo e mês</p>
                    </div>

                     <!-- Data de Lançamento (created_at) — dia + hora, em todos os tipos -->
                    <div class="col-span-1">
                        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data de Lançamento</label>
                        <DateTimeInput v-model="form.created_at" time-label="Hora do lançamento" />
                        <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">Quando aconteceu · padrão: agora</p>
                    </div>
                </div>

                <!-- Observações + Recibo -->
                <div class="mt-4 grid grid-cols-1 gap-4" :class="form.type !== 'transfer' ? 'sm:grid-cols-2' : ''">
                    <div class="flex flex-col">
                       <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Observações</label>
                       <textarea
                         v-model="form.notes"
                         rows="3"
                         class="w-full flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white resize-none"
                         placeholder="Detalhes adicionais..."
                       ></textarea>
                    </div>

                    <div v-if="form.type !== 'transfer'" class="flex flex-col">
                       <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Recibo / Comprovante</label>

                       <!-- Recibo já existente (edição) -->
                       <div
                         v-if="form.receipt_url && !removeExistingReceipt"
                         class="flex flex-1 flex-col gap-2 px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl"
                       >
                           <div class="flex items-center justify-between">
                               <span class="text-sm text-gray-600 dark:text-gray-300">Recibo anexado</span>
                               <button type="button" class="text-sm font-medium text-red-600 hover:text-red-700 hover:underline" @click="removeExistingReceipt = true">Remover</button>
                           </div>
                           <a
                             v-if="receiptSignedUrl && !isReceiptPdf"
                             :href="receiptSignedUrl"
                             target="_blank"
                             rel="noopener noreferrer"
                             class="block rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                           >
                               <img :src="receiptSignedUrl" alt="Comprovante" class="w-full max-h-56 object-contain" />
                           </a>
                           <iframe
                             v-else-if="receiptSignedUrl && isReceiptPdf"
                             :src="receiptSignedUrl"
                             class="w-full h-56 rounded-lg border border-gray-200 dark:border-gray-700"
                           ></iframe>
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
                <div
                  class="mt-1 flex justify-end gap-2 pt-3 border-t border-gray-100 dark:border-gray-800 shrink-0"
                  style="padding-bottom: env(safe-area-inset-bottom, 0px)"
                >
                  <button
                    type="button"
                    class="flex items-center gap-2 px-3 h-11 sm:py-1.5 sm:h-auto text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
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
                    class="flex items-center gap-2 px-3 h-11 sm:py-1.5 sm:h-auto text-sm font-medium text-white bg-brand-600 border border-transparent rounded-lg hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    :disabled="loading"
                  >
                    <svg v-if="!loading" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                    </svg>
                    <span v-else class="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></span>
                    {{ submitLabel }}
                  </button>
                </div>
              </form>

              <EditScopeModal
                :show="editScopeOpen"
                :fixed="editingRecurrenceKind === 'fixed'"
                @close="editScopeOpen = false"
                @choose="onEditScopeChosen"
              />

            </DialogPanel>
          </TransitionChild>
        </div>
      </div>
    </Dialog>
  </TransitionRoot>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { TransitionRoot, TransitionChild, Dialog, DialogPanel, DialogTitle } from '@headlessui/vue';
import 'flatpickr/dist/flatpickr.css'
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { useToast } from '@/composables/useToast';
import { useAuth } from '@/composables/useAuth';
import TagMultiSelect from '@/components/common/TagMultiSelect.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import CreditCardPicker from '@/components/financial/CreditCardPicker.vue';
import CategoryPicker from '@/components/financial/CategoryPicker.vue';
import PillTabs from '@/components/ui/PillTabs.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateInput from '@/components/ui/DateInput.vue';
import DateTimeInput from '@/components/ui/DateTimeInput.vue';
import RecurrenceField from '@/components/financial/RecurrenceField.vue';
import EditScopeModal from '@/components/financial/EditScopeModal.vue';
import {
  createRecurrencePayload,
  defaultRecurrence,
  occurrenceLabel,
  recurrenceIsValid,
  type RecurrenceValue,
} from '@/utils/recurrence';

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
  // Path no bucket "receipts" (não é uma URL de verdade — bucket é privado,
  // a leitura é sempre via signed URL gerada na hora, ver fetchReceiptSignedUrl()).
  receipt_url: null as string | null
});

// Anexo de recibo — upload só acontece no Salvar (evita arquivo órfão no
// storage se o usuário cancelar o modal antes de submeter).
const selectedReceiptFile = ref<File | null>(null);
const removeExistingReceipt = ref(false);
const RECEIPT_MAX_SIZE_BYTES = 10 * 1024 * 1024;
const RECEIPT_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];


// UI State for Selection
const paymentMethod = ref(''); // 'account' | 'credit_card'
// IDs das 2 transações + linha de transfers ligadas à transferência em edição
// (transactions não guarda destination_account_id — só existe via a tabela
// transfers, que liga as 2 pontas). Usado pra popular "Conta de Destino" e
// pra decidir, no submit, se é update (edição) em vez de criar via RPC.
const editingTransferIds = ref<{ transferId: string; originTransactionId: string; destinationTransactionId: string } | null>(null);

const amountInput = ref<InstanceType<typeof CurrencyInput> | null>(null);

const isEditing = computed(() => !!props.transactionToEdit);


// AccountPicker já esconde contas arquivadas (exceto a selecionada) — só
// falta excluir a conta de origem da lista de destino da transferência.
const destinationAccountOptions = computed(() =>
    form.value.account_id ? accounts.value.filter(a => a.id !== form.value.account_id) : accounts.value
);

// Account Methods
const getSelectedAccount = () => {
    return accounts.value.find(a => a.id === form.value.account_id);
};

const getSelectedDestinationAccount = () => {
    return accounts.value.find(a => a.id === form.value.destination_account_id);
};

// Descrição automática de transferência quando o campo fica vazio — só usa
// os nomes das contas se as duas já foram selecionadas, senão cai no
// genérico "Transferência" (mesmo fallback de antes).
const defaultTransferDescription = () => {
    const origin = getSelectedAccount()?.name;
    const destination = getSelectedDestinationAccount()?.name;
    return origin && destination ? `Transferência ${origin} para ${destination}` : 'Transferência';
};

// Preenche o campo Descrição assim que origem+destino são escolhidas (não
// só no submit) — só se ainda estiver vazio, pra não sobrescrever o que o
// usuário já digitou.
watch(
  () => [form.value.type, form.value.account_id, form.value.destination_account_id],
  () => {
    if (form.value.type === 'transfer' && !form.value.description && form.value.account_id && form.value.destination_account_id) {
      form.value.description = defaultTransferDescription();
    }
  }
);

const handlePaymentMethodChange = () => {
    // Clear selections when method changes
    if (paymentMethod.value === 'account') {
        form.value.credit_card_id = null;
    } else if (paymentMethod.value === 'credit_card') {
        form.value.account_id = null;
    } else {
        form.value.account_id = null;
        form.value.credit_card_id = null;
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

        const { data: accs } = await supabase.from('accounts').select('*, institutions(logo_base64)').eq('workspace_id', currentWorkspace.value.id).order('is_default', { ascending: false }).order('name');
        if (accs) accounts.value = accs;

        const { data: cards } = await supabase.from('credit_cards').select('*').eq('workspace_id', currentWorkspace.value.id).order('is_main', { ascending: false }).order('name');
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

// Bucket "receipts" é privado — preview inline precisa de uma signed URL
// gerada assim que o recibo existente aparece no form (não dá pra guardar
// uma URL fixa funcional). TTL de 5min cobre o tempo editando o modal.
const receiptSignedUrl = ref<string | null>(null);
const isReceiptPdf = computed(() => !!form.value.receipt_url?.toLowerCase().endsWith('.pdf'));
const fetchReceiptSignedUrl = async () => {
    receiptSignedUrl.value = null;
    const path = form.value.receipt_url;
    if (!path) return;
    const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 300);
    if (error || !data) return;
    receiptSignedUrl.value = data.signedUrl;
};
watch(() => form.value.receipt_url, fetchReceiptSignedUrl, { immediate: true });

// Só dispara no toque do usuário no toggle (@change), nunca num
// form.value = {...} de carregamento de edição — senão sobrescreveria a
// Data Efetivação real de uma transação já efetivada ao abrir pra editar.
const onDoneToggle = () => {
    if (form.value.done) {
        form.value.date = form.value.due_date || new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-');
    }
};

// ─── Recorrência ─────────────────────────────────────────────────────────────
const recurrence = ref<RecurrenceValue>(defaultRecurrence());

// 1ª ocorrência: Vencimento (pendente) ou Data Efetivação; transferência só
// tem a data.
const recurrenceFirstDate = computed(() =>
    form.value.type === 'transfer' ? form.value.date : (form.value.due_date || form.value.date)
);

const submitLabel = computed(() => {
    if (isEditing.value) return 'Salvar Alterações';
    if (recurrence.value.kind === 'installment') {
        const count = recurrence.value.totalCount - recurrence.value.startNumber + 1;
        return `Salvar ${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`;
    }
    if (recurrence.value.kind === 'fixed') return 'Salvar recorrência';
    return 'Criar Transação';
});

// Edição de transação de série: pergunta "só esta" × "esta e as próximas"
// antes de salvar (EditScopeModal); null = ainda não perguntou.
const editScope = ref<'one' | 'forward' | null>(null);
const editScopeOpen = ref(false);
const editingRecurrenceKind = ref<'fixed' | 'installment' | null>(null);

watch(() => props.transactionToEdit?.recurrence_id, async (recurrenceId) => {
    editingRecurrenceKind.value = null;
    if (!recurrenceId) return;
    const { data } = await supabase.from('recurrences').select('kind').eq('id', recurrenceId).maybeSingle();
    editingRecurrenceKind.value = (data?.kind as 'fixed' | 'installment') ?? null;
}, { immediate: true });

const onEditScopeChosen = (scope: 'one' | 'forward') => {
    editScope.value = scope;
    editScopeOpen.value = false;
    handleSubmit();
};

// "Esta e as próximas": mesmos campos nas próximas pendentes (e na série,
// para os lançamentos automáticos da fixa).
const applyForwardChanges = async (transactionId: string, isTransfer: boolean) => {
    const changes: Record<string, unknown> = {
        amount: Math.abs(form.value.amount),
        merchant_name: form.value.description || defaultTransferDescription(),
        notes: form.value.notes || '',
        tag_ids: form.value.tags,
    };
    if (!isTransfer) {
        changes.category_id = form.value.category_id || '';
        if (paymentMethod.value === 'account' && form.value.account_id) changes.account_id = form.value.account_id;
    }
    const { error } = await supabase.rpc('update_recurrence_forward', {
        p_transaction_id: transactionId,
        p_changes: changes,
    });
    if (error) throw error;
};

const createRecurrence = async (workspaceId: string) => {
    const isTransfer = form.value.type === 'transfer';
    const { data, error } = await supabase.rpc('create_recurrence', {
        p: createRecurrencePayload({
            workspaceId,
            type: form.value.type,
            accountId: isTransfer || paymentMethod.value === 'account' ? form.value.account_id : null,
            destinationAccountId: isTransfer ? form.value.destination_account_id : null,
            creditCardId: !isTransfer && paymentMethod.value === 'credit_card' ? form.value.credit_card_id : null,
            categoryId: isTransfer ? null : form.value.category_id,
            merchantName: form.value.description || (isTransfer ? defaultTransferDescription() : ''),
            notes: form.value.notes,
            amount: form.value.amount,
            tagIds: form.value.tags,
            firstDate: recurrenceFirstDate.value,
            done: form.value.done,
            value: recurrence.value,
        }),
    });
    if (error) throw error;
    const recurrenceId = data?.recurrence_id as string | undefined;
    const transactionIds = (data?.transaction_ids as string[] | undefined) ?? [];

    // Data de Lançamento escolhida vale para toda a série.
    if (recurrenceId) {
        const { error: launchError } = await supabase
            .from('transactions')
            .update({ created_at: form.value.created_at })
            .eq('recurrence_id', recurrenceId);
        if (launchError) throw launchError;
    }

    // Comprovante fica na 1ª ocorrência.
    const firstId = transactionIds[0];
    if (firstId && selectedReceiptFile.value && !isTransfer) {
        const path = `${workspaceId}/${firstId}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
        const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
        if (uploadError) throw uploadError;
        await supabase.from('transactions').update({ receipt_url: path }).eq('id', firstId);
    }

    const count = transactionIds.length;
    success(recurrence.value.kind === 'fixed'
        ? 'Recorrência fixa mensal criada!'
        : `${count} ${count === 1 ? 'lançamento criado' : 'lançamentos criados'} e vinculados!`);
};

const handleSubmit = async () => {
    if (!currentWorkspace.value || !user.value) return;

    // Vencimento hoje ou no passado = efetiva na hora (não espera o cron
    // de 3h05 pra marcar transação lançada retroativa). Data Efetivação
    // acompanha o Vencimento nesse caso — mesma regra do cron.
    const todayStr = new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-');
    if (form.value.due_date && form.value.due_date <= todayStr) {
        form.value.done = true;
        form.value.date = form.value.due_date;
    }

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

    if (!isEditing.value) {
        const recurrenceError = recurrenceIsValid(recurrence.value);
        if (recurrenceError) {
            showError(recurrenceError);
            return;
        }
    }

    if (isEditing.value && props.transactionToEdit?.recurrence_id && editScope.value === null) {
        editScopeOpen.value = true;
        return;
    }
    const scope = editScope.value;
    editScope.value = null;

    loading.value = true;
    try {
        if (!isEditing.value && recurrence.value.kind !== 'none') {
            await createRecurrence(currentWorkspace.value.id);
        } else if (form.value.type === 'transfer' && isEditing.value && editingTransferIds.value) {
             // Editar transferência = UPDATE direto nos 2 lados + na linha de
             // transfers. NÃO pode chamar create_transfer aqui — isso criaria
             // uma transferência NOVA duplicada, deixando a original intacta
             // (bug corrigido: o código antigo chamava create_transfer sempre,
             // mesmo editando).
             const { originTransactionId, destinationTransactionId, transferId } = editingTransferIds.value;
             const description = form.value.description || defaultTransferDescription();

             const { error: originError } = await supabase
                .from('transactions')
                .update({
                    account_id: form.value.account_id,
                    amount: -Math.abs(form.value.amount),
                    date: form.value.date,
                    merchant_name: description,
                    notes: form.value.notes || null,
                    done: form.value.done,
                    created_at: form.value.created_at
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
                    notes: form.value.notes || null,
                    done: form.value.done,
                    created_at: form.value.created_at
                })
                .eq('id', destinationTransactionId);
             if (destError) throw destError;

             const { error: transferError } = await supabase
                .from('transfers')
                .update({ description })
                .eq('id', transferId);
             if (transferError) throw transferError;

             if (scope === 'forward') await applyForwardChanges(originTransactionId, true);

             success('Transferência atualizada com sucesso!');

        } else if (form.value.type === 'transfer') {
             // Handle Transfer via RPC
             const { data: transferId, error } = await supabase.rpc('create_transfer', {
                p_workspace_id: currentWorkspace.value.id,
                p_origin_account_id: form.value.account_id,
                p_destination_account_id: form.value.destination_account_id,
                p_amount: form.value.amount,
                p_date: form.value.date,
                p_description: form.value.description || defaultTransferDescription(),
                p_notes: form.value.notes || null,
                p_done: form.value.done,
             });

             if (error) throw error;

             // create_transfer grava created_at = now(); aplica a Data de
             // Lançamento escolhida nas duas pernas.
             const { data: legs, error: legsError } = await supabase
                .from('transfers')
                .select('origin_transaction_id, destination_transaction_id')
                .eq('id', transferId)
                .single();
             if (legsError) throw legsError;
             const { error: launchError } = await supabase
                .from('transactions')
                .update({ created_at: form.value.created_at })
                .in('id', [legs.origin_transaction_id, legs.destination_transaction_id]);
             if (launchError) throw launchError;

             success('Transferência realizada com sucesso!');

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

            if (scope === 'forward' && transactionId) await applyForwardChanges(transactionId, false);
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
        recurrence.value = defaultRecurrence();
        editScope.value = null;
        editScopeOpen.value = false;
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
                receipt_url: null
            };
            selectedReceiptFile.value = null;
            removeExistingReceipt.value = false;

            // Prefill vindo do "Reajustar Saldo" (Contas): tenta achar uma
            // categoria de ajuste já existente pro tipo — se não achar,
            // segue sem categoria (usuário escolhe na hora).
            if (props.initialDescription) {
                const match = categories.value.find(c =>
                    c.type === props.initialType && c.name.toLowerCase().includes('ajuste')
                );
                if (match) {
                    form.value.category_id = match.id;
                }
            }

            // Set initial payment method based on restrictions or initialAccountId
            // (account_id do form já vem certo lá em cima — AccountPicker
            // sincroniza o texto sozinho, não precisa mexer aqui.)
            if (props.initialType !== 'transfer') {
                if (props.allowedMethods.length === 1) {
                    paymentMethod.value = props.allowedMethods[0];
                } else if (props.initialAccountId) {
                    paymentMethod.value = 'account';
                } else {
                    paymentMethod.value = '';
                }
            }
        }

        setTimeout(() => amountInput.value?.focus(), 100);
    }
});

watch(() => form.value.type, (newType) => {
    form.value.category_id = '';

    // Switch Payment Method if invalid
    if (newType === 'income' && paymentMethod.value === 'credit_card') {
        paymentMethod.value = 'account';
        form.value.credit_card_id = null;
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
