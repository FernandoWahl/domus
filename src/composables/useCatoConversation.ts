import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import { supabase } from '@/lib/supabase'
import { useWorkspaceStore } from '@/stores/workspace'

/**
 * Conversa "atual" do Cato para o spotlight (⌘K / ícone do header).
 *
 * Estado em nível de módulo (singleton): cada rota monta seu próprio
 * <AdminLayout>, então sem isso a conversa e uma resposta em andamento se
 * perderiam a cada navegação.
 *
 * Usa a mesma chave de localStorage do Chat.vue (`chat_session_<workspace>`)
 * para que "Abrir em tela cheia" caia na mesma conversa.
 */

// Mesmos formatos que o Chat.vue recebe da edge function `chat`.
export interface CatoUIBlockCard {
  type: 'card'
  title: string
  subtitle?: string | null
  items: { label: string; value: string; color?: 'positive' | 'negative' | 'neutral' | 'warning'; percent?: number }[]
  footer?: string | null
}

export interface CatoUIBlockChoices {
  type: 'choices'
  question?: string | null
  options: { label: string; value: string }[]
}

export interface CatoUIBlockLinks {
  type: 'links'
  links: { label: string; target: string; params?: Record<string, string> }[]
}

export interface CatoUIBlockChart {
  type: 'chart'
  chartType: 'donut' | 'bar' | 'line'
  title: string
  labels: string[]
  series: { name?: string; data: number[] }[]
  valueFormat?: 'currency' | 'percent' | 'number'
}

// search_recipes / get_recipe (supabase/functions/_shared/cato-recipes.ts › recipesBlock).
export interface CatoUIBlockRecipes {
  type: 'recipes'
  total: number
  recipes: { id: string; title: string; meta: string; cooked: string; tags: string[]; path: string }[]
}

export type CatoUIBlock = CatoUIBlockCard | CatoUIBlockChoices | CatoUIBlockLinks | CatoUIBlockChart | CatoUIBlockRecipes

export interface CatoPendingAction {
  action: string
  summary: string
  payload: unknown
  card?: Omit<CatoUIBlockCard, 'type'> | null
}

export interface CatoMessage {
  id: string
  content: string
  isUser: boolean
  timestamp: Date
  pendingAction?: CatoPendingAction | null
  uiBlocks?: CatoUIBlock[] | null
}

interface HistoryRow {
  id: string
  content: string
  is_user: boolean
  created_at: string
  ui_blocks?: CatoUIBlock[] | null
  pending_action?: CatoPendingAction | null
}

const messages = ref<CatoMessage[]>([])
const conversationId = ref<string | null>(null)
const isTyping = ref(false)
const isLoading = ref(false)
const isOpen = ref(false)
const hasUnread = ref(false)
const confirmingAction = ref(false)
let loadedWorkspaceId: string | null = null

const storageKey = (workspaceId: string) => `chat_session_${workspaceId}`

const readStoredId = (workspaceId: string): string | null => {
  try {
    return localStorage.getItem(storageKey(workspaceId))
  } catch (err) {
    console.warn('[Cato] localStorage indisponível', err)
    return null
  }
}

const storeId = (workspaceId: string, id: string | null) => {
  try {
    if (id) localStorage.setItem(storageKey(workspaceId), id)
    else localStorage.removeItem(storageKey(workspaceId))
  } catch (err) {
    console.warn('[Cato] não foi possível salvar a conversa atual', err)
  }
}

const localId = () => `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

/** Chama a edge function `chat` e devolve a mensagem de erro do corpo, se houver. */
const invokeChat = async <T>(body: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.functions.invoke('chat', { body })
  if (error) {
    let message = 'Erro na comunicação com o Cato.'
    try {
      const errBody = await error.context?.json()
      if (errBody?.error) message = errBody.error
    } catch {
      // corpo não era JSON; mantém a mensagem genérica
    }
    throw new Error(message)
  }
  return data as T
}

const toMessage = (row: HistoryRow): CatoMessage => ({
  id: row.id,
  content: row.content,
  isUser: row.is_user,
  timestamp: new Date(row.created_at),
  uiBlocks: row.ui_blocks || null,
  pendingAction: row.pending_action || null,
})

export function useCatoConversation() {
  const workspaceStore = useWorkspaceStore()
  const { currentWorkspace } = storeToRefs(workspaceStore)

  /** Carrega a conversa salva, se mudou o espaço ou o Chat trocou a conversa. */
  const ensureLoaded = async () => {
    const workspace = currentWorkspace.value
    if (!workspace || isTyping.value) return

    const storedId = readStoredId(workspace.id)
    if (loadedWorkspaceId === workspace.id && storedId === conversationId.value) return

    loadedWorkspaceId = workspace.id
    conversationId.value = storedId
    messages.value = []
    if (!storedId) return

    isLoading.value = true
    try {
      const data = await invokeChat<{ messages: HistoryRow[] }>({
        action: 'get_history',
        conversationId: storedId,
        workspaceId: workspace.id,
      })
      // O usuário pode ter trocado de espaço enquanto carregava.
      if (loadedWorkspaceId !== workspace.id || conversationId.value !== storedId) return
      messages.value = (data?.messages ?? []).map(toMessage)
    } catch (err) {
      console.error('[Cato] erro ao carregar a conversa atual:', err)
    } finally {
      isLoading.value = false
    }
  }

  const send = async (text: string) => {
    const message = text.trim()
    const workspace = currentWorkspace.value
    if (!message || !workspace || isTyping.value) return

    messages.value.push({ id: localId(), content: message, isUser: true, timestamp: new Date() })
    isTyping.value = true

    try {
      const data = await invokeChat<{
        response: string
        conversationId?: string
        pendingAction?: CatoPendingAction | null
        uiBlocks?: CatoUIBlock[] | null
      }>({
        message,
        conversationId: conversationId.value,
        workspaceId: workspace.id,
      })

      if (data.conversationId && !conversationId.value) {
        conversationId.value = data.conversationId
        storeId(workspace.id, data.conversationId)
      }

      messages.value.push({
        id: localId(),
        content: data.response,
        isUser: false,
        timestamp: new Date(),
        pendingAction: data.pendingAction || null,
        uiBlocks: data.uiBlocks || null,
      })
      if (!isOpen.value) hasUnread.value = true
    } catch (err) {
      console.error('[Cato] erro ao enviar mensagem:', err)
      messages.value.push({
        id: localId(),
        content: err instanceof Error ? err.message : 'Desculpe, ocorreu um erro. Tente novamente.',
        isUser: false,
        timestamp: new Date(),
      })
      if (!isOpen.value) hasUnread.value = true
    } finally {
      isTyping.value = false
    }
  }

  const confirmAction = async (message: CatoMessage) => {
    const workspace = currentWorkspace.value
    if (!message.pendingAction || !workspace) return
    confirmingAction.value = true
    try {
      const data = await invokeChat<{ response: string; uiBlocks?: CatoUIBlock[] | null }>({
        action: 'execute_action',
        actionType: message.pendingAction.action,
        payload: message.pendingAction.payload,
        workspaceId: workspace.id,
        conversationId: conversationId.value,
        card: message.pendingAction.card || null,
      })
      message.pendingAction = null
      messages.value.push({
        id: localId(),
        content: data.response,
        isUser: false,
        timestamp: new Date(),
        uiBlocks: data.uiBlocks || null,
      })
    } catch (err) {
      console.error('[Cato] erro ao executar ação:', err)
      messages.value.push({
        id: localId(),
        content: err instanceof Error ? err.message : 'Erro ao executar a ação.',
        isUser: false,
        timestamp: new Date(),
      })
    } finally {
      confirmingAction.value = false
    }
  }

  const cancelAction = (message: CatoMessage) => {
    message.pendingAction = null
  }

  const startNew = () => {
    if (isTyping.value) return
    conversationId.value = null
    messages.value = []
    if (currentWorkspace.value) storeId(currentWorkspace.value.id, null)
  }

  const open = () => {
    isOpen.value = true
    hasUnread.value = false
    void ensureLoaded()
  }

  const close = () => {
    isOpen.value = false
  }

  const toggle = () => (isOpen.value ? close() : open())

  return {
    messages,
    conversationId,
    isTyping,
    isLoading,
    isOpen,
    hasUnread,
    confirmingAction,
    send,
    confirmAction,
    cancelAction,
    startNew,
    open,
    close,
    toggle,
  }
}
