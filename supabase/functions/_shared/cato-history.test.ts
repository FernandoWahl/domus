// Rodar: deno test supabase/functions/_shared/cato-history.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { formatConversationHistory, loadConversationHistory, telegramHistorySince, type HistoryRow } from './cato-history.ts'

const row = (created_at: string, is_user: boolean, content: string): HistoryRow => ({ created_at, is_user, content })

Deno.test('formatConversationHistory: ordem cronológica, pergunta antes da resposta no empate', () => {
  // como vem do banco: mais novas primeiro, resposta antes da pergunta no empate
  const text = formatConversationHistory([
    row('2026-09-28T10:05:00Z', false, 'Foram R$ 820.'),
    row('2026-09-28T10:05:00Z', true, 'E em agosto?'),
    row('2026-09-28T10:00:00Z', false, 'R$ 910 em setembro.'),
    row('2026-09-28T10:00:00Z', true, 'Quanto gastei de mercado?'),
  ])
  assertEquals(text, '\n### HISTÓRICO DA CONVERSA ATUAL:\nUsuário: Quanto gastei de mercado?\nCato: R$ 910 em setembro.\nUsuário: E em agosto?\nCato: Foram R$ 820.\n\n')
})

Deno.test('formatConversationHistory: corta mensagem longa e ignora vazias', () => {
  const text = formatConversationHistory([row('2026-09-28T10:00:00Z', false, 'x'.repeat(30)), row('2026-09-28T09:00:00Z', true, '   ')], 10)
  assertEquals(text, '\n### HISTÓRICO DA CONVERSA ATUAL:\nCato: xxxxxxxxxx… [cortado]\n\n')
  assertEquals(formatConversationHistory([]), '')
})

// Fake mínimo do query builder do supabase-js, registrando as chamadas.
function fakeSupabase(rows: HistoryRow[], calls: string[]) {
  const builder = {
    select: (c: string) => { calls.push(`select:${c}`); return builder },
    eq: (c: string, v: string) => { calls.push(`eq:${c}=${v}`); return builder },
    gte: (c: string, v: string) => { calls.push(`gte:${c}`); return builder },
    order: (c: string, o: { ascending: boolean }) => { calls.push(`order:${c}:${o.ascending ? 'asc' : 'desc'}`); return builder },
    limit: (n: number) => { calls.push(`limit:${n}`); return Promise.resolve({ data: rows, error: null }) },
  }
  return { from: (t: string) => { calls.push(`from:${t}`); return builder } }
}

Deno.test('loadConversationHistory: pega as ÚLTIMAS N (desc + limit 20), filtra workspace e janela', async () => {
  const calls: string[] = []
  const text = await loadConversationHistory(fakeSupabase([row('2026-09-28T10:00:00Z', true, 'oi')], calls), {
    conversationId: 'c1', workspaceId: 'w1', since: telegramHistorySince(new Date('2026-09-28T12:00:00Z')),
  })
  assertEquals(calls, [
    'from:chat_messages', 'select:content, is_user, created_at', 'eq:conversation_id=c1', 'eq:workspace_id=w1',
    'gte:created_at', 'order:created_at:desc', 'order:is_user:asc', 'limit:20',
  ])
  assertEquals(text.includes('Usuário: oi'), true)
})

Deno.test('telegramHistorySince: 12 horas antes', () => {
  assertEquals(telegramHistorySince(new Date('2026-09-28T12:00:00Z')), '2026-09-28T00:00:00.000Z')
})
