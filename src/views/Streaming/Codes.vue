<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Streaming" />

    <PageCard title="Códigos de login">
      <LoadingSpinner v-if="loading" size="md" />

      <div v-else-if="!share" class="flex flex-col items-start gap-3">
        <p class="text-sm text-gray-500 dark:text-gray-400 max-w-md">
          Ainda não ativou o compartilhamento de código de streaming (Netflix, Disney+, Prime Video, HBO Max) pra
          essa casa.
        </p>
        <router-link to="/settings/streaming-share" class="text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400">
          Ativar em Configurações →
        </router-link>
      </div>

      <div v-else-if="!share.active" class="flex flex-col items-start gap-3">
        <p class="text-sm text-gray-500 dark:text-gray-400 max-w-md">
          O compartilhamento de streaming dessa casa está pausado.
        </p>
        <router-link to="/settings/streaming-share" class="text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400">
          Reativar em Configurações →
        </router-link>
      </div>

      <template v-else>
        <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">Atualiza sozinho a cada 10s</p>

        <div v-if="!codes.length" class="rounded-xl border border-gray-200 bg-gray-50 p-5 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
          Nenhum código recente. Peça pra alguém pedir um código novo no app/site do serviço.
        </div>

        <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="row in codes"
            :key="row.service"
            class="flex items-center gap-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900"
          >
            <div
              class="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold"
              :style="{ background: SERVICE_BADGE[row.service]?.bg ?? '#e4e4e7', color: SERVICE_BADGE[row.service]?.fg ?? '#3f3f46' }"
            >
              {{ SERVICE_INITIALS[row.service] || row.service.slice(0, 1).toUpperCase() }}
            </div>
            <div class="min-w-0 flex-1">
              <div class="mb-0.5 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                {{ SERVICE_LABELS[row.service] || row.service }}
              </div>
              <a v-if="row.code_type === 'link'" :href="row.code" target="_blank" rel="noopener" class="text-lg font-bold text-brand-500 underline dark:text-brand-400">
                Abrir link
              </a>
              <div v-else class="font-mono text-2xl font-bold tracking-wide text-gray-800 dark:text-white/95">{{ row.code }}</div>
            </div>
            <div class="whitespace-nowrap text-xs text-gray-400 dark:text-gray-500">{{ formatAgo(row.received_at) }}</div>
          </div>
        </div>
      </template>
    </PageCard>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { supabase } from '@/lib/supabase';

interface StreamingShareRow {
  active: boolean;
}

interface CodeRow {
  service: string;
  code: string;
  code_type: 'code' | 'link';
  received_at: string;
}

const CURRENT_WINDOW_MS = 30 * 60 * 1000;

const SERVICE_LABELS: Record<string, string> = {
  netflix: 'Netflix',
  disney: 'Disney+',
  prime: 'Prime Video',
  hbomax: 'HBO Max',
};
const SERVICE_INITIALS: Record<string, string> = {
  netflix: 'N',
  disney: 'D+',
  prime: 'P',
  hbomax: 'M',
};
const SERVICE_BADGE: Record<string, { bg: string; fg: string }> = {
  netflix: { bg: 'rgba(244,63,94,0.15)', fg: '#e11d48' },
  disney: { bg: 'rgba(99,102,241,0.15)', fg: '#4338ca' },
  prime: { bg: 'rgba(14,165,233,0.15)', fg: '#0369a1' },
  hbomax: { bg: 'rgba(168,85,247,0.15)', fg: '#7e22ce' },
};

const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const loading = ref(true);
const share = ref<StreamingShareRow | null>(null);
const codes = ref<CodeRow[]>([]);
let pollTimer: ReturnType<typeof setInterval> | null = null;

const formatAgo = (iso: string) => {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'agora';
  if (diffMin === 1) return 'há 1 min';
  return `há ${diffMin} min`;
};

const load = async () => {
  if (!currentWorkspace.value) return;
  const { data: shareRow } = await supabase
    .from('streaming_shares')
    .select('active')
    .eq('workspace_id', currentWorkspace.value.id)
    .maybeSingle();
  share.value = shareRow;

  if (!shareRow?.active) {
    codes.value = [];
    return;
  }

  const { data: rows } = await supabase
    .from('streaming_codes')
    .select('service, code, code_type, received_at')
    .eq('workspace_id', currentWorkspace.value.id)
    .neq('service', 'other')
    .order('received_at', { ascending: false })
    .limit(100);

  const now = Date.now();
  const seen = new Set<string>();
  const current: CodeRow[] = [];
  for (const row of (rows ?? []) as CodeRow[]) {
    if (seen.has(row.service)) continue;
    if (now - new Date(row.received_at).getTime() > CURRENT_WINDOW_MS) continue;
    seen.add(row.service);
    current.push(row);
  }
  codes.value = current;
};

onMounted(async () => {
  loading.value = true;
  await load();
  loading.value = false;
  pollTimer = setInterval(load, 10000);
});
onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});
</script>
