<template>
  <aside
    :class="[
      'fixed flex flex-col top-[var(--app-header-offset)] h-[calc(100dvh-var(--app-header-offset))] lg:top-0 lg:h-dvh px-5 left-0 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-900 transition-all duration-300 ease-in-out z-99999 border-r border-gray-200',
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
    <!-- Topo: espaço atual + recolher (desktop) e o atalho do Cato. Substitui
         o antigo AppHeader no desktop; no mobile aparece dentro da gaveta. -->
    <div
      :class="[
        'flex items-center gap-2 pt-5 pb-3 lg:pt-6',
        isFull ? 'justify-between' : 'lg:justify-center',
      ]"
    >
      <WorkspaceSwitcher :compact="!isFull" />
      <button
        v-if="isFull"
        class="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-200 lg:flex"
        :aria-label="isExpanded ? 'Recolher menu' : 'Fixar menu aberto'"
        :title="isExpanded ? 'Recolher menu' : 'Fixar menu aberto'"
        @click="toggleSidebar"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16" />
          <path v-if="isExpanded" d="M16 10l-2 2 2 2" />
          <path v-else d="M14 10l2 2-2 2" />
        </svg>
      </button>
    </div>
    <div v-if="currentWorkspace" :class="['pb-5', isFull ? '' : 'lg:flex lg:justify-center']">
      <SearchBar :compact="!isFull" />
    </div>

    <!-- Banner de Espaço Necessário -->
    <div 
      v-if="!currentWorkspace && (isExpanded || isHovered || isMobileOpen)"
      class="mx-3 mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg dark:bg-yellow-900/20 dark:border-yellow-800"
    >
      <div class="flex items-center gap-2 mb-2">
        <svg class="w-4 h-4 text-yellow-600 dark:text-yellow-400" fill="currentColor" viewBox="0 0 20 20">
          <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
        </svg>
        <span class="text-xs font-medium text-yellow-800 dark:text-yellow-200">Espaço Necessário</span>
      </div>
      <p class="text-xs text-yellow-700 dark:text-yellow-300 mb-2">
        Selecione um espaço para acessar as funcionalidades.
      </p>
      <router-link 
        to="/settings/my-spaces"
        class="inline-flex items-center gap-1 text-xs font-medium text-yellow-800 hover:text-yellow-900 dark:text-yellow-200 dark:hover:text-yellow-100"
      >
        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        Gerenciar Espaços
      </router-link>
    </div>

    <div
      ref="navScrollRef"
      @scroll="saveNavScroll"
      :class="[
        'flex flex-col overflow-y-auto duration-300 ease-linear no-scrollbar',
        !currentWorkspace ? 'opacity-50 pointer-events-none' : ''
      ]"
    >
      <nav class="mb-6 pt-[5px] lg:pt-0">
        <div class="flex flex-col gap-4">
          <div v-for="(menuGroup, groupIndex) in menuGroups" :key="groupIndex">
            <h2
              :class="[
                'mb-4 text-xs uppercase flex leading-[20px] text-gray-400',
                !isExpanded && !isHovered
                  ? 'lg:justify-center'
                  : 'justify-start',
              ]"
            >
              <template v-if="isExpanded || isHovered || isMobileOpen">
                {{ menuGroup.title }}
              </template>
              <HorizontalDots v-else />
            </h2>
            <ul class="flex flex-col gap-4">
              <li v-for="(item, index) in menuGroup.items" :key="item.name">
                <button
                  v-if="item.subItems"
                  @click="toggleSubmenu(groupIndex, index)"
                  :class="[
                    'menu-item group w-full',
                    {
                      'menu-item-active': isSubmenuOpen(groupIndex, index),
                      'menu-item-inactive': !isSubmenuOpen(groupIndex, index),
                    },
                    !isExpanded && !isHovered
                      ? 'lg:justify-center'
                      : 'lg:justify-start',
                  ]"
                >
                  <span
                    :class="[
                      isSubmenuOpen(groupIndex, index)
                        ? 'menu-item-icon-active'
                        : 'menu-item-icon-inactive',
                    ]"
                  >
                    <VIcon v-if="typeof item.icon === 'string'" :name="item.icon" />
                    <component v-else :is="item.icon" />
                  </span>
                  <span
                    v-if="isExpanded || isHovered || isMobileOpen"
                    class="menu-item-text"
                    >{{ item.name }}</span
                  >
                  <ChevronDownIcon
                    v-if="isExpanded || isHovered || isMobileOpen"
                    :class="[
                      'ml-auto w-5 h-5 transition-transform duration-200',
                      {
                        'rotate-180 text-brand-500': isSubmenuOpen(
                          groupIndex,
                          index
                        ),
                      },
                    ]"
                  />
                </button>
                <router-link
                  v-else-if="item.path"
                  :to="item.path"
                  @click="closeMobileMenu"
                  :class="[
                    'menu-item group',
                    {
                      'menu-item-active': isActive(item.path),
                      'menu-item-inactive': !isActive(item.path),
                    },
                  ]"
                >
                  <span
                    :class="[
                      isActive(item.path)
                        ? 'menu-item-icon-active'
                        : 'menu-item-icon-inactive',
                    ]"
                  >
                    <VIcon v-if="typeof item.icon === 'string'" :name="item.icon" />
                    <component v-else :is="item.icon" />
                  </span>
                  <span
                    v-if="isExpanded || isHovered || isMobileOpen"
                    class="menu-item-text"
                    >{{ item.name }}</span
                  >
                </router-link>
                <transition
                  @enter="startTransition"
                  @after-enter="endTransition"
                  @before-leave="startTransition"
                  @after-leave="endTransition"
                >
                  <div
                    v-show="
                      isSubmenuOpen(groupIndex, index) &&
                      (isExpanded || isHovered || isMobileOpen)
                    "
                  >
                    <ul class="mt-2 space-y-1 ml-9">
                      <template v-for="subItem in item.subItems" :key="subItem.name">
                        <li
                          v-if="subItem.group"
                          class="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 first:pt-0"
                        >
                          {{ subItem.group }}
                        </li>
                        <li>
                        <router-link
                          :to="subItem.path"
                          @click="closeMobileMenu"
                          :class="[
                            'menu-dropdown-item',
                            {
                              'menu-dropdown-item-active': isActive(
                                subItem.path
                              ),
                              'menu-dropdown-item-inactive': !isActive(
                                subItem.path
                              ),
                            },
                          ]"
                        >
                          <span v-if="subItem.icon" class="w-4 h-4 mr-2">
                            <VIcon v-if="typeof subItem.icon === 'string'" :name="subItem.icon" class="w-4 h-4" />
                            <component v-else :is="subItem.icon" />
                          </span>
                          {{ subItem.name }}
                          <span class="flex items-center gap-1 ml-auto">
                            <span
                              v-if="subItem.new"
                              :class="[
                                'menu-dropdown-badge',
                                {
                                  'menu-dropdown-badge-active': isActive(
                                    subItem.path
                                  ),
                                  'menu-dropdown-badge-inactive': !isActive(
                                    subItem.path
                                  ),
                                },
                              ]"
                            >
                              new
                            </span>
                            <span
                              v-if="subItem.pro"
                              :class="[
                                'menu-dropdown-badge',
                                {
                                  'menu-dropdown-badge-active': isActive(
                                    subItem.path
                                  ),
                                  'menu-dropdown-badge-inactive': !isActive(
                                    subItem.path
                                  ),
                                },
                              ]"
                            >
                              pro
                            </span>
                          </span>
                        </router-link>
                        </li>
                      </template>
                    </ul>
                  </div>
                </transition>
              </li>
            </ul>
          </div>
        </div>
      </nav>
    </div>

    <!-- Rodapé: conta e notificações (antes no header). O "ocultar saldos"
         fica no título das telas com valores (Resumo, Contas, Cartões...). "relative"
         ancora os dropdowns, que abrem para cima. -->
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

<script setup>
import { ref, computed, onMounted } from "vue";
import { useRoute } from "vue-router";
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from 'pinia';

import {
  GridIcon,
  CalenderIcon,
  UserCircleIcon,
  ChatIcon,
  MailIcon,
  DocsIcon,
  PieChartIcon,
  ChevronDownIcon,
  HorizontalDots,
  PageIcon,
  FolderIcon,
  FlagIcon,
  PlugInIcon,
  HomeIcon,
  UserGroupIcon,
  SettingsIcon,
  RefreshIcon,
  PlusIcon,
  TrashIcon,
  SendIcon,
  BellIcon,
  ListIcon,
} from "../../icons";
import BoxCubeIcon from "@/icons/BoxCubeIcon.vue";
import { useSidebar } from "@/composables/useSidebar";
import WorkspaceSwitcher from "./header/WorkspaceSelector.vue";
import SearchBar from "./header/SearchBar.vue";
import UserMenu from "./header/UserMenu.vue";
import NotificationMenu from "./header/NotificationMenu.vue";

const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);

const { isExpanded, isMobileOpen, isHovered, openSubmenu, navScrollTop, toggleSidebar } = useSidebar();

// Sidebar mostrando rótulos: fixa aberta, expandida por hover ou gaveta mobile.
const isFull = computed(() => isExpanded.value || isHovered.value || isMobileOpen.value);

// Cada rota tem seu próprio <AdminLayout>/<AppSidebar>, então a sidebar
// desmonta e remonta a cada navegação — sem isso, clicar num item mais
// embaixo do menu sempre resetava o scroll da sidebar pro topo.
const navScrollRef = ref<HTMLElement | null>(null);

onMounted(() => {
  if (navScrollRef.value) navScrollRef.value.scrollTop = navScrollTop.value;
});

const saveNavScroll = () => {
  if (navScrollRef.value) navScrollTop.value = navScrollRef.value.scrollTop;
};


// No mobile o menu é um drawer sobreposto — clicar num item navega mas
// ficava aberto por cima da tela nova até o usuário fechar na mão.
const closeMobileMenu = () => {
  isMobileOpen.value = false;
};

const menuGroups = [
  {
    title: "VISÃO GERAL",
    items: [
      {
        icon: GridIcon,
        name: "Resumo",
        path: "/dashboard",
      },
      {
        icon: ChatIcon,
        name: "Falar com Cato",
        path: "/chat",
      },
      {
        icon: CalenderIcon,
        name: "Calendário",
        path: "/calendar",
      },
      {
        icon: "fa-chart-line",
        name: "Gráficos",
        path: "/graphs",
      },
    ],
  },
  {
    title: "FINANCEIRO",
    items: [
      {
        icon: "fa-plus-circle",
        name: "Receitas",
        path: "/transactions/income",
      },
      {
        icon: "fa-minus-circle",
        name: "Despesas",
        path: "/transactions/expense",
      },
      {
        icon: "fa-exchange-alt",
        name: "Transferências",
        path: "/transactions/transfer",
      },
      {
        icon: "fa-file-alt",
        name: "Extrato",
        path: "/transactions/statement",
      },
      {
        icon: UserCircleIcon,
        name: "Contas",
        path: "/accounts",
      },
      {
        icon: DocsIcon,
        name: "Cartões",
        path: "/credit-cards",
      },
      // {
      //   icon: PieChartIcon,
      //   name: "Planejamento",
      //   path: "/planning",
      // },
    ],
  },
  {
    title: "PLANEJAMENTO",
    items: [
      {
        icon: RefreshIcon,
        name: "Assinaturas",
        path: "/subscriptions",
      },
      {
        icon: PieChartIcon,
        name: "Orçamentos",
        path: "/budgets",
      },
      {
        icon: FlagIcon,
        name: "Objetivos",
        path: "/goals",
      },
    ],
  },
  {
    title: "ESTOQUE",
    items: [
      {
        icon: "fa-box",
        name: "Itens",
        path: "/inventory/items",
      },
      {
        icon: "fa-clipboard-list",
        name: "Cadastros",
        path: "/inventory/catalogs",
      },
    ],
  },
  {
    title: "GESTÃO",
    items: [
      {
        icon: FolderIcon,
        name: "Categorias",
        path: "/categories",
      },
      {
        icon: PageIcon,
        name: "Tags",
        path: "/tags",
      },
      {
        icon: ListIcon,
        name: "Regras",
        path: "/rules",
      },
      {
        icon: BoxCubeIcon,
        name: "Instituições",
        path: "/settings/institutions",
      },
      // Importação escondida do menu enquanto a tela está sem manutenção — a
      // rota /transactions/import continua existindo (acesso direto pela URL).
      // Pra voltar, é só descomentar.
      // {
      //   icon: "fa-file-upload",
      //   name: "Importar Transações",
      //   path: "/transactions/import",
      // },
      {
        icon: PlugInIcon,
        name: "Configurações",
        path: "/settings",
        subItems: [
          { name: "Perfil do Usuário", path: "/settings/user-profile", icon: UserCircleIcon, group: "Conta" },
          { name: "Notificações", path: "/settings/notifications", icon: BellIcon },
          { name: "Membros", path: "/settings/members", icon: UserGroupIcon, group: "Workspace" },
          { name: "Meus Espaços", path: "/settings/my-spaces", icon: HomeIcon },
          { name: "Inteligência Artificial", path: "/settings/openrouter", icon: PlugInIcon, group: "Integrações" },
          { name: "Telegram", path: "/settings/telegram", icon: PlugInIcon },
          { name: "Integrações (MCP)", path: "/settings/mcp", icon: PlugInIcon },
          // { name: "Open Finance", path: "/settings/pluggy", icon: PlugInIcon },
          // { name: "Preferências", path: "/settings/preferences", icon: SettingsIcon },
        ],
      },
    ],
  },
];

// Rotas aninhadas (ex: /credit-cards/:id/statement) marcam o item pai do
// menu como ativo também, não só o match exato do path.
const isActive = (path) => route.path === path || (path !== '/' && route.path.startsWith(`${path}/`));

const toggleSubmenu = (groupIndex, itemIndex) => {
  const key = `${groupIndex}-${itemIndex}`;
  openSubmenu.value = openSubmenu.value === key ? null : key;
};

const isAnySubmenuRouteActive = computed(() => {
  return menuGroups.some((group) =>
    group.items.some(
      (item) =>
        item.subItems && item.subItems.some((subItem) => isActive(subItem.path))
    )
  );
});

const isSubmenuOpen = (groupIndex, itemIndex) => {
  const key = `${groupIndex}-${itemIndex}`;
  return (
    openSubmenu.value === key ||
    (isAnySubmenuRouteActive.value &&
      menuGroups[groupIndex].items[itemIndex].subItems?.some((subItem) =>
        isActive(subItem.path)
      ))
  );
};

const startTransition = (el) => {
  el.style.height = "auto";
  const height = el.scrollHeight;
  el.style.height = "0px";
  el.offsetHeight; // force reflow
  el.style.height = height + "px";
};

const endTransition = (el) => {
  el.style.height = "";
};
</script>
