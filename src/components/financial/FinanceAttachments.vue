<template>
  <section class="space-y-3 rounded-lg bg-gray-50 p-3 dark:bg-gray-800/60" :aria-label="title">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm font-medium text-gray-700 dark:text-gray-200">{{ title }}</p>
      <span v-if="loading" class="text-xs text-gray-500 dark:text-gray-400">Carregando…</span>
    </div>

    <p v-if="!loading && !attachments.length" class="text-xs text-gray-500 dark:text-gray-400">{{ emptyText }}</p>

    <ul v-if="attachments.length" class="divide-y divide-gray-200 text-sm dark:divide-gray-700">
      <li v-for="att in attachments" :key="att.id" class="flex items-center gap-3 py-2">
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-semibold text-gray-600 dark:bg-gray-900 dark:text-gray-300" aria-hidden="true">
          {{ isPdfAttachment(att.mime_type, att.file_name) ? 'PDF' : 'IMG' }}
        </span>
        <div class="min-w-0 flex-1">
          <button
            type="button"
            class="block max-w-full truncate text-left font-medium text-brand-600 hover:underline dark:text-brand-400"
            :disabled="opening === att.id"
            @click="openAttachment(att)"
          >{{ att.file_name }}</button>
          <p class="truncate text-xs text-gray-500 dark:text-gray-400">
            {{ attachmentKindLabel(att.kind) }}<template v-if="itemLabel(att.payable_item_id)"> · {{ itemLabel(att.payable_item_id) }}</template><template v-if="att.size_bytes"> · {{ formatFileSize(att.size_bytes) }}</template> · {{ formatDateBR(att.created_at.slice(0, 10)) }}
          </p>
        </div>
        <button
          v-if="canWriteFinance"
          type="button"
          class="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
          :aria-label="`Remover ${att.file_name}`"
          @click="toRemove = att"
        ><ActionIcon name="delete" size="sm" /></button>
      </li>
    </ul>

    <div v-if="canWriteFinance" class="flex flex-wrap items-end gap-2">
      <div class="min-w-[9rem] flex-1">
        <label :for="`${uid}-kind`" class="mb-1 block text-xs text-gray-500 dark:text-gray-400">Tipo</label>
        <select :id="`${uid}-kind`" v-model="kind" class="h-11 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
          <option v-for="k in ATTACHMENT_KINDS" :key="k.value" :value="k.value">{{ k.label }}</option>
        </select>
      </div>
      <div v-if="items && items.length" class="min-w-[9rem] flex-1">
        <label :for="`${uid}-item`" class="mb-1 block text-xs text-gray-500 dark:text-gray-400">Item (opcional)</label>
        <select :id="`${uid}-item`" v-model="itemId" class="h-11 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white">
          <option value="">A dívida toda</option>
          <option v-for="i in items" :key="i.id" :value="i.id">{{ i.label }}</option>
        </select>
      </div>
      <input aria-label="Item (opcional)"
        ref="fileInput"
        type="file"
        class="hidden"
        :accept="ATTACHMENT_ACCEPT_ATTR"
        @change="onFileChosen"
      />
      <Button size="sm" variant="outline" icon="attach" :disabled="uploading" :on-click="() => fileInput?.click()">
        {{ uploading ? 'Enviando…' : 'Anexar arquivo' }}
      </Button>
    </div>
    <p v-if="canWriteFinance" class="text-xs text-gray-500 dark:text-gray-400">PDF ou imagem, até 10 MB.</p>

    <ConfirmModal
      :show="!!toRemove"
      title="Remover anexo"
      confirm-label="Remover"
      confirming-label="Removendo..."
      :message="toRemove ? `Remover ${toRemove.file_name}? O arquivo é apagado de vez.` : ''"
      :loading="removing"
      @confirm="confirmRemove"
      @cancel="toRemove = null"
    />
  </section>
</template>

<script setup lang="ts">
// Lista de anexos de uma dívida (A pagar) ou de um a receber: abre por URL
// assinada (bucket privado), sobe e remove. Quem só lê o espaço vê a lista.
import { computed, ref, toRef, useId, watch } from 'vue';
import ActionIcon from '@/components/ui/ActionIcon.vue';
import Button from '@/components/ui/Button.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import { useToast } from '@/composables/useToast';
import { useWorkspaceRole } from '@/composables/useWorkspaceRole';
import {
  AttachmentValidationError, attachmentSignedUrl, removeAttachment, uploadAttachment, useFinanceAttachments,
  type FinanceAttachment,
} from '@/composables/useFinanceAttachments';
import {
  ATTACHMENT_ACCEPT_ATTR, ATTACHMENT_KINDS, attachmentKindLabel, defaultAttachmentKind, formatFileSize, isPdfAttachment,
  type AttachmentKind, type AttachmentOwner,
} from '@/utils/financeAttachments';
import { formatDateBR } from '@/utils/recurrence';

const props = withDefaults(defineProps<{
  workspaceId: string;
  owner: AttachmentOwner;
  /** Itens da dívida (sessões/parcelas) pra ligar o anexo a um deles. */
  items?: { id: string; label: string }[];
  title?: string;
  emptyText?: string;
  /** Só lista e abre (ex.: NFs da dívida vistas a partir do A receber). */
  readonly?: boolean;
}>(), {
  items: () => [],
  title: 'Anexos',
  emptyText: 'Nenhum arquivo anexado.',
  readonly: false,
});

const emit = defineEmits<{ (e: 'changed', count: number): void }>();

const uid = useId();
const { success, error: showError } = useToast();
const role = useWorkspaceRole();
const canWriteFinance = computed(() => !props.readonly && role.canWriteFinance.value);
const { attachments, loading, load } = useFinanceAttachments(toRef(props, 'owner'));

const kind = ref<AttachmentKind>(defaultAttachmentKind(props.owner));
const itemId = ref('');
const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const opening = ref<string | null>(null);
const toRemove = ref<FinanceAttachment | null>(null);
const removing = ref(false);

const itemLabels = computed(() => new Map(props.items.map((i) => [i.id, i.label])));
const itemLabel = (id: string | null) => (id ? itemLabels.value.get(id) ?? null : null);

const reload = async () => {
  try {
    await load();
    emit('changed', attachments.value.length);
  } catch (err) {
    console.error('Erro ao carregar anexos:', err);
    showError('Não foi possível carregar os anexos.');
  }
};

watch(
  () => [props.owner.payableId, props.owner.receivableId],
  () => {
    kind.value = defaultAttachmentKind(props.owner);
    itemId.value = '';
    void reload();
  },
  { immediate: true },
);

const onFileChosen = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  uploading.value = true;
  try {
    const owner: AttachmentOwner = props.owner.payableId
      ? { payableId: props.owner.payableId, payableItemId: itemId.value || null }
      : props.owner;
    await uploadAttachment({ workspaceId: props.workspaceId, owner, file, kind: kind.value });
    success('Arquivo anexado.');
    await reload();
  } catch (err) {
    if (err instanceof AttachmentValidationError) {
      showError(err.message);
    } else {
      console.error('Erro ao anexar arquivo:', err);
      showError('Não foi possível anexar o arquivo.');
    }
  } finally {
    uploading.value = false;
  }
};

// A aba é aberta antes do await: navegador mobile bloqueia window.open
// depois de uma promessa (perde o gesto do clique).
const openAttachment = async (att: FinanceAttachment) => {
  opening.value = att.id;
  const tab = window.open('', '_blank');
  try {
    const url = await attachmentSignedUrl(att.storage_path);
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      window.location.href = url;
    }
  } catch (err) {
    tab?.close();
    console.error('Erro ao abrir anexo:', err);
    showError('Não foi possível abrir o arquivo.');
  } finally {
    opening.value = null;
  }
};

const confirmRemove = async () => {
  const att = toRemove.value;
  if (!att) return;
  removing.value = true;
  try {
    await removeAttachment(att);
    success('Anexo removido.');
    toRemove.value = null;
    await reload();
  } catch (err) {
    console.error('Erro ao remover anexo:', err);
    showError('Não foi possível remover o anexo.');
  } finally {
    removing.value = false;
  }
};
</script>
