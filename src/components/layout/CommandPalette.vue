<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-[100000] flex items-start justify-center px-4 pt-[12vh]">
      <button type="button" aria-label="Fechar busca" class="absolute inset-0 cursor-default bg-gray-950/65" @click="close"></button>
      <div
        role="dialog"
        aria-label="Buscar ou perguntar ao Cato"
        class="relative w-full max-w-[600px] overflow-hidden rounded-[18px] border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-[#1f1f23]"
      >
        <div class="flex h-[58px] items-center gap-3 border-b border-gray-200 px-[18px] dark:border-gray-800">
          <svg class="shrink-0 text-gray-400" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5" /></svg>
          <label for="cmdk-input" class="sr-only">Buscar telas, ações ou perguntar ao Cato</label>
          <input
            id="cmdk-input"
            ref="inputRef"
            v-model="query"
            type="text"
            autocomplete="off"
            placeholder="Tela, ação ou pergunta para o Cato…"
            class="h-10 flex-1 border-0 bg-transparent text-base text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-50"
            @keydown="onKeydown"
          />
          <button type="button" class="h-[26px] rounded-md bg-gray-100 px-2 text-[11px] text-gray-500 dark:bg-gray-800 dark:text-gray-400" @click="close">esc</button>
        </div>

        <div class="flex max-h-[420px] flex-col gap-0.5 overflow-y-auto p-2">
          <template v-if="results.screens.length">
            <span class="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500">{{ query.trim() ? 'Telas' : 'Sugestões' }}</span>
            <button
              v-for="(s, i) in results.screens"
              :key="s.path"
              type="button"
              class="flex h-11 items-center gap-3 rounded-[10px] px-3 text-left text-sm"
              :class="selected === i ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-50' : 'text-gray-700 dark:text-gray-200'"
              @mouseenter="selected = i"
              @click="go(s.path)"
            >
              <MenuIcon :name="s.icon" :size="18" />
              <span class="flex-1">{{ s.label }}</span>
              <span class="text-xs text-gray-500">{{ s.group }}</span>
            </button>
          </template>

          <template v-if="results.actions.length">
            <span class="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500">Ações</span>
            <button
              v-for="(a, j) in results.actions"
              :key="a.to"
              type="button"
              class="flex h-11 items-center gap-3 rounded-[10px] px-3 text-left text-sm"
              :class="selected === results.screens.length + j ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-50' : 'text-gray-700 dark:text-gray-200'"
              @mouseenter="selected = results.screens.length + j"
              @click="go(a.to)"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              <span class="flex-1">{{ a.label }}</span>
              <span class="text-xs text-gray-500">{{ a.where }}</span>
            </button>
          </template>

          <span class="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500">Cato</span>
          <button
            type="button"
            class="flex min-h-[52px] items-center gap-3 rounded-[10px] px-3 py-1.5 text-left text-sm"
            :class="selected === catoIndex ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-50' : 'text-gray-700 dark:text-gray-200'"
            @mouseenter="selected = catoIndex"
            @click="askCato"
          >
            <span class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-gray-950">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H8l-4 4z" /></svg>
            </span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate">{{ query.trim() ? `Perguntar ao Cato: “${query.trim()}”` : 'Perguntar ao Cato' }}</span>
              <span class="text-xs text-gray-500 dark:text-gray-400">{{ query.trim() ? 'abre a conversa com a pergunta já enviada' : 'ex.: quanto gastei no mercado este mês?' }}</span>
            </span>
            <span v-if="selected === catoIndex" class="text-xs text-gray-500">↵</span>
          </button>
        </div>

        <div class="flex flex-wrap gap-4 border-t border-gray-200 px-[18px] py-2.5 text-xs text-gray-500 dark:border-gray-800">
          <span>↑↓ navegar</span><span>↵ abrir</span><span>{{ modKey }}↵ perguntar ao Cato</span><span>esc fechar</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// Busca rápida (opção G do menu): telas do menu, ações dos botões "+" e uma
// pergunta direta ao Cato, numa janela só. ⌘K / Ctrl+K abre e fecha (o
// CatoSpotlight não escuta mais o atalho); a pergunta abre o spotlight do Cato
// já com a mensagem enviada.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import MenuIcon from '@/components/layout/menu/MenuIcon.vue';
import { searchMenu } from '@/navigation/menu';
import { useCommandPalette } from '@/composables/useCommandPalette';
import { useCatoConversation } from '@/composables/useCatoConversation';
import { useSidebar } from '@/composables/useSidebar';

const route = useRoute();
const router = useRouter();
const { isOpen, close, toggle } = useCommandPalette();
const { open: openCato, send: sendToCato } = useCatoConversation();
const { isMobileOpen } = useSidebar();

const query = ref('');
const selected = ref(0);
const inputRef = ref<HTMLInputElement | null>(null);

const isMac = typeof navigator !== 'undefined' && navigator.platform.toUpperCase().includes('MAC');
const modKey = isMac ? '⌘' : 'Ctrl+';

const results = computed(() => searchMenu(query.value));
const catoIndex = computed(() => results.value.screens.length + results.value.actions.length);

// O primeiro resultado fica selecionado; sem tela nem ação que combine, o
// primeiro (índice 0) é a pergunta ao Cato.
watch(query, () => { selected.value = 0; });

watch(isOpen, async (open) => {
  if (!open) return;
  query.value = '';
  selected.value = 0;
  isMobileOpen.value = false;
  await nextTick();
  inputRef.value?.focus();
});

const go = (to: string) => {
  close();
  void router.push(to);
};

const askCato = () => {
  const text = query.value.trim();
  close();
  if (route.path !== '/chat') openCato();
  if (text) void sendToCato(text);
};

const activate = (index: number) => {
  const { screens, actions } = results.value;
  if (index < screens.length) return go(screens[index].path);
  if (index < screens.length + actions.length) return go(actions[index - screens.length].to);
  return askCato();
};

const onKeydown = (event: KeyboardEvent) => {
  const last = catoIndex.value;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    selected.value = selected.value >= last ? 0 : selected.value + 1;
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    selected.value = selected.value <= 0 ? last : selected.value - 1;
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (event.metaKey || event.ctrlKey) askCato();
    else activate(selected.value);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    close();
  }
};

const onGlobalKeydown = (event: KeyboardEvent) => {
  const modifier = isMac ? event.metaKey : event.ctrlKey;
  if (modifier && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    toggle();
  }
};

onMounted(() => document.addEventListener('keydown', onGlobalKeydown));
onUnmounted(() => document.removeEventListener('keydown', onGlobalKeydown));
</script>
