import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { aiChat, getWorkspaceAi } from '../_shared/ai-client.ts'

// Gera um rascunho de "instruções pra IA" pra uma categoria — botão "Gerar
// com IA" no form de Management > Categorias. Não salva nada: só devolve o
// texto pro usuário revisar/editar antes de clicar Salvar no form.
//
// Segurança: mesmo padrão das outras functions de IA — client SERVICE_ROLE_KEY
// + auth.getUser(token) + checagem manual de workspace_members.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

// Trio escolhido em 14/09/2026 por preço + track record — ver ai-categorize.ts.
const MODELS = ['mistralai/mistral-small-24b-instruct-2501', 'mistralai/mistral-nemo', 'meta-llama/llama-3.1-8b-instruct']

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const body = await req.json().catch(() => ({}))
    const workspaceId = body.workspaceId?.toString()
    const name = (body.name ?? '').toString()
    // Tipo legível pro prompt. Transferência vem da tela (system_key transfer_*
    // da categoria ou do pai) — movimentação entre contas, não gasto/receita.
    const TYPE_LABELS: Record<string, string> = {
      income: 'receita', expense: 'despesa', both: 'receita ou despesa', estoque: 'item de estoque doméstico', goal: 'objetivo financeiro',
    }
    const type = body.isTransfer ? 'transferência' : (TYPE_LABELS[body.type] ?? 'despesa')
    const parentName = (body.parentName ?? '').toString().trim()

    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    }
    if (!name) {
      return jsonResponse({ error: 'name é obrigatório' }, 400)
    }

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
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
  } catch (err) {
    console.error('Erro em suggest-category-instructions:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
