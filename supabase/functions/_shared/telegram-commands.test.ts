import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { aiStatusLine, COMMAND_CATALOG, COMMAND_HANDLERS, HELP_TEXT, parseCommand, telegramHtmlToMarkdown } from './telegram-commands.ts'

Deno.test('todo item do catálogo tem handler', () => {
  for (const info of COMMAND_CATALOG) {
    assert(COMMAND_HANDLERS[info.command], `sem handler: /${info.command}`)
  }
})

Deno.test('todo comando do catálogo aparece no /ajuda', () => {
  for (const info of COMMAND_CATALOG) {
    assert(HELP_TEXT.includes(`/${info.command}`), `fora do HELP_TEXT: /${info.command}`)
  }
})

Deno.test('catálogo não repete comando', () => {
  const names = COMMAND_CATALOG.map((c) => c.command)
  assertEquals(new Set(names).size, names.length)
})

Deno.test('parseCommand separa comando e argumentos', () => {
  assertEquals(parseCommand('/fatura nubank'), { command: 'fatura', argsText: 'nubank' })
  assertEquals(parseCommand('/saldo'), { command: 'saldo', argsText: '' })
  assertEquals(parseCommand('quanto gastei?'), null)
})

Deno.test('telegramHtmlToMarkdown converte negrito e limpa o resto', () => {
  assertEquals(telegramHtmlToMarkdown('💰 <b>Saldo</b>\n<i>sem IA</i> <code>/saldo</code>'), '💰 **Saldo**\nsem IA /saldo')
  assertEquals(telegramHtmlToMarkdown('<b>A &amp; B</b> &lt;x&gt;'), '**A & B** <x>')
  assertEquals(telegramHtmlToMarkdown(''), '')
})

// /status: a conversa livre usa a tarefa 'chat' — vale o 9Router com modelo de
// chat OU a chave do OpenRouter (mesma regra do getWorkspaceAi).
Deno.test('aiStatusLine: só 9Router com modelo de chat conta como configurado', () => {
  const nineRouter = { provider: '9router', router_base_url: 'https://r.example/v1', router_secret_id: 's', task_models: { chat: 'cc/x' } }
  assert(aiStatusLine({ hasOpenRouterKey: false, settings: nineRouter }).includes('9Router'))
  assert(aiStatusLine({ hasOpenRouterKey: false, settings: nineRouter }).includes('✅'))
})

Deno.test('aiStatusLine: OpenRouter com chave', () => {
  const line = aiStatusLine({ hasOpenRouterKey: true, settings: null })
  assert(line.includes('OpenRouter') && line.includes('✅'))
})

Deno.test('aiStatusLine: 9Router sem modelo de chat cai no OpenRouter ou fica sem IA', () => {
  const semChat = { provider: '9router', router_base_url: 'https://r.example/v1', router_secret_id: 's', task_models: { classification: 'cc/y' } }
  assert(aiStatusLine({ hasOpenRouterKey: true, settings: semChat }).includes('OpenRouter'))
  assert(aiStatusLine({ hasOpenRouterKey: false, settings: semChat }).includes('❌'))
})

Deno.test('aiStatusLine: nada configurado', () => {
  assert(aiStatusLine({ hasOpenRouterKey: false, settings: null }).includes('❌'))
})
