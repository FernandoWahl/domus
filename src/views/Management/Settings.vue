<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />
    <div class="flex flex-col gap-6">
      <section v-for="group in visibleGroups" :key="group.title" class="flex flex-col gap-3">
        <h2 class="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
          {{ group.title }}
        </h2>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <router-link
            v-for="item in group.items"
            v-role="item.requires ?? null"
            :key="item.path"
            :to="item.path"
            class="flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 transition-colors hover:border-brand-500/60 dark:border-gray-800 dark:bg-white/[0.03] dark:hover:border-brand-500/60"
          >
            <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-500">
              <VIcon :name="item.icon" class="size-5" />
            </span>
            <span class="flex min-w-0 flex-col gap-0.5">
              <span class="text-sm font-semibold text-gray-800 dark:text-white/90">{{ item.name }}</span>
              <span class="text-xs text-gray-500 dark:text-gray-400">{{ item.description }}</span>
            </span>
          </router-link>
        </div>
      </section>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import { computed } from "vue";
import type { RoleRequirement } from "@/composables/useWorkspaceRole";
import { usePluggyEnabled } from "@/composables/usePluggyEnabled";

const currentPageTitle = "Configurações";

// Hub das configurações (antes era um submenu da sidebar). Instituições
// saiu do menu principal e mora aqui, em "Espaço".
const groups: { title: string; items: { name: string; description: string; path: string; icon: string; requires?: RoleRequirement; flag?: "pluggy" }[] }[] = [
  {
    title: "Conta",
    items: [
      { name: "Perfil do usuário", description: "Nome, foto e senha", path: "/settings/user-profile", icon: "md-face" },
      { name: "Notificações", description: "O que avisar e por onde", path: "/settings/notifications", icon: "fa-bell" },
    ],
  },
  {
    title: "Espaço",
    items: [
      { name: "Membros", description: "Quem participa e o papel de cada um", path: "/settings/members", icon: "md-group" },
      { name: "Meus espaços", description: "Criar, editar e trocar de espaço", path: "/settings/my-spaces", icon: "md-apartment" },
      { name: "Instituições", description: "Bancos e emissores de contas e cartões", path: "/settings/institutions", icon: "fa-university" },
    ],
  },
  {
    title: "Integrações",
    items: [
      { name: "Inteligência artificial", description: "Chave e modelos usados pelo Cato", path: "/settings/openrouter", icon: "md-psychology" },
      { name: "Memória do Cato", description: "O que o Cato lembra sobre a família", path: "/settings/memory", icon: "md-book" },
      { name: "Telegram", description: "Falar com o Cato pelo Telegram", path: "/settings/telegram", icon: "md-send" },
      { name: "Integrações (MCP)", description: "Tokens pra Claude e outros clientes", path: "/settings/mcp", icon: "md-router" },
      { name: "Open Finance", description: "Conexão com bancos pelo Pluggy", path: "/settings/pluggy", icon: "md-accountbalance", requires: "owner", flag: "pluggy" },
      { name: "Compartilhar streaming", description: "Código de login do Netflix/Disney+/Prime/HBO Max pra quem usa a conta", path: "/settings/streaming-share", icon: "md-movie" },
    ],
  },
];

// Itens de funcionalidade desligada para o espaço (app_feature_flags) saem do menu.
const { pluggyEnabled } = usePluggyEnabled();
const visibleGroups = computed(() =>
  groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.flag !== "pluggy" || pluggyEnabled.value) }))
    .filter((group) => group.items.length > 0),
);
</script>
