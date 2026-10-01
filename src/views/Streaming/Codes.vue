<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Streaming" />

    <PageCard>
      <template #header>
        <div class="flex items-center justify-between gap-3">
          <h3 class="text-base font-medium text-gray-800 dark:text-white/90">Códigos de login</h3>
          <button
            v-if="share?.active && share.share_token"
            type="button"
            class="flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-white/5"
            @click="shareWithFriend"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
            {{ shareCopied ? 'Link copiado!' : 'Compartilhar' }}
          </button>
        </div>
      </template>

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
        <div class="mb-4 flex items-center gap-2">
          <p class="text-sm text-gray-500 dark:text-gray-400">Atualiza em {{ countdown }}s</p>
          <button
            type="button"
            class="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-gray-400 transition-colors hover:text-gray-700 disabled:opacity-50 dark:text-gray-500 dark:hover:text-white/90"
            aria-label="Atualizar agora"
            :disabled="loading"
            @click="forceRefresh"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :class="{ 'animate-spin': loading }"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><polyline points="21 3 21 9 15 9"></polyline></svg>
          </button>
        </div>

        <div v-if="!codes.length" class="rounded-xl border border-gray-200 bg-gray-50 p-5 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
          Nenhum código recente. Peça pra alguém pedir um código novo no app/site do serviço.
        </div>

        <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="row in codes"
            :key="row.service"
            class="flex items-center gap-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900"
            :class="{ 'opacity-40': isExpired(row) }"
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
            <button
              v-if="row.code_type !== 'link'"
              type="button"
              class="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-400 transition-colors hover:border-gray-300 hover:text-gray-700 dark:border-gray-700 dark:text-gray-500 dark:hover:border-gray-600 dark:hover:text-white/90"
              :aria-label="`Copiar código ${row.code}`"
              @click="copyCode(row)"
            >
              <svg v-if="copiedService !== row.service" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              <svg v-else width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </button>
            <div class="flex flex-col items-end whitespace-nowrap text-xs">
              <span class="text-gray-400 dark:text-gray-500">{{ formatAgo(row.received_at) }}</span>
              <span :class="isExpired(row) ? 'font-medium text-error-500' : 'text-gray-400 dark:text-gray-600'">
                {{ isExpired(row) ? 'expirado' : `expira em ${formatRemaining(row)}` }}
              </span>
            </div>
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
  share_token: string;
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
const countdown = ref(10);
const copiedService = ref<string | null>(null);
const shareCopied = ref(false);
const now = ref(Date.now());
let pollTimer: ReturnType<typeof setInterval> | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

const CODE_VALIDITY_MS = 15 * 60 * 1000;

const remainingMs = (row: CodeRow) => new Date(row.received_at).getTime() + CODE_VALIDITY_MS - now.value;
const isExpired = (row: CodeRow) => remainingMs(row) <= 0;
const formatRemaining = (row: CodeRow) => {
  const ms = Math.max(0, remainingMs(row));
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
};

const copyCode = async (row: CodeRow) => {
  try {
    await navigator.clipboard.writeText(row.code);
  } catch {
    return;
  }
  copiedService.value = row.service;
  if (copiedTimer) clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => {
    copiedService.value = null;
  }, 1500);
};

const shareWithFriend = async () => {
  if (!share.value?.share_token) return;
  const url = `${window.location.origin}/streaming/${share.value.share_token}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Códigos de streaming', text: 'Código de login da Netflix/Disney+/Prime/HBO Max', url });
    } catch {
      // usuário cancelou o share nativo — não é erro
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    shareCopied.value = true;
    setTimeout(() => (shareCopied.value = false), 1500);
  } catch {
    // clipboard indisponível — sem fallback melhor aqui
  }
};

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
    .select('active, share_token')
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
  countdown.value = 10;
};

const startPolling = () => {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(load, 10000);
};

const forceRefresh = async () => {
  loading.value = true;
  await load();
  loading.value = false;
  startPolling();
};

onMounted(async () => {
  loading.value = true;
  await load();
  loading.value = false;
  startPolling();
  tickTimer = setInterval(() => {
    countdown.value = countdown.value > 0 ? countdown.value - 1 : 0;
    now.value = Date.now();
  }, 1000);
});
onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
  if (tickTimer) clearInterval(tickTimer);
  if (copiedTimer) clearTimeout(copiedTimer);
});
</script>
