import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { aiChat, getWorkspaceAi, type WorkspaceAi } from '../_shared/ai-client.ts'

// "Comentário do Cato" no detalhe da transação. Gerado 1x, na primeira vez que
// o detalhe é aberto, e guardado em transactions.cato_comment — reabrir não
// gasta IA de novo (só com force: true, botão "Gerar de novo").
//
// Os números vêm prontos do SQL (get_transaction_insight_context → hint); a IA
// só reescreve o texto num tom natural. Sem chave de IA ou com falha, grava o
// hint cru — nunca inventa número.
//
// Segurança: mesmo padrão do dashboard-insights (service role +
// auth.getUser(token) + checagem manual de workspace_members).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

// Modelos: tarefa 'short_text' do _shared/ai-client.ts.

async function rephrase(hint: string, ai: WorkspaceAi): Promise<string | null> {
  const prompt = [
    'Você é o Cato, assistente financeiro do app Domus. Reescreva a análise abaixo sobre UMA transação',
    'em português do Brasil, tom direto e amigável, no máximo 2 frases curtas (até 220 caracteres).',
    'Regra mais importante: NUNCA mude nenhum número, valor, porcentagem ou nome — só reescreva o texto ao redor.',
    'Não use markdown nem emoji. Responda só com o texto final.',
    '',
    hint,
  ].join('\n')

  try {
    const aiResult = await aiChat(ai, 'short_text', {
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens: 160,
    }, { source: 'transaction-insight', title: 'Domus Transaction Insight' })
    const response = { ok: aiResult.ok, status: aiResult.ok ? 200 : aiResult.status, text: async () => (aiResult.ok ? '' : aiResult.error) }
    if (!response.ok) {
      console.error(`Erro OpenRouter transaction-insight (${response.status}):`, await response.text())
      return null
    }
    const data = (aiResult.ok ? aiResult.data : null)
    const text = (data.choices?.[0]?.message?.content ?? '').trim()
    return text || null
  } catch (err) {
    console.error('Erro ao reescrever análise da transação:', err)
    return null
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabaseClient = createClient(supabaseUrl, serviceRoleKey)

    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const body = await req.json().catch(() => ({}))
    const transactionId = body.transactionId as string | undefined
    const force = body.force === true
    if (!transactionId) {
      return jsonResponse({ error: 'transactionId é obrigatório' }, 400)
    }

    const { data: tx, error: txError } = await supabaseClient
      .from('transactions')
      .select('id, workspace_id, cato_comment, cato_comment_at')
      .eq('id', transactionId)
      .maybeSingle()
    if (txError) throw txError
    if (!tx) return jsonResponse({ error: 'Transação não encontrada' }, 404)

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', tx.workspace_id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    // Já gerado: devolve o guardado, sem gastar IA.
    if (tx.cato_comment && !force) {
      return jsonResponse({ comment: tx.cato_comment, generatedAt: tx.cato_comment_at, cached: true })
    }

    const ai = await getWorkspaceAi(tx.workspace_id)
    if (!ai.configured('short_text')) {
      // Sem chave: não grava nada (o hint cru apareceria como "comentário do
      // Cato" sem ser dele) — o front mostra o aviso de configurar a chave.
      return jsonResponse({ comment: null, openrouterConfigured: false })
    }

    const { data: context, error: ctxError } = await supabaseClient.rpc('get_transaction_insight_context', {
      p_transaction_id: transactionId,
    })
    if (ctxError) throw ctxError
    const hint = (context as { hint?: string } | null)?.hint ?? ''
    if (!hint) return jsonResponse({ comment: null, openrouterConfigured: true })

    const comment = (await rephrase(hint, ai)) ?? hint
    const generatedAt = new Date().toISOString()

    const { error: saveError } = await supabaseClient
      .from('transactions')
      .update({ cato_comment: comment, cato_comment_at: generatedAt })
      .eq('id', transactionId)
    if (saveError) throw saveError

    return jsonResponse({ comment, generatedAt, cached: false, openrouterConfigured: true })
  } catch (err) {
    console.error('Erro em transaction-insight:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
