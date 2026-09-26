<template>
  <div class="flex items-start gap-1.5">
  <Combobox v-model="selectedTags" multiple as="div" class="flex-1 min-w-0" v-slot="{ open }">
    <div ref="triggerRef" class="relative">
      <div
        class="relative w-full cursor-default overflow-hidden rounded-lg border border-gray-300 bg-white dark:bg-gray-800 dark:border-gray-600 text-left shadow-sm focus-within:ring-2 focus-within:ring-brand-500 focus-within:border-brand-500 sm:text-sm min-h-[44px]"
      >
        <div class="flex flex-wrap items-center gap-2 p-2 pr-10">
            <span
                v-for="tag in currentSelectedTags"
                :key="tag.id"
                class="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-600"
            >
                <span class="w-2 h-2 rounded-full mr-1.5" :style="{ backgroundColor: tag.color }"></span>
                {{ tag.name }}
                <button
                    type="button"
                    class="ml-1.5 inline-flex flex-shrink-0 h-4 w-4 rounded-full text-gray-400 hover:bg-gray-200 hover:text-gray-500 focus:outline-none focus:bg-gray-500 focus:text-white dark:hover:bg-gray-600 dark:hover:text-gray-200"
                    @click.stop="removeTag(tag)"
                >
                    <span class="sr-only">Remove tag</span>
                    <svg class="h-2 w-2 m-auto" stroke="currentColor" fill="none" viewBox="0 0 8 8">
                        <path stroke-linecap="round" stroke-width="1.5" d="M1 1l6 6m0-6L1 7" />
                    </svg>
                </button>
            </span>
            <ComboboxInput
                class="w-full min-w-[120px] flex-1 border-none py-1 pl-1 pr-2 text-sm leading-5 text-gray-900 dark:text-gray-100 bg-transparent focus:ring-0 focus:outline-none outline-none placeholder:text-gray-400"
                :displayValue="() => ''"
                @change="query = $event.target.value"
                @click="!open && comboButton?.$el.click()"
                :placeholder="options.length === 0 && allowCreate ? 'Nenhuma tag ainda — crie no +' : 'Buscar tags...'"
                autocomplete="off"
            />
        </div>
        
        <ComboboxButton ref="comboButton" class="absolute inset-y-0 right-0 flex items-center pr-2">
           <svg class="h-5 w-5 text-gray-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fill-rule="evenodd" d="M10 3a1 1 0 01.707.293l3 3a1 1 0 01-1.414 1.414L10 5.414 7.707 7.707a1 1 0 01-1.414-1.414l3-3A1 1 0 0110 3zm-3.707 9.293a1 1 0 011.414 0L10 14.586l2.293-2.293a1 1 0 011.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clip-rule="evenodd" />
            </svg>
        </ComboboxButton>
      </div>
      <Teleport to="body">
        <div v-if="open" ref="panelWrapperRef" :style="panelStyle" class="z-[100050]" @vue:mounted="reposition">
          <TransitionRoot
            appear
            show
            leave="transition ease-in duration-100"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
            @after-leave="query = ''"
          >
            <ComboboxOptions
              static
              class="max-h-60 w-full overflow-auto rounded-md bg-white dark:bg-gray-800 py-1 text-base shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none sm:text-sm custom-scrollbar border border-gray-200 dark:border-gray-700"
            >
              <div
                v-if="filteredTags.length === 0 && query !== ''"
                class="relative cursor-default select-none py-2 px-4 text-gray-700 dark:text-gray-400"
              >
                Nenhuma tag encontrada.
              </div>
              <li
                v-if="allowCreate && query.trim()"
                class="flex items-center gap-2 cursor-pointer select-none py-2 px-3 text-sm text-brand-600 dark:text-brand-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                @mousedown.prevent="openCreate"
              >
                <VIcon name="fa-plus" class="w-3 h-3" />
                Criar tag "{{ query.trim() }}"
              </li>

              <ComboboxOption
                v-for="tag in filteredTags"
                as="template"
                :key="tag.id"
                :value="tag.id"
                v-slot="{ selected, active }"
              >
                <li
                  class="relative cursor-default select-none py-2 pl-3 pr-9"
                  :class="{
                    'bg-brand-50 text-brand-900 dark:bg-brand-900/20 dark:text-brand-100': active,
                    'text-gray-900 dark:text-gray-100': !active,
                  }"
                >
                  <div class="flex items-center">
                    <span
                      class="inline-block h-2 w-2 flex-shrink-0 rounded-full"
                      :style="{ backgroundColor: tag.color }"
                      aria-hidden="true"
                    />
                    <span
                      class="ml-3 truncate"
                      :class="{ 'font-semibold': selected, 'font-normal': !selected }"
                    >
                      {{ tag.name }}
                    </span>
                  </div>

                  <span
                    v-if="selected"
                    class="absolute inset-y-0 right-0 flex items-center pr-4"
                    :class="active ? 'text-brand-600 dark:text-brand-400' : 'text-brand-600 dark:text-brand-400'"
                  >
                    <svg class="h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                      <path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd" />
                    </svg>
                  </span>
                </li>
              </ComboboxOption>
            </ComboboxOptions>
          </TransitionRoot>
        </div>
      </Teleport>
    </div>
  </Combobox>
  <button
    v-if="allowCreate"
    type="button"
    class="h-11 w-11 shrink-0 flex items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:border-brand-500 hover:text-brand-600 dark:border-gray-600 dark:text-gray-400 dark:hover:text-brand-400"
    title="Nova tag"
    aria-label="Nova tag"
    @click="openCreate"
  >
    <VIcon name="fa-plus" class="w-3.5 h-3.5" />
  </button>
  <QuickTagModal
    v-if="allowCreate"
    :show="showCreate"
    :initial-name="createInitialName"
    @close="showCreate = false"
    @created="onCreated"
  />
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  Combobox,
  ComboboxInput,
  ComboboxButton,
  ComboboxOptions,
  ComboboxOption,
  TransitionRoot,
} from '@headlessui/vue';
import QuickTagModal, { type CreatedTag } from '@/components/common/QuickTagModal.vue';

// Types
interface Tag {
    id: string;
    name: string;
    color: string;
}

const props = defineProps<{
    modelValue: string[]; // List of IDs
    options: Tag[];
    // Mostra o "+" ao lado do campo (e "Criar tag …" na busca): abre
    // QuickTagModal, grava e já seleciona. A tela dona da lista precisa
    // ouvir @created e incluir a tag em `options`.
    allowCreate?: boolean;
}>();

const emit = defineEmits<{ 'update:modelValue': [value: string[]]; created: [tag: CreatedTag] }>();

// Local state for the Combobox v-model
// Since Combobox with multiple=true works with the array of values (IDs based on our :value binding),
// we can sync it with modelValue.
const selectedTags = computed({
    get: () => props.modelValue,
    set: (val) => emit('update:modelValue', val)
});

const comboButton = ref<any>(null);
const query = ref('');

// Painel de opções teleportado pro <body> (mesma razão de
// CategoryPicker/AccountPicker: `absolute` preso ao card ficava cortado
// dentro do corpo com scroll de TransactionModal/CardTransactionModal).
// O Combobox do headlessui já cuida de abrir/fechar/selecionar mesmo
// teleportado — só falta calcular a posição `fixed` a partir do gatilho.
const triggerRef = ref<HTMLElement | null>(null);
const panelWrapperRef = ref<HTMLElement | null>(null);
const panelStyle = ref<Record<string, string>>({});
const reposition = () => {
  const trigger = triggerRef.value;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  const panelHeight = panelWrapperRef.value?.offsetHeight ?? 240;
  const gap = 4;
  const openUp = rect.bottom + gap + panelHeight > window.innerHeight && rect.top - gap - panelHeight > 0;
  panelStyle.value = {
    position: 'fixed',
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    ...(openUp ? { bottom: `${window.innerHeight - rect.top + gap}px` } : { top: `${rect.bottom + gap}px` }),
  };
};

// Computed to get the full Tag objects for the selected IDs (for display in the input area)
const currentSelectedTags = computed(() => {
    return props.options.filter(tag => props.modelValue.includes(tag.id));
});

const filteredTags = computed(() =>
  query.value === ''
    ? props.options
    : props.options.filter((tag) =>
        tag.name
          .toLowerCase()
          .replace(/\s+/g, '')
          .includes(query.value.toLowerCase().replace(/\s+/g, ''))
      )
);

const removeTag = (tagToRemove: Tag) => {
    const newValue = props.modelValue.filter(id => id !== tagToRemove.id);
    emit('update:modelValue', newValue);
};

const showCreate = ref(false);
const createInitialName = ref('');

const openCreate = () => {
    createInitialName.value = query.value.trim();
    showCreate.value = true;
};

const onCreated = (tag: CreatedTag) => {
    emit('created', tag);
    emit('update:modelValue', [...props.modelValue, tag.id]);
    query.value = '';
};
</script>
