<template>
  <div class="relative min-w-0 flex-1">
    <label class="block">
      <span class="sr-only">{{ label }}</span>
      <input
        ref="inputRef"
        :value="modelValue"
        type="text"
        autocomplete="off"
        :placeholder="placeholder"
        :aria-expanded="open"
        aria-autocomplete="list"
        class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-[15px] text-gray-900 focus:border-brand-400 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        @input="onInput(($event.target as HTMLInputElement).value)"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="enter"
        @keydown.esc="open = false"
        @blur="closeSoon"
        @focus="open = !!options.length"
      />
    </label>
    <ul
      v-if="open && (options.length || modelValue.trim())"
      class="absolute inset-x-0 top-12 z-30 max-h-72 overflow-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl dark:border-gray-700 dark:bg-gray-900"
      role="listbox"
    >
      <li v-for="(o, i) in options" :key="o.id" role="option" :aria-selected="i === active">
        <button
          type="button"
          class="flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm"
          :class="i === active ? 'bg-brand-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/5'"
          @mousedown.prevent="pick(o)"
        >
          <span class="rounded-full bg-blue-light-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-light-600 dark:text-blue-light-300">Estoque</span>
          <span class="min-w-0 flex-1 truncate text-gray-800 dark:text-white/90">{{ o.name }}<span v-if="o.brand" class="text-gray-500"> · {{ o.brand }}</span></span>
          <span class="shrink-0 text-xs text-gray-500 dark:text-gray-400">tem {{ fmt(o.stock) }}<template v-if="o.min_quantity"> · mín. {{ fmt(o.min_quantity) }}</template></span>
        </button>
      </li>
      <li v-if="modelValue.trim()" role="option" :aria-selected="active === options.length">
        <button
          type="button"
          class="flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm"
          :class="active === options.length ? 'bg-brand-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/5'"
          @mousedown.prevent="enterFree"
        >
          <span class="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">Texto</span>
          <span class="min-w-0 flex-1 truncate text-gray-800 dark:text-white/90">Adicionar “{{ modelValue.trim() }}” sem vínculo</span>
          <span class="shrink-0 text-xs text-gray-500">Enter</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
// Campo de item da lista de compras: texto livre, com sugestões de itens do
// estoque enquanto digita (↑/↓ + Enter escolhe; Enter sem escolher = livre).
import { ref, watch } from 'vue';
import { searchEstoque, type EstoqueOption } from '@/composables/useShopping';

const props = withDefaults(defineProps<{
  modelValue: string;
  workspaceId: string | null;
  placeholder?: string;
  label?: string;
}>(), { placeholder: 'Adicionar item… (ex.: 2 kg arroz)', label: 'Item' });

const emit = defineEmits<{
  'update:modelValue': [value: string];
  pick: [option: EstoqueOption];
  submit: [];
}>();

const inputRef = ref<HTMLInputElement | null>(null);
const options = ref<EstoqueOption[]>([]);
const open = ref(false);
const active = ref(-1);
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

const fmt = (n: number) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

const search = async (term: string) => {
  const mine = ++seq;
  if (!props.workspaceId || term.trim().length < 2) {
    options.value = [];
    return;
  }
  try {
    // Busca pelo nome sem a quantidade na frente ("2 kg arroz" → "arroz").
    const cleaned = term.replace(/^\s*\d+(?:[.,]\d+)?\s*[a-zçú]{0,7}\.?\s+(?:de\s+)?/i, '');
    const found = await searchEstoque(props.workspaceId, cleaned || term);
    if (mine === seq) options.value = found;
  } catch {
    if (mine === seq) options.value = [];
  }
};

const onInput = (value: string) => {
  emit('update:modelValue', value);
  open.value = true;
  active.value = -1;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void search(value), 180);
};

const move = (delta: number) => {
  const max = options.value.length + (props.modelValue.trim() ? 1 : 0);
  if (!max) return;
  open.value = true;
  active.value = (active.value + delta + max) % max;
};

const pick = (o: EstoqueOption) => {
  emit('pick', o);
  open.value = false;
  options.value = [];
  active.value = -1;
};

const enterFree = () => {
  open.value = false;
  options.value = [];
  active.value = -1;
  emit('submit');
};

const enter = () => {
  if (active.value >= 0 && active.value < options.value.length) pick(options.value[active.value]);
  else enterFree();
};

const closeSoon = () => setTimeout(() => (open.value = false), 120);

watch(() => props.modelValue, (v) => { if (!v) { options.value = []; open.value = false; } });

defineExpose({ focus: () => inputRef.value?.focus() });
</script>
