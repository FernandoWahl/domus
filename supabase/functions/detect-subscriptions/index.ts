import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { buildCategoryHints, resolveCategory, type Category } from '../_shared/ai-categorize.ts'
import { suggestNaming, type SubscriptionCandidate } from '../_shared/subscription-detection.ts'

// Detecção de assinaturas (tela Assinaturas → "Detectar assinaturas").
// Padrão recorrente 100% SQL (RPC detect_subscription_candidates); IA
// opcional sugere nome amigável e categoria. A categoria mais usada nas
// próprias cobranças tem prioridade sobre a da IA. Sem chave de IA funciona
// igual, com a descrição do extrato como nome.
//
// Aceitar/ignorar é feito direto pelo front (RPC accept_subscription_candidate
// e tabela subscription_candidate_dismissals, ambas sob RLS).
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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const body = await req.json().catch(() => ({}))
    const workspaceId = body.workspaceId?.toString()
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

    const { data, error: rpcError } = await supabaseClient.rpc('detect_subscription_candidates', {
      p_workspace_id: workspaceId,
    })
    if (rpcError) throw rpcError
    const candidates = (data ?? []) as SubscriptionCandidate[]

    const { data: categories } = await supabaseClient
      .from('categories_resolved')
      .select('id, name, type, ai_instructions, system_key')
      .eq('workspace_id', workspaceId).eq('is_hidden', false)

    const ai = await getWorkspaceAi(workspaceId)
    const naming = await suggestNaming(candidates, buildCategoryHints(categories ?? []), ai)

    return jsonResponse({
      aiConfigured: ai.configured('classification'),
      candidates: candidates.map((c, i) => {
        const suggested = naming.get(i)
        const aiCategory = !c.category_id && suggested?.category
          ? resolveCategory(suggested.category, 'expense', (categories ?? []) as Category[]).category
          : null
        return {
          ...c,
          suggested_name: suggested?.name || c.sample_name,
          suggested_category_id: c.category_id ?? aiCategory?.id ?? null,
        }
      }),
    })
  } catch (err) {
    console.error('Erro em detect-subscriptions:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
