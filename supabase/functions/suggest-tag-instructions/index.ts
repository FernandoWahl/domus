import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { aiChat, getWorkspaceAi } from '../_shared/ai-client.ts'
import { serveWorkspaceMember, jsonResponse, corsHeaders } from '../_shared/workspace-member-handler.ts'

// Mesmo espírito de suggest-category-instructions, pra tags — botão "Gerar
// com IA" no form de Management > Tags. Não salva nada, só devolve o texto
// pro usuário revisar antes de Salvar.

// Trio escolhido em 14/09/2026 por preço + track record — ver ai-categorize.ts.
const MODELS = ['mistralai/mistral-small-24b-instruct-2501', 'mistralai/mistral-nemo', 'meta-llama/llama-3.1-8b-instruct']

serveWorkspaceMember('suggest-tag-instructions', async ({ workspaceId, body }) => {
  const name = (body.name ?? '').toString()

  if (!name) {
    return jsonResponse({ error: 'name é obrigatório' }, 400)
  }


  const ai = await getWorkspaceAi(workspaceId)
  if (!ai.configured('short_text')) {
    return notConfiguredResponse(corsHeaders)
  }

  const prompt = [
    `Uma tag de transações financeiras pessoais chamada "${name}" vai ser usada por outra IA pra`,
    'decidir automaticamente se uma transação deveria receber essa tag, só pelo nome do',
    'estabelecimento/descrição.',
    '',
    'Escreva uma dica curta (no máximo 20 palavras), em português, com exemplos de contexto,',
    'estabelecimentos ou padrões de descrição em que essa tag faria sentido. Só a dica em texto',
    'corrido, sem introdução, sem aspas, sem markdown.',
  ].join('\n')

  const aiResult = await aiChat(ai, 'short_text', {
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
  }, { source: 'suggest-tag-instructions', title: 'Domus Tags' })
  const response = { ok: aiResult.ok, status: aiResult.ok ? 200 : aiResult.status, text: async () => (aiResult.ok ? '' : aiResult.error) }

  if (!response.ok) {
    console.error(`Erro OpenRouter instruções de tag (${response.status}):`, await response.text())
    return jsonResponse({ error: 'Não foi possível gerar as instruções agora.' }, 502)
  }

  const data = (aiResult.ok ? aiResult.data : null)


  const instructions = (data.choices?.[0]?.message?.content ?? '').trim()
  return jsonResponse({ instructions })
})
