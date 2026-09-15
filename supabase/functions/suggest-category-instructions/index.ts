import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey, notConfiguredResponse, logAIUsage, extractUsage } from '../_shared/openrouter.ts'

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

// nex-agi/nex-n2.5-mini:free tirado (14/09/2026): confirmado em produção
// devolvendo response 200 com content vazio — ver ai-categorize.ts pro
// detalhe completo (mesmo modelo usado ali, mesmo bug).
const MODELS = ['deepseek/deepseek-v4-flash-0731']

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
    const type = body.type === 'income' ? 'receita' : body.type === 'both' ? 'receita ou despesa' : 'despesa'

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

    const openRouterKey = await getWorkspaceOpenRouterKey(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      workspaceId,
    )
    if (!openRouterKey) {
      return notConfiguredResponse(corsHeaders)
    }

    const prompt = [
      `Uma categoria de transações financeiras pessoais chamada "${name}" (tipo: ${type}) vai ser usada`,
      'por outra IA pra decidir automaticamente se uma transação encaixa nela, só pelo nome do',
      'estabelecimento/descrição.',
      '',
      'Escreva uma dica curta (no máximo 20 palavras), em português, com exemplos de estabelecimentos,',
      'palavras-chave ou padrões de descrição típicos que deveriam cair nessa categoria. Só a dica em',
      'texto corrido, sem introdução, sem aspas, sem markdown.',
    ].join('\n')

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Categorias',
      },
      body: JSON.stringify({
        models: MODELS,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        usage: { include: true },
      }),
    })

    if (!response.ok) {
      console.error(`Erro OpenRouter instruções de categoria (${response.status}):`, await response.text())
      return jsonResponse({ error: 'Não foi possível gerar as instruções agora.' }, 502)
    }

    const data = await response.json()

    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
        workspaceId,
        source: 'suggest-category-instructions',
        ...usage,
      })
    }

    const instructions = (data.choices?.[0]?.message?.content ?? '').trim()
    return jsonResponse({ instructions })
  } catch (err) {
    console.error('Erro em suggest-category-instructions:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
