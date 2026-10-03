import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { ensureConversation } from './telegram-conversation.ts'

// Banco falso em memória, só com o que ensureConversation usa.
// deno-lint-ignore no-explicit-any
const fakeDb = (opts: { linkConversation?: string | null; failInsert?: boolean; otherWinsRace?: boolean } = {}) => {
  const conversations = new Map<string, { workspace_id: string; title: string }>()
  const link = { id: 'link-1', conversation_id: opts.linkConversation ?? null as string | null }
  let seq = 0
  // deno-lint-ignore no-explicit-any
  const client: any = {
    from(table: string) {
      const state: { op: string; payload?: any; filters: Record<string, unknown>; nullFilter?: string } = { op: 'select', filters: {} }
      const builder: any = {
        insert(payload: any) { state.op = 'insert'; state.payload = payload; return builder },
        update(payload: any) { state.op = 'update'; state.payload = payload; return builder },
        delete() { state.op = 'delete'; return builder },
        select() { return builder },
        eq(col: string, v: unknown) { state.filters[col] = v; return builder },
        is(col: string) { state.nullFilter = col; return builder },
        async single() {
          if (table === 'chat_conversations' && state.op === 'insert') {
            if (opts.failInsert) return { data: null, error: new Error('falhou') }
            const id = `conv-${++seq}`
            conversations.set(id, state.payload)
            return { data: { id }, error: null }
          }
          return { data: null, error: null }
        },
        async maybeSingle() {
          if (table === 'channel_links' && state.op === 'update') {
            if (opts.otherWinsRace && link.conversation_id === null) link.conversation_id = 'conv-vencedora'
            if (link.conversation_id !== null) return { data: null, error: null } // já tinha: não atualiza
            link.conversation_id = state.payload.conversation_id
            return { data: { conversation_id: link.conversation_id }, error: null }
          }
          if (table === 'channel_links' && state.op === 'select') return { data: { conversation_id: link.conversation_id }, error: null }
          return { data: null, error: null }
        },
        then(resolve: (v: unknown) => void) {
          if (table === 'chat_conversations' && state.op === 'delete') conversations.delete(state.filters.id as string)
          resolve({ error: null })
        },
      }
      return builder
    },
  }
  return { client, link, conversations }
}

const base = { id: 'link-1', workspace_id: 'ws-1', conversation_id: null as string | null }

Deno.test('vínculo sem conversa: cria uma "Telegram" e liga ao vínculo', async () => {
  const { client, link, conversations } = fakeDb()
  const result = await ensureConversation(client, base)
  assertEquals(result.conversation_id, 'conv-1')
  assertEquals(link.conversation_id, 'conv-1')
  assertEquals(conversations.get('conv-1'), { workspace_id: 'ws-1', title: 'Telegram' })
})

Deno.test('vínculo que já tem conversa: não cria nada', async () => {
  const { client, conversations } = fakeDb({ linkConversation: 'conv-antiga' })
  const result = await ensureConversation(client, { ...base, conversation_id: 'conv-antiga' })
  assertEquals(result.conversation_id, 'conv-antiga')
  assertEquals(conversations.size, 0)
})

Deno.test('corrida: outra mensagem ligou antes, usa a vencedora e apaga a conversa criada à toa', async () => {
  const { client, conversations } = fakeDb({ otherWinsRace: true })
  const result = await ensureConversation(client, base)
  assertEquals(result.conversation_id, 'conv-vencedora')
  assertEquals(conversations.size, 0)
})

Deno.test('falha ao criar a conversa: devolve o vínculo como estava, sem lançar erro', async () => {
  const { client } = fakeDb({ failInsert: true })
  const result = await ensureConversation(client, base)
  assert(result.conversation_id === null)
})

Deno.test('preserva os outros campos do vínculo', async () => {
  const { client } = fakeDb()
  const result = await ensureConversation(client, { ...base, user_id: 'u1', pending_action: null })
  assertEquals(result.user_id, 'u1')
  assertEquals(result.pending_action, null)
})
