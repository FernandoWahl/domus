import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { aiChat, getWorkspaceAi } from '../_shared/ai-client.ts'
import { serveWorkspaceMember, jsonResponse, corsHeaders } from '../_shared/workspace-member-handler.ts'

// Gera um rascunho de "instruções pra IA" pra uma categoria — botão "Gerar
// com IA" no form de Management > Categorias. Não salva nada: só devolve o
// texto pro usuário revisar/editar antes de clicar Salvar no form.
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members.

// Trio escolhido em 14/09/2026 por preço + track record — ver ai-categorize.ts.
const MODELS = ['mistralai/mistral-small-24b-instruct-2501', 'mistralai/mistral-nemo', 'meta-llama/llama-3.1-8b-instruct']

serveWorkspaceMember('suggest-category-instructions', async ({ workspaceId, body }) => {
  const name = (body.name ?? '').toString()
  // Tipo legível pro prompt. Transferência vem da tela (system_key transfer_*
  // da categoria ou do pai) — movimentação entre contas, não gasto/receita.
  const TYPE_LABELS: Record<string, string> = {
    income: 'receita', expense: 'despesa', both: 'receita ou despesa', estoque: 'item de estoque doméstico', goal: 'objetivo financeiro',
  }
  const type = body.isTransfer ? 'transferência' : (TYPE_LABELS[body.type] ?? 'despesa')
  const parentName = (body.parentName ?? '').toString().trim()

  if (!name) {
    return jsonResponse({ error: 'name é obrigatório' }, 400)
  }


  const ai = await getWorkspaceAi(workspaceId)
  if (!ai.configured('short_text')) {
    return notConfiguredResponse(corsHeaders)
  }

  const prompt = [
    `Uma categoria de transações financeiras pessoais chamada "${name}"${parentName ? `, subcategoria de "${parentName}"` : ''} (tipo: ${type}) vai ser usada`,
    'por outra IA pra decidir automaticamente se uma transação encaixa nela, só pelo nome do',
    'estabelecimento/descrição.',
    '',
    'Escreva uma dica curta (no máximo 20 palavras), em português, com exemplos de estabelecimentos,',
    'palavras-chave ou padrões de descrição típicos que deveriam cair nessa categoria. Só a dica em',
    'texto corrido, sem introdução, sem aspas, sem markdown.',
    ...(type === 'transferência' ? ['É movimentação entre contas ou com outras pessoas: deixe claro que não é compra nem salário.'] : []),
  ].join('\n')

  const aiResult = await aiChat(ai, 'short_text', {
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
  }, { source: 'suggest-category-instructions', title: 'Domus Categorias' })
  const response = { ok: aiResult.ok, status: aiResult.ok ? 200 : aiResult.status, text: async () => (aiResult.ok ? '' : aiResult.error) }

  if (!response.ok) {
    console.error(`Erro OpenRouter instruções de categoria (${response.status}):`, await response.text())
    return jsonResponse({ error: 'Não foi possível gerar as instruções agora.' }, 502)
  }

  const data = (aiResult.ok ? aiResult.data : null)


  const instructions = (data.choices?.[0]?.message?.content ?? '').trim()
  return jsonResponse({ instructions })
})
