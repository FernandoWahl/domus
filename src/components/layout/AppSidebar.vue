<template>
  <aside
    :class="[
      'fixed flex flex-col top-[var(--app-header-offset)] h-[calc(100dvh-var(--app-header-offset))] lg:top-0 lg:h-dvh px-3 left-0 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-900 transition-all duration-300 ease-in-out z-99999 border-r border-gray-200',
      {
        'lg:w-[290px]': isExpanded || isMobileOpen || isHovered,
        'lg:w-[90px]': !isExpanded && !isHovered,
        'translate-x-0 w-[290px]': isMobileOpen,
        '-translate-x-full': !isMobileOpen,
        'lg:translate-x-0': true,
      },
    ]"
    @mouseenter="!isExpanded && (isHovered = true)"
    @mouseleave="isHovered = false"
  >
    <!-- Topo: espaço atual + recolher -->
    <div :class="['flex items-center gap-1.5 pt-4 pb-3.5', isFull ? '' : 'lg:justify-center']">
      <WorkspaceSwitcher :compact="!isFull" />
      <button
        v-if="isFull"
        type="button"
        class="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-gray-200 lg:flex"
        :aria-label="isExpanded ? 'Recolher menu' : 'Fixar menu aberto'"
        :title="isExpanded ? 'Recolher menu' : 'Fixar menu aberto'"
        @click="toggleSidebar"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16" />
          <path v-if="isExpanded" d="M16 10l-2 2 2 2" />
          <path v-else d="M14 10l2 2-2 2" />
        </svg>
      </button>
    </div>

    <!-- Busca rápida (⌘K): telas, ações e pergunta ao Cato -->
    <div v-if="currentWorkspace" :class="['pb-3.5', isFull ? '' : 'lg:flex lg:justify-center']">
      <button
        type="button"
        aria-haspopup="dialog"
        :class="[
          'relative flex h-10 items-center gap-2.5 rounded-[10px] border border-gray-200 bg-gray-50 text-[13px] text-gray-500 hover:bg-gray-100 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-400 dark:hover:bg-white/5',
          isFull ? 'w-full px-3 text-left' : 'w-11 justify-center',
        ]"
        :aria-label="isFull ? undefined : 'Buscar ou perguntar ao Cato'"
        :title="isFull ? undefined : 'Buscar ou perguntar ao Cato'"
        @click="openPalette"
      >
        <svg class="shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5" /></svg>
        <template v-if="isFull">
          <span class="flex-1 truncate">Buscar ou perguntar ao Cato…</span>
          <span class="rounded-md bg-gray-200 px-1.5 py-0.5 text-[11px] text-gray-600 dark:bg-gray-800 dark:text-gray-300">{{ isMac ? '⌘' : 'Ctrl' }}K</span>
        </template>
        <span
          v-if="catoUnread"
          class="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-white bg-brand-500 dark:border-gray-900"
          aria-hidden="true"
        ></span>
      </button>
    </div>

    <!-- Banner de Espaço Necessário -->
    <div
      v-if="!currentWorkspace && isFull"
      class="mx-1 mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg dark:bg-yellow-900/20 dark:border-yellow-800"
    >
      <span class="mb-2 block text-xs font-medium text-yellow-800 dark:text-yellow-200">Espaço Necessário</span>
      <p class="text-xs text-yellow-700 dark:text-yellow-300 mb-2">Selecione um espaço para acessar as funcionalidades.</p>
      <router-link to="/settings/my-spaces" class="text-xs font-medium text-yellow-800 hover:text-yellow-900 dark:text-yellow-200 dark:hover:text-yellow-100">
        Gerenciar Espaços
      </router-link>
    </div>

    <!-- Grupos -->
    <div
      ref="navScrollRef"
      @scroll="saveNavScroll"
      :class="['flex flex-1 flex-col overflow-y-auto no-scrollbar', !currentWorkspace ? 'opacity-50 pointer-events-none' : '']"
    >
      <nav aria-label="Menu principal" class="flex flex-col gap-3.5 pb-4">
        <div v-for="group in MENU_GROUPS" :key="group.id" class="flex flex-col gap-px">
          <button
            v-if="isFull"
            type="button"
            class="flex h-[26px] items-center justify-between px-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
            :aria-expanded="!isCollapsed(group.id)"
            @click="toggleGroup(group.id)"
          >
            {{ group.title }}
            <svg :class="['transition-transform', isCollapsed(group.id) ? '-rotate-90' : '']" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
          <div v-else class="mx-auto my-1 h-px w-8 bg-gray-200 dark:bg-gray-800"></div>

          <template v-if="!isFull || !isCollapsed(group.id)">
            <template v-for="item in group.items" :key="item.path">
              <!-- Menu aberto: nome, informação e "+" -->
              <div
                v-if="isFull"
                :class="[
                  'group flex items-center gap-1.5 rounded-[9px] pl-3 pr-1.5 text-sm',
                  isItemActive(item)
                    ? 'bg-gray-100 font-semibold text-gray-900 shadow-[inset_2px_0_0_var(--color-brand-500)] dark:bg-gray-800 dark:text-gray-50'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/5 dark:hover:text-gray-50',
                ]"
              >
                <router-link
                  :to="item.path"
                  :aria-current="isItemActive(item) ? 'page' : undefined"
                  class="flex h-[34px] min-w-0 flex-1 items-center gap-2.5"
                  @click="closeMobileMenu"
                >
                  <MenuIcon :name="item.icon" class="shrink-0" />
                  <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
                  <span v-if="shownInfo(item)" class="whitespace-nowrap text-xs font-normal tabular-nums text-gray-500 dark:text-gray-400">{{ shownInfo(item) }}</span>
                </router-link>
                <router-link
                  v-if="item.quick"
                  :to="quickActionRoute(item) || item.path"
                  :aria-label="item.quick.label"
                  :title="item.quick.label"
                  class="flex size-7 shrink-0 items-center justify-center rounded-lg text-gray-400 group-hover:bg-gray-200 group-hover:text-gray-900 dark:text-gray-500 dark:group-hover:bg-gray-700 dark:group-hover:text-white"
                  @click="closeMobileMenu"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                </router-link>
              </div>
              <!-- Menu recolhido: só o ícone -->
              <router-link
                v-else
                :to="item.path"
                :title="item.label"
                :aria-label="item.label"
                :aria-current="isItemActive(item) ? 'page' : undefined"
                :class="[
                  'mx-auto flex size-10 items-center justify-center rounded-[9px]',
                  isItemActive(item)
                    ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-50'
                    : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5',
                ]"
              >
                <MenuIcon :name="item.icon" :size="19" />
              </router-link>
            </template>
          </template>
        </div>
      </nav>
    </div>

    <!-- Rodapé: conta e notificações. "relative" ancora os dropdowns, que abrem para cima. -->
    <div
      :class="[
        'relative mt-auto flex items-center gap-1 border-t border-gray-200 pt-3 dark:border-gray-800',
        isFull ? 'flex-row' : 'flex-col',
      ]"
      style="padding-bottom: max(0.75rem, env(safe-area-inset-bottom, 0px))"
    >
      <UserMenu :compact="!isFull" />
      <NotificationMenu />
    </div>
  </aside>
</template>

<script setup lang="ts">
// Menu lateral (opção G do redesenho): todas as telas em 5 grupos
// recolhíveis (src/navigation/menu.ts), informação curta ao lado de algumas
// (useMenuSummary) e "+" para criar sem abrir a tela antes. No topo, o espaço
// atual, o recolher e a busca rápida (⌘K), que também pergunta ao Cato.
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { storeToRefs } from 'pinia';
import { useWorkspaceStore } from '@/stores/workspace';
import { useSidebar } from '@/composables/useSidebar';
import { useCommandPalette } from '@/composables/useCommandPalette';
import { useCatoConversation } from '@/composables/useCatoConversation';
import { useMenuSummary } from '@/composables/useMenuSummary';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import { MENU_GROUPS, findActiveMenuPath, maskMoney, quickActionRoute, type MenuItem } from '@/navigation/menu';
import MenuIcon from './menu/MenuIcon.vue';
import WorkspaceSwitcher from './header/WorkspaceSelector.vue';
import UserMenu from './header/UserMenu.vue';
import NotificationMenu from './header/NotificationMenu.vue';

const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);

const { isExpanded, isMobileOpen, isHovered, navScrollTop, toggleSidebar } = useSidebar();
const { open: openPalette } = useCommandPalette();
const { hasUnread: catoUnread } = useCatoConversation();
const { info } = useMenuSummary(computed(() => currentWorkspace.value?.id));
const { showBalances } = useBalanceVisibility();
// Respeita o botão de ocultar valores: os R$ do menu viram "R$ ••••".
const shownInfo = (item: MenuItem) => {
  const text = info(item.info);
  return showBalances.value ? text : maskMoney(text);
};

const isMac = typeof navigator !== 'undefined' && navigator.platform.toUpperCase().includes('MAC');

// Menu mostrando rótulos: fixo aberto, aberto pelo mouse ou gaveta no celular.
const isFull = computed(() => isExpanded.value || isHovered.value || isMobileOpen.value);

const activePath = computed(() => findActiveMenuPath(route.path));
const isItemActive = (item: MenuItem) => activePath.value === item.path;

// Grupos recolhidos: guardados no navegador.
const COLLAPSED_KEY = 'domus.menu.collapsedGroups';
const readCollapsed = (): string[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
};
const collapsed = ref<string[]>(readCollapsed());
const isCollapsed = (id: string) => collapsed.value.includes(id);
const toggleGroup = (id: string) => {
  collapsed.value = isCollapsed(id) ? collapsed.value.filter((g) => g !== id) : [...collapsed.value, id];
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(collapsed.value));
  } catch (err) {
    console.warn('Não foi possível salvar os grupos recolhidos do menu:', err);
  }
};

// Cada rota tem seu próprio AdminLayout, então o menu desmonta e remonta a
// cada navegação: guarda a rolagem para não voltar ao topo.
const navScrollRef = ref<HTMLElement | null>(null);
onMounted(() => {
  if (navScrollRef.value) navScrollRef.value.scrollTop = navScrollTop.value;
});
const saveNavScroll = () => {
  if (navScrollRef.value) navScrollTop.value = navScrollRef.value.scrollTop;
};

// No celular o menu é uma gaveta: ao navegar, fecha.
const closeMobileMenu = () => {
  isMobileOpen.value = false;
};
</script>
