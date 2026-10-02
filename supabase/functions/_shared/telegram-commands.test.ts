import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { COMMAND_CATALOG, COMMAND_HANDLERS, HELP_TEXT, parseCommand, telegramHtmlToMarkdown } from './telegram-commands.ts'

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
