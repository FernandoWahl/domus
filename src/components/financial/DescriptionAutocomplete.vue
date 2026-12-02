<template>
  <div class="relative">
    <input
      ref="inputRef"
      aria-label="Descrição"
      v-bind="$attrs"
      :value="modelValue"
      type="text"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="open && active >= 0 ? `${listId}-${active}` : undefined"
      @input="onInput"
      @keydown="onKeydown"
      @blur="close"
    />
    <ul
      v-if="open"
      :id="listId"
      role="listbox"
      aria-label="Sugestões das suas transações anteriores"
      class="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
    >
      <li
        v-for="(item, index) in suggestions"
        :id="`${listId}-${index}`"
        :key="item.name"
        role="option"
        :aria-selected="index === active"
        class="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-sm text-gray-800 dark:text-white/90"
        :class="index === active ? 'bg-brand-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/5'"
        @mousedown.prevent="pick(item)"
        @mouseenter="active = index"
      >
        <span class="min-w-0 truncate">{{ item.name }}</span>
        <span class="shrink-0 text-xs tabular-nums text-gray-400 dark:text-gray-500" :title="`Usada ${item.count} ${item.count === 1 ? 'vez' : 'vezes'}`">{{ item.count }}×</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, useId } from 'vue';
import { storeToRefs } from 'pinia';
import { useWorkspaceStore } from '@/stores/workspace';
import { useTransactionSuggestions } from '@/composables/useTransactionSuggestions';
import type { DescriptionSuggestion } from '@/lib/transactionSuggestions';

// Campo de descrição com autocompletar a partir das transações antigas da casa.
// Classe, id, placeholder, required etc. vão direto pro <input> (inheritAttrs
// desligado), então o campo mantém o visual de cada tela.
defineOptions({ inheritAttrs: false });

const props = defineProps<{
  modelValue: string;
  /** Tipo do lançamento: só despesa sugere despesa, só receita sugere receita. Transferência não sugere. */
  type: string;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
  /** Escolheu uma sugestão (a descrição já foi atualizada). A tela pode usar a categoria. */
  select: [suggestion: DescriptionSuggestion];
}>();

const DEBOUNCE_MS = 180;

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { suggest } = useTransactionSuggestions();

const listId = `desc-suggestions-${useId()}`;
const inputRef = ref<HTMLInputElement>();
const suggestions = ref<DescriptionSuggestion[]>([]);
const open = ref(false);
const active = ref(-1);

let timer: ReturnType<typeof setTimeout> | undefined;
// Resposta de uma busca antiga não pode sobrescrever a de um texto mais novo.
let searchSeq = 0;

const close = () => {
  open.value = false;
  active.value = -1;
};

const search = async (term: string) => {
  const workspaceId = currentWorkspace.value?.id;
  if (!workspaceId || (props.type !== 'income' && props.type !== 'expense')) {
    close();
    return;
  }
  const seq = ++searchSeq;
  const found = await suggest(workspaceId, props.type, term);
  if (seq !== searchSeq) return;
  suggestions.value = found;
  active.value = -1;
  // Só abre se o campo ainda tem foco (a pessoa pode ter saído enquanto buscava).
  open.value = found.length > 0 && document.activeElement === inputRef.value;
};

// Só digitação abre a lista: preencher o campo por código (abrir um lançamento
// pra editar, "salvar e criar nova") não deve mostrar sugestões.
const onInput = (event: Event) => {
  const value = (event.target as HTMLInputElement).value;
  emit('update:modelValue', value);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void search(value), DEBOUNCE_MS);
};

const pick = (item: DescriptionSuggestion) => {
  if (timer) clearTimeout(timer);
  searchSeq++;
  emit('update:modelValue', item.name);
  emit('select', item);
  close();
};

const onKeydown = (event: KeyboardEvent) => {
  if (!open.value || event.isComposing) return;
  const last = suggestions.value.length - 1;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    active.value = active.value >= last ? 0 : active.value + 1;
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    active.value = active.value <= 0 ? last : active.value - 1;
  } else if (event.key === 'Enter' && active.value >= 0) {
    // Enter escolhe a sugestão destacada em vez de enviar o formulário.
    event.preventDefault();
    pick(suggestions.value[active.value]);
  } else if (event.key === 'Escape') {
    // Fecha só a lista; sem isso o Esc também fecharia o modal inteiro.
    event.preventDefault();
    event.stopPropagation();
    close();
  } else if (event.key === 'Tab') {
    close();
  }
};

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
  searchSeq++;
});
</script>
