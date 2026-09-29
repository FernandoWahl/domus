<template>
  <!-- Uma linha só: o insight atual, navegação entre eles e dispensar. -->
  <div
    v-if="current"
    class="flex items-center gap-2.5 rounded-xl bg-brand-50/70 px-3.5 py-2.5 text-sm dark:bg-brand-500/[0.08]"
    role="status"
  >
    <svg class="h-4 w-4 shrink-0 text-brand-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path v-if="current.kind === 'large_transaction'" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
      <path v-else stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
    </svg>
    <p class="min-w-0 flex-1 text-gray-700 dark:text-gray-300">{{ current.text }}</p>
    <button
      v-if="insights.length > 1"
      type="button"
      class="shrink-0 whitespace-nowrap text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
      :aria-label="`Próximo insight (${index + 1} de ${insights.length})`"
      @click="next"
    >
      {{ index + 1 }} de {{ insights.length }} ›
    </button>
    <button v-role="'finance'"
      type="button"
      class="shrink-0 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
      title="Dispensar"
      @click="dismiss(current.id)"
    >
      <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </div>

  <!-- Sem insight e sem chave de IA configurada: aviso discreto pra feature
       não sumir em silêncio. -->
  <div
    v-else-if="openrouterConfigured === false"
    class="flex items-center gap-2.5 rounded-xl border border-dashed border-gray-200 px-3.5 py-2.5 text-sm dark:border-white/[0.08]"
  >
    <svg class="h-4 w-4 shrink-0 text-brand-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
    </svg>
    <p class="min-w-0 flex-1 text-gray-500 dark:text-gray-400">Configure sua chave de IA pra receber avisos de gasto fora do padrão.</p>
    <router-link to="/settings/openrouter" class="shrink-0 font-medium text-brand-600 hover:underline dark:text-brand-400">
      Configurar
    </router-link>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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
const index = ref(0)
const current = computed(() => insights.value[Math.min(index.value, insights.value.length - 1)] ?? null)
const next = () => {
  index.value = (index.value + 1) % insights.value.length
}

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
