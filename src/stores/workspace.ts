import { defineStore } from 'pinia'
import { ref } from 'vue'
import { supabase } from '@/lib/supabase'
import { callEdgeFunction } from '@/composables/useEdgeFunction'

export const useWorkspaceStore = defineStore('workspace', () => {
  // Estado: Tenta pegar do LocalStorage primeiro, se não tiver, começa null
  const currentWorkspace = ref(
    JSON.parse(localStorage.getItem('activeWorkspace') || 'null')
  )

  const showModal = ref(false)

  // null = ainda não checou (evita "piscar" bloqueado antes da 1ª resposta),
  // true/false = status real. Fonte única de verdade pra todo componente
  // gateado (Chat, DashboardInsights, Import) e pra futuras features de IA.
  const hasOpenRouterKey = ref<boolean | null>(null)

  // Papel da pessoa no espaço atual (owner/admin/member/viewer) — sempre lido
  // do banco (o activeWorkspace do localStorage pode estar desatualizado).
  // Regras: docs/13-papeis-e-permissoes.md.
  const currentRole = ref<string | null>(null)
  let roleRequest: Promise<void> | null = null

  // Open Finance (Pluggy) liberado neste espaço? app_feature_flags guarda os
  // espaços com acesso (lista vazia = todos), lido pela RPC pluggy_enabled.
  // null = ainda não checou; falha na consulta conta como desligado.
  const pluggyEnabled = ref<boolean | null>(null)
  let pluggyRequest: Promise<void> | null = null

  function refreshPluggyEnabled(): Promise<void> {
    const id = currentWorkspace.value?.id
    if (!id) {
      pluggyEnabled.value = false
      return Promise.resolve()
    }
    const request = (async () => {
      const { data, error } = await supabase.rpc('pluggy_enabled', { p_workspace_id: id })
      if (currentWorkspace.value?.id === id) pluggyEnabled.value = !error && data === true
    })()
      .catch(() => { if (currentWorkspace.value?.id === id) pluggyEnabled.value = false })
      .finally(() => { if (pluggyRequest === request) pluggyRequest = null })
    pluggyRequest = request
    return request
  }

  // Garante a flag carregada (guarda de rota e telas).
  async function ensurePluggyEnabled(): Promise<boolean> {
    if (pluggyEnabled.value === null) await (pluggyRequest ?? refreshPluggyEnabled())
    return pluggyEnabled.value === true
  }

  function refreshRole(): Promise<void> {
    const id = currentWorkspace.value?.id
    if (!id) {
      currentRole.value = null
      return Promise.resolve()
    }
    roleRequest = (async () => {
      const { data: auth } = await supabase.auth.getUser()
      if (!auth.user) return
      const { data } = await supabase
        .from('workspace_members')
        .select('role')
        .eq('workspace_id', id)
        .eq('user_id', auth.user.id)
        .maybeSingle()
      if (currentWorkspace.value?.id === id) currentRole.value = data?.role ?? null
    })().finally(() => { roleRequest = null })
    return roleRequest
  }

  // Garante o papel carregado (guarda de rota).
  async function ensureRole(): Promise<string | null> {
    if (currentRole.value || !currentWorkspace.value?.id) return currentRole.value
    await (roleRequest ?? refreshRole())
    return currentRole.value
  }

  async function refreshOpenRouterKeyStatus() {
    if (!currentWorkspace.value?.id) {
      hasOpenRouterKey.value = false
      return
    }
    // "IA disponível": OpenRouter com chave OU 9Router conectado e escolhido
    // (Configurações → IA). O nome ficou por compatibilidade com os gates.
    try {
      const status = await callEdgeFunction('ai-provider-settings', {
        action: 'status',
        workspaceId: currentWorkspace.value.id,
      })
      hasOpenRouterKey.value = !!status.openrouter?.configured || (status.provider === '9router' && !!status.router?.configured)
      return
    } catch (err) {
      console.error('Erro ao checar configuração de IA (ai-provider-settings) — tentando só OpenRouter:', err)
    }
    try {
      const result = await callEdgeFunction('openrouter-credentials', {
        action: 'status',
        workspaceId: currentWorkspace.value.id,
      })
      hasOpenRouterKey.value = !!result.configured
    } catch (err) {
      console.error('Erro ao checar status da chave de IA:', err)
      hasOpenRouterKey.value = false
    }
  }

  // Ação: Define o workspace e salva no navegador
  function setWorkspace(workspace: any) {
    currentWorkspace.value = workspace
    showModal.value = false
    // Salva no LocalStorage para persistir após refresh (F5)
    localStorage.setItem('activeWorkspace', JSON.stringify(workspace))
    hasOpenRouterKey.value = null
    currentRole.value = null
    pluggyEnabled.value = null
    refreshOpenRouterKeyStatus()
    void refreshRole()
    void refreshPluggyEnabled()
  }

  // Ação: Abre modal de seleção
  function openModal() {
    showModal.value = true
  }

  // Ação: Limpa (útil para logout)
  function clearWorkspace() {
    currentWorkspace.value = null
    currentRole.value = null
    pluggyEnabled.value = null
    localStorage.removeItem('activeWorkspace')
  }

  // Ação: Verifica se o workspace atual ainda existe
  async function validateCurrentWorkspace(userId: string) {
    if (!currentWorkspace.value) return

    try {
      // Verificar se o usuário ainda tem acesso ao workspace (como owner ou membro)
      const { data, error } = await supabase
        .from('workspace_members')
        .select(`
          workspace:workspaces(*)
        `)
        .eq('workspace_id', currentWorkspace.value.id)
        .eq('user_id', userId)
        .single()

      if (error || !data?.workspace) {
        // Usuário não tem mais acesso, limpa
        clearWorkspace()
      } else {
        // Atualiza com dados mais recentes
        setWorkspace(data.workspace)
      }
    } catch (err) {
      console.error('Erro ao validar workspace:', err)
      clearWorkspace()
    }
  }

  return { currentWorkspace, currentRole, pluggyEnabled, refreshPluggyEnabled, ensurePluggyEnabled, showModal, hasOpenRouterKey, setWorkspace, openModal, clearWorkspace, validateCurrentWorkspace, refreshOpenRouterKeyStatus, refreshRole, ensureRole }
})
