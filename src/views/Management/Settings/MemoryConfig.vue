<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <div class="space-y-5">
      <p class="text-sm text-gray-500 dark:text-gray-400">
        Fatos que o Cato guarda sobre a família pra lembrar nas próximas conversas, no app, no Telegram e nas integrações.
        Ele grava sozinho quando você conta algo assim, ou quando você pede ("lembra que…"). Aqui você confere, corrige e apaga.
      </p>

      <PageCard bare>
        <div class="space-y-4">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">
                Memórias
                <span v-if="memories.length" class="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">{{ memories.length }}</span>
              </h3>
              <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">As mais importantes vão primeiro pro Cato.</p>
            </div>
            <Button v-if="memories.length" variant="primary" size="sm" icon="plus" :on-click="() => openEditor()">Nova memória</Button>
          </div>

          <LoadingSpinner v-if="loading" size="md" />

          <div v-else-if="!memories.length" class="flex flex-col gap-4 rounded-xl border border-dashed border-gray-300 p-5 dark:border-gray-700">
            <p class="text-base font-semibold text-gray-800 dark:text-white/90">O Cato ainda não guardou nada</p>
            <p class="text-sm text-gray-600 dark:text-gray-300">Conte pra ele no chat, ou escreva aqui. Exemplos:</p>
            <ul class="space-y-1.5 text-sm text-gray-600 dark:text-gray-300">
              <li v-for="example in EXAMPLES" :key="example" class="flex gap-2"><span class="text-brand-500">•</span>{{ example }}</li>
            </ul>
            <Button variant="primary" size="sm" icon="plus" class="self-start" :on-click="() => openEditor()">Escrever a primeira</Button>
          </div>

          <ul v-else class="space-y-2">
            <li
              v-for="m in memories"
              :key="m.id"
              class="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800 sm:flex-row sm:items-center"
            >
              <div class="min-w-0 flex-1 space-y-1.5">
                <p class="break-words text-sm text-gray-800 dark:text-white/90">{{ m.content }}</p>
                <div class="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                  <span class="rounded-full px-2 py-0.5 font-semibold" :class="importanceClass(m.importance)">{{ importanceLabel(m.importance) }}</span>
                  <span>{{ SOURCE_LABEL[m.source] ?? m.source }} · {{ formatDate(m.created_at) }}</span>
                </div>
              </div>
              <div class="flex shrink-0 gap-2">
                <Button variant="outline" size="sm" :on-click="() => openEditor(m)">Editar</Button>
                <button
                  type="button"
                  class="h-9 rounded-lg border border-red-300 px-3 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10"
                  @click="deleteTarget = m"
                >Apagar</button>
              </div>
            </li>
          </ul>
        </div>
      </PageCard>
    </div>

    <BaseModal :show="editor.show" size="md" :title="editor.id ? 'Editar memória' : 'Nova memória'" :footer-close="false" @close="closeEditor">
      <form class="space-y-5" @submit.prevent="submitEditor">
        <label class="block space-y-1.5">
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">O que o Cato deve lembrar</span>
          <textarea
            ref="contentInput"
            v-model="editor.content"
            rows="3"
            :maxlength="MEMORY_MAX_LENGTH"
            required
            placeholder="Ex.: A família é vegetariana."
            class="w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90"
          />
          <span class="flex justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>Uma frase curta, que faça sentido sozinha.</span>
            <span>{{ editor.content.length }}/{{ MEMORY_MAX_LENGTH }}</span>
          </span>
        </label>
        <div class="space-y-2">
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Importância</span>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="opt in IMPORTANCE_OPTIONS"
              :key="opt.value"
              type="button"
              class="h-9 rounded-full border px-3 text-sm"
              :class="editor.importance === opt.value
                ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-600 dark:text-brand-400'
                : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'"
              :aria-pressed="editor.importance === opt.value"
              @click="editor.importance = opt.value"
            >{{ opt.label }}</button>
          </div>
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button variant="outline" size="sm" icon="cancel" :on-click="closeEditor">Cancelar</Button>
          <Button variant="primary" size="sm" icon="save" :disabled="editor.saving || !normalizeMemory(editor.content)" :on-click="submitEditor">
            {{ editor.saving ? 'Salvando...' : 'Salvar' }}
          </Button>
        </div>
      </template>
    </BaseModal>

    <ConfirmModal
      :show="!!deleteTarget"
      title="Apagar memória?"
      :message="deleteTarget ? `O Cato esquece: “${deleteTarget.content}”` : ''"
      confirm-label="Apagar"
      confirming-label="Apagando..."
      :loading="deleting"
      @cancel="deleteTarget = null"
      @confirm="confirmDelete"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Configurações › Memória do Cato — ver/criar/editar/apagar as memórias que o
// Cato usa no contexto (cato-memory.ts).
import { nextTick, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import { useNotification } from '@/composables/useNotification';
import { useWorkspaceStore } from '@/stores/workspace';
import {
  createMemory,
  deleteMemory,
  IMPORTANCE_OPTIONS,
  importanceLabel,
  listMemories,
  MEMORY_MAX_LENGTH,
  normalizeMemory,
  SOURCE_LABEL,
  updateMemory,
  type CatoMemory,
} from '@/composables/useCatoMemories';

const currentPageTitle = ref('Memória do Cato');
const { success, error: notifyError } = useNotification();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const EXAMPLES = [
  'A família é vegetariana.',
  'A Ana faz aniversário em 12/03.',
  'Estamos juntando dinheiro pra trocar de carro em 2027.',
  'Prefere pagar à vista a parcelar.',
];

const memories = ref<CatoMemory[]>([]);
const loading = ref(true);

const editor = ref({ show: false, id: null as string | null, content: '', importance: 3, saving: false });
const contentInput = ref<HTMLTextAreaElement | null>(null);

const deleteTarget = ref<CatoMemory | null>(null);
const deleting = ref(false);

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const importanceClass = (value: number) =>
  value >= 5
    ? 'bg-brand-500/15 text-brand-600 dark:text-brand-400'
    : value === 4
      ? 'bg-blue-light-500/15 text-blue-light-600 dark:text-blue-light-400'
      : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';

const errorMessage = (err: unknown, fallback: string) => (err instanceof Error && err.message) || (err as { message?: string })?.message || fallback;

const fetchMemories = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    memories.value = await listMemories(currentWorkspace.value.id);
  } catch (err: unknown) {
    notifyError('Erro', errorMessage(err, 'Não foi possível carregar as memórias.'));
  } finally {
    loading.value = false;
  }
};

const openEditor = async (memory?: CatoMemory) => {
  editor.value = { show: true, id: memory?.id ?? null, content: memory?.content ?? '', importance: memory?.importance ?? 3, saving: false };
  await nextTick();
  contentInput.value?.focus();
};
const closeEditor = () => { editor.value.show = false; };

const submitEditor = async () => {
  const content = normalizeMemory(editor.value.content);
  if (!currentWorkspace.value || !content || editor.value.saving) return;
  editor.value.saving = true;
  try {
    if (editor.value.id) await updateMemory(editor.value.id, content, editor.value.importance);
    else await createMemory(currentWorkspace.value.id, content, editor.value.importance);
    success('Salvo', editor.value.id ? 'Memória atualizada.' : 'O Cato vai lembrar disso.');
    editor.value.show = false;
    await fetchMemories();
  } catch (err: unknown) {
    notifyError('Erro', errorMessage(err, 'Não foi possível salvar a memória.'));
  } finally {
    editor.value.saving = false;
  }
};

const confirmDelete = async () => {
  if (!deleteTarget.value) return;
  deleting.value = true;
  try {
    await deleteMemory(deleteTarget.value.id);
    success('Apagada', 'O Cato esqueceu essa memória.');
    deleteTarget.value = null;
    await fetchMemories();
  } catch (err: unknown) {
    notifyError('Erro', errorMessage(err, 'Não foi possível apagar a memória.'));
  } finally {
    deleting.value = false;
  }
};

watch(() => currentWorkspace.value?.id, fetchMemories);
onMounted(fetchMemories);
</script>
