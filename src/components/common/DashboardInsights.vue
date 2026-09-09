<template>
  <div v-if="insights.length > 0" class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700">
    <h3 class="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-white mb-4">
      <svg class="w-4 h-4 text-brand-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
      Insights
    </h3>
    <div class="space-y-2">
      <div
        v-for="insight in insights"
        :key="insight.id"
        class="flex items-start gap-3 rounded-xl bg-brand-50/60 dark:bg-brand-500/10 px-3.5 py-3"
      >
        <span class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-600 dark:bg-brand-500/20 dark:text-brand-400">
          <svg v-if="insight.kind === 'large_transaction'" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
          <svg v-else class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
          </svg>
        </span>
        <p class="flex-1 text-sm text-gray-700 dark:text-gray-300">{{ insight.text }}</p>
        <button
          type="button"
          class="shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          title="Dispensar"
          @click="dismiss(insight.id)"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  </div>

  <!-- Sem insight nenhum pra mostrar E sem chave configurada — sem isso o
       usuário nunca descobre que essa feature existe (card some em silêncio
       quando não há nada, ver v-if acima). Se JÁ tem insight (mesmo em modo
       degradado, sem IA reescrevendo), mostra normal — não trava o que já
       funciona. -->
  <div
    v-else-if="openrouterConfigured === false"
    class="bg-white dark:bg-gray-800 rounded-2xl p-5 shadow-sm border border-gray-100 dark:border-gray-700"
  >
    <div class="flex items-center gap-3">
      <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
        </svg>
      </span>
      <div class="flex-1">
        <p class="text-sm font-medium text-gray-800 dark:text-white/90">Insights automáticos</p>
        <p class="text-sm text-gray-500 dark:text-gray-400">Configure sua chave de IA pra receber avisos de gasto fora do padrão.</p>
      </div>
      <router-link to="/settings/openrouter" class="shrink-0 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
        Configurar
      </router-link>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { supabase } from '@/lib/supabase'
import { useWorkspaceStore } from '@/stores/workspace'

interface Insight {
  id: string
  kind: string
  text: string
  metrics: Record<string, unknown> | null
  created_at: string
}

const workspaceStore = useWorkspaceStore()
const { currentWorkspace } = storeToRefs(workspaceStore)

const insights = ref<Insight[]>([])
const openrouterConfigured = ref<boolean | null>(null)

const invokeInsightsFunction = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke('dashboard-insights', { body })
  if (error) throw error
  return data
}

const fetchInsights = async () => {
  if (!currentWorkspace.value) return
  try {
    const data = await invokeInsightsFunction({ action: 'list', workspaceId: currentWorkspace.value.id })
    insights.value = data.insights ?? []
    openrouterConfigured.value = !!data.openrouterConfigured
  } catch (err) {
    // Best-effort: insight é um extra, nunca deve travar o carregamento do
    // dashboard nem incomodar o usuário com toast de erro.
    console.error('Erro ao buscar insights:', err)
  }
}

const dismiss = async (insightId: string) => {
  if (!currentWorkspace.value) return
  const previous = insights.value
  insights.value = insights.value.filter((i) => i.id !== insightId)
  try {
    await invokeInsightsFunction({ action: 'dismiss', insightId, workspaceId: currentWorkspace.value.id })
  } catch (err) {
    console.error('Erro ao dispensar insight:', err)
    insights.value = previous
  }
}

watch(currentWorkspace, fetchInsights, { immediate: true })
</script>
