// Partes iguais dos modais de lançamento (TransactionModal: conta;
// CardTransactionModal: cartão). Cada modal continua com o seu formulário.
import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { supabase } from '@/lib/supabase';
import { useOverlayHistory } from '@/composables/useOverlayHistory';

const RECEIPT_MAX_SIZE_BYTES = 10 * 1024 * 1024;
const RECEIPT_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

// Comprovante: escolher ou arrastar o arquivo e mostrar o que já está salvo.
export function useReceiptPicker(options: {
  receiptUrl: () => string | null | undefined;
  selectedFile: Ref<File | null>;
  onError: (message: string) => void;
}) {
  const isDraggingReceipt = ref(false);
  const receiptFileInputRef = ref<HTMLInputElement | null>(null);

  const validateReceiptFile = (file: File): boolean => {
    if (!RECEIPT_ACCEPTED_TYPES.includes(file.type)) {
      options.onError('Formato inválido. Envie uma imagem (JPG, PNG, WEBP) ou PDF.');
      return false;
    }
    if (file.size > RECEIPT_MAX_SIZE_BYTES) {
      options.onError('Arquivo muito grande. Tamanho máximo: 10MB.');
      return false;
    }
    return true;
  };

  const onReceiptFileSelected = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    if (!file) {
      options.selectedFile.value = null;
      return;
    }
    if (!validateReceiptFile(file)) {
      input.value = '';
      return;
    }
    options.selectedFile.value = file;
  };

  const onReceiptDrop = (event: DragEvent) => {
    isDraggingReceipt.value = false;
    const file = event.dataTransfer?.files?.[0] || null;
    if (!file || !validateReceiptFile(file)) return;
    options.selectedFile.value = file;
  };

  const clearSelectedReceiptFile = () => {
    options.selectedFile.value = null;
    if (receiptFileInputRef.value) receiptFileInputRef.value.value = '';
  };

  // Bucket "receipts" é privado: a prévia precisa de uma signed URL gerada
  // quando o comprovante salvo aparece no form. TTL de 5 min cobre a edição.
  const receiptSignedUrl = ref<string | null>(null);
  const isReceiptPdf = computed(() => !!options.receiptUrl()?.toLowerCase().endsWith('.pdf'));
  const fetchReceiptSignedUrl = async () => {
    receiptSignedUrl.value = null;
    const path = options.receiptUrl();
    if (!path) return;
    const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 300);
    if (error || !data) return;
    receiptSignedUrl.value = data.signedUrl;
  };
  watch(options.receiptUrl, fetchReceiptSignedUrl, { immediate: true });

  return {
    isDraggingReceipt, receiptFileInputRef, onReceiptFileSelected, onReceiptDrop,
    clearSelectedReceiptFile, receiptSignedUrl, isReceiptPdf,
  };
}

// Fechar o modal: voltar do sistema e Esc fecham; clique fora não.
// O Dialog do Headless UI exige um @close, que recebe ignoreDialogClose: um
// clique perdido apagava o que estava sendo digitado (e, com um modal de
// dentro aberto, Concluir/Cancelar também caíam como "clique fora").
export function useExplicitModalClose(isOpen: Ref<boolean>, close: () => void) {
  const overlay = useOverlayHistory(isOpen, close);
  const ignoreDialogClose = () => {};

  // Esc fecha, menos com um modal de dentro aberto por cima e quando outro
  // campo já tratou o Esc (a lista de sugestões da descrição só fecha a lista).
  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !isOpen.value || event.defaultPrevented || overlay.hasOverlayAbove()) return;
    close();
  };
  onMounted(() => window.addEventListener('keydown', onEscape));
  onBeforeUnmount(() => window.removeEventListener('keydown', onEscape));

  return { ignoreDialogClose };
}

// Editar um lançamento de série pergunta o escopo ("Só esta" ou "Esta e as
// próximas") antes de salvar.
export function useRecurrenceEditScope(recurrenceId: () => string | null | undefined, submit: () => unknown) {
  const editScope = ref<'one' | 'forward' | null>(null);
  const editScopeOpen = ref(false);
  const editingRecurrenceKind = ref<'fixed' | 'installment' | null>(null);

  watch(recurrenceId, async (id) => {
    editingRecurrenceKind.value = null;
    if (!id) return;
    const { data } = await supabase.from('recurrences').select('kind').eq('id', id).maybeSingle();
    editingRecurrenceKind.value = (data?.kind as 'fixed' | 'installment') ?? null;
  }, { immediate: true });

  const onEditScopeChosen = (scope: 'one' | 'forward') => {
    editScope.value = scope;
    editScopeOpen.value = false;
    submit();
  };

  return { editScope, editScopeOpen, editingRecurrenceKind, onEditScopeChosen };
}
