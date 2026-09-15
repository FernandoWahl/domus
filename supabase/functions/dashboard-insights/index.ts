import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey, logAIUsage, extractUsage } from '../_shared/openrouter.ts'

// Insights do Dashboard — sem cron, sem calendário. A cada "list", detecta
// fatos novos (SQL puro, function detect_dashboard_insight_candidates) e só
// aí gasta uma chamada de IA pra reescrever o fato num tom mais natural.
// Se não tem fato novo, não chama IA nenhuma — frequência é 100% orgânica.
//
// Segurança: mesmo padrão do import-transactions (service role +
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

interface Candidate {
  fingerprint: string
  kind: string
  insight_text_hint: string
  metrics: Record<string, unknown>
}

// Free primeiro, fallback pago só se o free falhar (rate-limit do pool
// compartilhado, provider fora do ar etc) — campo "models" da OpenRouter,
// tentado em ordem até um responder.
// nex-agi/nex-n2.5-mini:free tirado (14/09/2026): confirmado em produção
// devolvendo response 200 com content vazio — ver ai-categorize.ts pro
// detalhe completo (mesmo modelo usado ali, mesmo bug).
const OPENROUTER_MODELS = ['deepseek/deepseek-v4-flash-0731']

// Reescreve os hints (já corretos, calculados em SQL) num tom mais natural.
// A IA NUNCA recalcula número — só reescreve o texto. Falha de rede/API key
// ausente/JSON malformado só faz cair no fallback (hint cru), nunca quebra.
async function rephraseCandidates(candidates: Candidate[], apiKey: string | null, workspaceId: string): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  if (!apiKey || candidates.length === 0) return result

  const prompt = [
    'Você escreve insights financeiros curtos e naturais em português do Brasil, pra um card de dashboard.',
    'Para cada fato abaixo, reescreva o texto de forma mais natural e direta, em 1 frase só, no máximo 160 caracteres.',
    'Regra mais importante: NUNCA mude nenhum número, nome de categoria ou valor — apenas reescreva o texto ao redor.',
    'Não use markdown, não use emoji, não repita o fingerprint na resposta.',
    '',
    ...candidates.map((c) => `${c.fingerprint} => ${c.insight_text_hint}`),
  ].join('\n')

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Domus Dashboard Insights',
      },
      body: JSON.stringify({
        models: OPENROUTER_MODELS,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'insight_rewrites',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                insights: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      fingerprint: { type: 'string' },
                      text: { type: 'string' },
                    },
                    required: ['fingerprint', 'text'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['insights'],
              additionalProperties: false,
            },
          },
        },
        usage: { include: true },
      }),
    })

    if (!response.ok) {
      console.error(`Erro OpenRouter insights (${response.status}):`, await response.text())
      return result
    }

    const data = await response.json()

    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
        workspaceId,
        source: 'dashboard-insights',
        ...usage,
      })
    }

    const content = data.choices?.[0]?.message?.content
    if (!content) return result

    const parsed = JSON.parse(content) as { insights?: { fingerprint: string; text: string }[] }
    for (const item of parsed.insights ?? []) {
      if (item.fingerprint && item.text) result.set(item.fingerprint, item.text)
    }
  } catch (err) {
    console.error('Erro ao chamar rephraseCandidates:', err)
  }

  return result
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
    const action = body.action as string | undefined
    const workspaceId = body.workspaceId as string | undefined

    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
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

    if (action === 'dismiss') {
      const insightId = body.insightId as string | undefined
      if (!insightId) return jsonResponse({ error: 'insightId é obrigatório' }, 400)

      const { error: dismissError } = await supabaseClient
        .from('insights')
        .update({ dismissed_at: new Date().toISOString() })
        .eq('id', insightId)
        .eq('workspace_id', workspaceId)

      if (dismissError) throw dismissError
      return jsonResponse({ success: true })
    }

    if (action === 'list') {
      const { data: candidates, error: rpcError } = await supabaseClient.rpc(
        'detect_dashboard_insight_candidates',
        { p_workspace_id: workspaceId },
      )
      if (rpcError) throw rpcError

      const newCandidates = (candidates ?? []) as Candidate[]

      const openRouterKey = await getWorkspaceOpenRouterKey(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
        workspaceId,
      )

      if (newCandidates.length > 0) {
        const rewrites = await rephraseCandidates(newCandidates, openRouterKey, workspaceId)
        const rows = newCandidates.map((c) => ({
          workspace_id: workspaceId,
          fingerprint: c.fingerprint,
          kind: c.kind,
          text: rewrites.get(c.fingerprint) ?? c.insight_text_hint,
          metrics: c.metrics,
        }))

        // onConflict ignora corrida (duas abas abrindo o dashboard ao mesmo
        // tempo) — o fingerprint já garante que não duplica o mesmo fato.
        const { error: insertError } = await supabaseClient
          .from('insights')
          .upsert(rows, { onConflict: 'workspace_id,fingerprint', ignoreDuplicates: true })
        if (insertError) console.error('Erro ao gravar insights novos:', insertError)
      }

      const { data: insights, error: listError } = await supabaseClient
        .from('insights')
        .select('id, kind, text, metrics, created_at')
        .eq('workspace_id', workspaceId)
        .is('dismissed_at', null)
        .order('created_at', { ascending: false })
        .limit(5)

      if (listError) throw listError
      return jsonResponse({ insights: insights ?? [], openrouterConfigured: !!openRouterKey })
    }

    return jsonResponse({ error: 'action deve ser "list" ou "dismiss"' }, 400)
  } catch (err) {
    console.error('Erro em dashboard-insights:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
