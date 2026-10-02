import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  buildDigestPrompt, cleanAiText, fallbackDigest, filterByPreferences, finalizeDigest, isFaithful, sortForDigest, splitForTelegram,
  totalLine, type DigestNotification,
} from './telegram-digest.ts'

const n = (over: Partial<DigestNotification>): DigestNotification => ({
  type: 'invoice_due', severity: 'info', title: 'Título', body: null, created_at: '2026-10-02T10:00:00Z', ...over,
})

Deno.test('sortForDigest: críticos primeiro, depois do mais antigo pro mais novo', () => {
  const sorted = sortForDigest([
    n({ title: 'info novo', severity: 'info', created_at: '2026-10-02T12:00:00Z' }),
    n({ title: 'crítico', severity: 'critical' }),
    n({ title: 'info antigo', severity: 'info', created_at: '2026-10-02T08:00:00Z' }),
    n({ title: 'atenção', severity: 'warning' }),
  ])
  assertEquals(sorted.map((x) => x.title), ['crítico', 'atenção', 'info antigo', 'info novo'])
})

Deno.test('filterByPreferences: padrão ligado, goal_deadline desligado, usuário sobrepõe', () => {
  const items = [n({ type: 'invoice_due' }), n({ type: 'goal_deadline' }), n({ type: 'budget_warning' })]
  assertEquals(filterByPreferences(items, new Map()).map((x) => x.type), ['invoice_due', 'budget_warning'])
  const overrides = new Map([['invoice_due', false], ['goal_deadline', true]])
  assertEquals(filterByPreferences(items, overrides).map((x) => x.type), ['goal_deadline', 'budget_warning'])
})

Deno.test('totalLine: singular, plural e quando há corte', () => {
  assertEquals(totalLine(1, 1), 'Total: 1 aviso.')
  assertEquals(totalLine(3, 3), 'Total: 3 avisos.')
  assertEquals(totalLine(60, 75), 'Total: 75 avisos (mostrando os 60 mais importantes).')
})

Deno.test('fallbackDigest lista todos, críticos primeiro, com o total', () => {
  const text = fallbackDigest('Casa Wahl', [
    n({ title: 'Fatura vence amanhã', severity: 'warning', body: 'Nubank R$ 1.200,00' }),
    n({ title: 'Saldo negativo', severity: 'critical' }),
  ])
  assert(text.startsWith('📋 Resumo de Casa Wahl'))
  assert(text.indexOf('Saldo negativo') < text.indexOf('Fatura vence amanhã'))
  assert(text.includes('Nubank R$ 1.200,00'))
  assert(text.endsWith('Total: 2 avisos.'))
})

Deno.test('fallbackDigest: gravidade desconhecida não some', () => {
  const text = fallbackDigest('Casa', [n({ title: 'Estranho', severity: 'xyz' })])
  assert(text.includes('Outros') && text.includes('Estranho'))
})

Deno.test('buildDigestPrompt numera tudo e manda não inventar números', () => {
  const { system, user } = buildDigestPrompt('Casa', [n({ title: 'A', body: 'detalhe' }), n({ title: 'B', severity: 'critical' })])
  assert(system.includes('TODAS') && system.includes('NUNCA invente'))
  assert(user.startsWith('Casa: Casa\nResumo numérico: 2 avisos: 1 crítico(s), 0 de atenção, 1 informativo(s), 0 concluído(s).\nNotificações (2):'))
  assert(system.includes('Preserve os valores'))
  assert(user.indexOf('B') < user.indexOf('1. [critical]') + 100) // crítico entra primeiro
  assert(user.includes('1. [critical]') && user.includes('2. [info]'))
})

Deno.test('cleanAiText tira cerca de código e recusa texto vazio/curto', () => {
  assertEquals(cleanAiText('```text\nResumo do dia: 3 avisos pedem atenção.\n```'), 'Resumo do dia: 3 avisos pedem atenção.')
  assertEquals(cleanAiText('   '), null)
  assertEquals(cleanAiText(null), null)
  assertEquals(cleanAiText('ok'), null)
})

Deno.test('splitForTelegram quebra entre linhas e respeita o limite', () => {
  const lines = Array.from({ length: 300 }, (_, i) => `linha ${i} ${'x'.repeat(30)}`)
  const chunks = splitForTelegram(lines.join('\n'), 1000)
  assert(chunks.length > 1)
  assert(chunks.every((c) => c.length <= 1000))
  assertEquals(chunks.join('\n'), lines.join('\n')) // nada se perde
  assertEquals(splitForTelegram('curto'), ['curto'])
})

Deno.test('splitForTelegram corta linha gigante sem estourar', () => {
  const chunks = splitForTelegram('a'.repeat(2500), 1000)
  assert(chunks.every((c) => c.length <= 1000))
  assertEquals(chunks.join(''), 'a'.repeat(2500))
})

Deno.test('finalizeDigest acrescenta o total real', () => {
  assertEquals(finalizeDigest('Casa', 'Resumo', 2, 2), '📋 Resumo de Casa\n\nResumo\n\nTotal: 2 avisos.')
})

Deno.test('isFaithful: aceita datas e valores que existem nas notificações', () => {
  const items = [
    n({ title: 'Prefeitura · Parcela 5/10 — venceu', body: 'R$ 334,68 em aberto · venceu em 14/06/2026' }),
    n({ title: 'Cartão vence', body: 'R$ 13117,20 · vencimento 05/10/2026' }),
  ]
  assert(isFaithful('Parcela 5/10 venceu em 14/06/2026: R$ 334,68. Cartão: R$ 13.117,20 até 05/10/2026.', items))
})

Deno.test('isFaithful: recusa data ou valor inventado', () => {
  const items = [n({ title: 'Parcela 2/10 — venceu', body: 'R$ 334,68 em aberto · venceu em 14/03/2026' })]
  assert(!isFaithful('Parcela venceu em 14/04/2026.', items)) // data que não existe
  assert(!isFaithful('Faltam R$ 400,00.', items)) // valor que não existe
  assert(isFaithful('Nenhum número aqui, só 3 avisos.', items)) // contagem não conta
})
