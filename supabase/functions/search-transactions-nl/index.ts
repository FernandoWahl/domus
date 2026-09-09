import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey, notConfiguredResponse, logAIUsage, extractUsage } from '../_shared/openrouter.ts'
import { resolveNlFilters } from '../_shared/transaction-filters.ts'

// Busca em linguagem natural pra tela de Extrato — 1 chamada de IA (tool
// calling forçado, sem loop de conversa) extrai filtros estruturados da
// pergunta; o backend resolve nome→id e devolve pro frontend aplicar nos
// refs de filtro que a tela já tem. Mesmo padrão de tool-calling do
// chat/index.ts (query_transactions), sem embedding/pgvector — search_transactions
// (pgvector) existe no schema mas não tem nenhum caller hoje; conectar isso
// é trabalho novo fora do escopo desta feature.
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

// Mesmos modelos usados pelo tool-calling do chat/index.ts (MODELS).
const SEARCH_NL_MODELS = ['qwen/qwen3.5-9b', 'z-ai/glm-5.3-flash']

const dateProp = { type: 'string', description: 'Data no formato YYYY-MM-DD' }

const EXTRACT_FILTERS_TOOL = {
  type: 'function',
  function: {
    name: 'extract_filters',
    description: 'Extrai filtros estruturados de uma pergunta em linguagem natural sobre transações financeiras.',
    parameters: {
      type: 'object',
      properties: {
        start_date: dateProp,
        end_date: dateProp,
        type: { type: 'string', enum: ['income', 'expense', 'transfer'] },
        category_name: { type: 'string', description: 'Nome (ou parte do nome) de uma categoria' },
        tag_name: { type: 'string', description: 'Nome (ou parte do nome) de uma tag' },
        account_name: { type: 'string', description: 'Nome (ou parte do nome) de uma conta bancária' },
        credit_card_name: { type: 'string', description: 'Nome (ou parte do nome) de um cartão de crédito' },
        merchant_search: { type: 'string', description: 'Busca por texto no nome do estabelecimento/descrição' },
        done: { type: 'boolean', description: 'true = só confirmadas, false = só pendentes' },
      },
      required: [],
    },
  },
}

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
    const question = body.question?.toString()
    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    }
    if (!question) {
      return jsonResponse({ error: 'question é obrigatório' }, 400)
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

    const today = new Date().toISOString().split('T')[0]

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Busca NL',
      },
      body: JSON.stringify({
        models: SEARCH_NL_MODELS,
        messages: [
          { role: 'system', content: `Hoje é ${today}. Extraia filtros de busca de transações financeiras a partir da pergunta do usuário, usando a tool extract_filters. Datas relativas ("mês passado", "últimos 3 meses") devem ser convertidas pra start_date/end_date absolutos com base em hoje.` },
          { role: 'user', content: question },
        ],
        tools: [EXTRACT_FILTERS_TOOL],
        tool_choice: { type: 'function', function: { name: 'extract_filters' } },
        temperature: 0,
        usage: { include: true },
      }),
    })

    if (!response.ok) {
      console.error(`Erro OpenRouter busca NL (${response.status}):`, await response.text())
      return jsonResponse({ filters: { categoryIds: [], tagIds: [] }, note: 'Erro ao processar a busca.' })
    }

    const data = await response.json()

    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
        workspaceId,
        source: 'search-transactions-nl',
        ...usage,
      })
    }

    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0]
    if (!toolCall?.function?.arguments) {
      return jsonResponse({ filters: { categoryIds: [], tagIds: [] }, note: 'Não consegui identificar filtros nessa busca.' })
    }

    let args: Record<string, unknown> = {}
    try {
      args = JSON.parse(toolCall.function.arguments)
    } catch {
      return jsonResponse({ filters: { categoryIds: [], tagIds: [] }, note: 'Não consegui identificar filtros nessa busca.' })
    }

    const filters = await resolveNlFilters(supabaseClient, workspaceId, args)
    return jsonResponse({ filters, note: filters.note })
  } catch (err) {
    console.error('Erro em search-transactions-nl:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
