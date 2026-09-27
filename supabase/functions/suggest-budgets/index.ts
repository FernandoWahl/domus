import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { rephraseReasons, type BudgetSuggestion } from '../_shared/budget-suggestions.ts'

// Sugestão de orçamento por categoria (tela Orçamentos → "Sugerir
// orçamentos"). Cálculo 100% SQL (RPC suggest_budgets, últimos 6 meses
// completos); IA opcional só reescreve o motivo. Sem chave de IA funciona
// igual, com o texto fixo do SQL — não bloqueia.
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

const HISTORY_MONTHS = 6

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

    const { data, error: rpcError } = await supabaseClient.rpc('suggest_budgets', {
      p_workspace_id: workspaceId,
      p_months: HISTORY_MONTHS,
    })
    if (rpcError) throw rpcError

    const suggestions = (data ?? []) as BudgetSuggestion[]
    const ai = await getWorkspaceAi(workspaceId)
    const reasons = await rephraseReasons(suggestions, ai)

    return jsonResponse({
      months: HISTORY_MONTHS,
      aiConfigured: ai.configured('classification'),
      suggestions: suggestions.map((s) => ({ ...s, reason: reasons.get(s.category_id) ?? s.reason_hint })),
    })
  } catch (err) {
    console.error('Erro em suggest-budgets:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
