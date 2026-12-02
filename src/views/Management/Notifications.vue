<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Notificações" />
    <PageCard bare>
      <div class="mb-6 flex items-center justify-between gap-3">
        <FilterPillSelector
          v-model="activeFilter"
          sheet-title="Filtro"
          :options="[
            { value: 'all', label: 'Todas', count: notifications.length },
            { value: 'unread', label: 'Não lidas', count: unreadCount },
          ]"
        />
        <button
          v-if="notifications.length > 0"
          class="inline-flex items-center gap-1.5 text-theme-sm font-medium text-gray-500 hover:text-red-500 dark:text-gray-400 dark:hover:text-red-400 whitespace-nowrap"
          @click="dismissAll"
        ><ActionIcon name="delete" size="sm" />
          Apagar todas
        </button>
      </div>

      <LoadingSpinner v-if="loading && notifications.length === 0" />

      <EmptyState
        v-else-if="filteredGroups.length === 0"
        icon="fa-bell"
        title="Nenhuma notificação por aqui"
        :description="activeFilter === 'unread' ? 'Tudo lido por enquanto.' : 'Assim que algo importante acontecer, aparece aqui.'"
      />

      <div v-else class="space-y-6">
        <div v-for="group in filteredGroups" :key="group.dayKey">
          <h3 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">
            {{ formatDateHeader(group.date) }}
          </h3>
          <div class="rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden">
            <div
              v-for="n in group.items"
              :key="n.id"
              class="flex items-start gap-3 p-4 border-b last:border-0 border-gray-100 dark:border-gray-800 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
              :class="{ 'bg-brand-50/40 dark:bg-brand-500/5': !n.read_at }"
              @click="handleItemClick(n)"
            >
              <VIcon :name="notificationIcon(n.type)" :class="['w-4 h-4 mt-1 shrink-0', severityColor(n.severity)]" />
              <div class="flex-1 min-w-0">
                <p class="text-sm font-medium text-gray-800 dark:text-white/90">{{ n.title }}</p>
                <p v-if="n.body" class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{{ n.body }}</p>
                <p class="text-xs text-gray-400 mt-1">{{ formatRelativeTime(n.created_at) }}</p>
              </div>
              <IconButton icon="delete" variant="danger" title="Excluir" @click.stop="dismiss(n.id)" />
            </div>
          </div>
        </div>
      </div>
    </PageCard>
  </AdminLayout>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import FilterPillSelector from '@/components/ui/FilterPillSelector.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import IconButton from '@/components/ui/IconButton.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useUserNotifications } from '@/composables/useUserNotifications';
import type { AppNotification } from '@/composables/useUserNotifications';

const router = useRouter();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);

const { notifications, loading, unreadCount, fetchNotifications, markAsRead, dismiss, dismissAll, formatRelativeTime, notificationIcon, severityColor, notificationLink } = useUserNotifications();

const handleItemClick = (n: AppNotification) => {
  void markAsRead(n.id);
  const link = notificationLink(n);
  if (link) void router.push(link);
};

const activeFilter = ref<'all' | 'unread'>('all');

// Mesmo padrão de agrupamento por dia do Statement.vue — Hoje/Ontem
// especiais, resto por dia da semana + data.
const formatDateHeader = (date: Date) => {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
};

const filteredGroups = computed(() => {
  const list = activeFilter.value === 'unread' ? notifications.value.filter(n => !n.read_at) : notifications.value;
  const groups: Record<string, { dayKey: string; date: Date; items: typeof notifications.value }> = {};
  list.forEach((n) => {
    const date = new Date(n.created_at);
    const dayKey = date.toISOString().slice(0, 10);
    if (!groups[dayKey]) groups[dayKey] = { dayKey, date, items: [] };
    groups[dayKey].items.push(n);
  });
  return Object.values(groups).sort((a, b) => b.dayKey.localeCompare(a.dayKey));
});

watch(currentWorkspace, (ws) => {
  if (ws) void fetchNotifications(ws.id);
}, { immediate: true });
</script>
