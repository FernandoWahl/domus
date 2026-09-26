<template>
  <div class="flex flex-col gap-0.5">
    <button
      type="button"
      class="flex items-center gap-2.5 rounded-lg px-2 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-white/[0.04]"
      @click="select({ scope: 'all', id: null })"
    >
      <span class="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border" :class="modelValue.scope === 'all' ? 'border-brand-500' : 'border-gray-300 dark:border-gray-600'">
        <span v-if="modelValue.scope === 'all'" class="h-2.5 w-2.5 rounded-full bg-brand-500"></span>
      </span>
      <span class="text-sm text-gray-700 dark:text-gray-200">Todos</span>
    </button>

    <p class="mt-2 px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Contas</p>
    <button
      v-for="account in accounts"
      :key="account.id"
      type="button"
      class="flex items-center gap-2.5 rounded-lg px-2 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-white/[0.04]"
      @click="select({ scope: 'account', id: account.id })"
    >
      <span
        class="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border"
        :class="modelValue.scope === 'account' && modelValue.id === account.id ? 'border-brand-500' : 'border-gray-300 dark:border-gray-600'"
      >
        <span v-if="modelValue.scope === 'account' && modelValue.id === account.id" class="h-2.5 w-2.5 rounded-full bg-brand-500"></span>
      </span>
      <span class="text-sm text-gray-700 dark:text-gray-200">{{ account.name }}</span>
    </button>
    <p v-if="accounts.length === 0" class="py-4 text-center text-xs text-gray-400">Nenhuma conta encontrada</p>
  </div>
</template>

<script setup lang="ts">
// Conteúdo do filtro de conta, usado dentro do FiltersModal (uma tela por
// filtro). Seleção única (Todos ou uma conta) — diferente de Categoria/Tag,
// que são multi-seleção. `accounts` vem da tela dona (mesmo padrão de
// CategoryFilterList/TagFilterList) — ela também precisa do nome pra montar
// o resumo da linha "Conta ou cartão" na raiz do modal, antes de entrar aqui.
export type AccountCardFilterValue = {
  scope: 'all' | 'account';
  id: string | null;
};

defineProps<{
  modelValue: AccountCardFilterValue;
  accounts: { id: string; name: string }[];
}>();
const emit = defineEmits<{ 'update:modelValue': [value: AccountCardFilterValue] }>();

const select = (value: AccountCardFilterValue) => emit('update:modelValue', value);
</script>
