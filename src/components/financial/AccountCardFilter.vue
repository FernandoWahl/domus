<template>
  <div class="relative flex-shrink-0">
    <button
      @click="isOpen = !isOpen"
      title="Filtrar por conta ou cartão"
      class="h-11 w-full flex items-center justify-center gap-2 px-3 whitespace-nowrap bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
      :class="{ 'border-brand-500 ring-1 ring-brand-500': isOpen || modelValue.scope !== 'all' }"
    >
      <svg class="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm0 3h18" /></svg>
      <span>{{ currentLabel }}</span>
      <svg class="w-3 h-3 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
    </button>

    <!-- Dropdown -->
    <div
      v-if="isOpen"
      data-testid="account-card-filter-panel"
      class="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 p-2 max-h-96 overflow-y-auto custom-scrollbar"
    >
      <div
        class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
        :class="{ 'bg-brand-50 dark:bg-brand-900/20': modelValue.scope === 'all' }"
        @click="select({ scope: 'all', id: null })"
      >
        <span class="text-sm text-gray-700 dark:text-gray-200">Todos</span>
      </div>

      <div class="mt-2 pt-2 border-t border-gray-100 dark:border-gray-700">
        <p class="px-2 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wide">Contas</p>
        <div
          v-for="account in accounts"
          :key="account.id"
          class="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700 rounded cursor-pointer"
          :class="{ 'bg-brand-50 dark:bg-brand-900/20': modelValue.scope === 'account' && modelValue.id === account.id }"
          @click="select({ scope: 'account', id: account.id })"
        >
          <span class="text-sm text-gray-700 dark:text-gray-200">{{ account.name }}</span>
        </div>
      </div>
    </div>

    <!-- Overlay to close -->
    <div v-if="isOpen" class="fixed inset-0 z-40" @click="isOpen = false"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';

export type AccountCardFilterValue = {
  scope: 'all' | 'account';
  id: string | null;
};

const props = defineProps<{ modelValue: AccountCardFilterValue }>();
const emit = defineEmits<{ 'update:modelValue': [value: AccountCardFilterValue] }>();

const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const isOpen = ref(false);
const accounts = ref<{ id: string; name: string }[]>([]);

const currentLabel = computed(() => {
  const value = props.modelValue;
  if (value.scope === 'account') return accounts.value.find(a => a.id === value.id)?.name || 'Conta';
  return 'Todos';
});

const select = (value: AccountCardFilterValue) => {
  emit('update:modelValue', value);
  isOpen.value = false;
};

const fetchOptions = async () => {
  if (!currentWorkspace.value) return;
  const { data: accs } = await supabase
    .from('accounts')
    .select('id, name, is_default')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('archived', false)
    .order('is_default', { ascending: false })
    .order('name');
  accounts.value = accs || [];
};

onMounted(fetchOptions);
</script>
