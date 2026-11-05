import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Primeiro módulo _shared/ do projeto — mecanismo central pra qualquer edge
// function de IA (atual ou futura) resolver a chave OpenRouter do workspace
// e logar o custo real da chamada. Nada aqui é chamado pelo browser: as
// chaves precisam de SUPABASE_SERVICE_ROLE_KEY (bypassa RLS de propósito,
// mesmo padrão do openrouter-credentials).

// Busca a chave OpenRouter guardada pro workspace. A chave em si vive
// criptografada no Supabase Vault (vault.secrets) — openrouter_credentials
// só guarda a referência (secret_id). PostgREST não expõe o schema "vault",
// então a leitura passa pela RPC pública public.vault_read_secret (security
// definer, EXECUTE restrito a service_role — ver migration
// 20260909020000_add_openrouter_credentials.sql).
export async function getWorkspaceOpenRouterKey(
  supabaseUrl: string,
  serviceRoleKey: string,
  workspaceId: string,
): Promise<string | null> {
  const supabase = createClient(supabaseUrl, serviceRoleKey)

  const { data: cred } = await supabase
    .from('openrouter_credentials')
    .select('secret_id')
    .eq('workspace_id', workspaceId)
    .maybeSingle()

  if (!cred?.secret_id) return null

  const { data: secret, error } = await supabase.rpc('vault_read_secret', { p_secret_id: cred.secret_id })
  if (error || !secret) return null
  return secret as string
}

interface LogAIUsageParams {
  workspaceId: string
  source: string
  model?: string
  promptTokens?: number
  completionTokens?: number
  cachedTokens?: number
  costUsd: number
  // 'openrouter' (padrão) | '9router' — ver _shared/ai-client.ts
  provider?: string
}

// Registra 1 linha de uso/custo real. Fire-and-forget por design: uma
// falha aqui nunca pode derrubar a feature de IA que a chamou.
export async function logAIUsage(
  supabaseUrl: string,
  serviceRoleKey: string,
  params: LogAIUsageParams,
): Promise<void> {
  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey)
    await supabase.from('ai_usage_log').insert({
      workspace_id: params.workspaceId,
      source: params.source,
      model: params.model ?? null,
      prompt_tokens: params.promptTokens ?? null,
      completion_tokens: params.completionTokens ?? null,
      cached_tokens: params.cachedTokens ?? null,
      cost_usd: params.costUsd,
      provider: params.provider ?? 'openrouter',
    })
  } catch (err) {
    console.error('Erro ao gravar ai_usage_log:', err)
  }
}

export const OPENROUTER_NOT_CONFIGURED_ERROR = 'openrouter_not_configured'

// Resposta padrão pra "workspace sem chave configurada" — mesmo formato que
// toda edge function já usa (JSON + corsHeaders), funciona tanto no estilo
// inline do chat/index.ts quanto no jsonResponse() de outras functions.
export function notConfiguredResponse(corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify({ error: OPENROUTER_NOT_CONFIGURED_ERROR }), {
    status: 422,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

// Extrai tokens/custo de uma resposta da OpenRouter chamada com
// usage:{include:true} no body. Retorna null se o campo não vier (modelo/
// provider que não suporta usage accounting) — nesse caso o call site loga
// custo 0 em vez de travar.
export function extractUsage(data: {
  model?: string
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    cost?: number
    prompt_tokens_details?: { cached_tokens?: number }
  }
}) {
  if (!data?.usage) return null
  return {
    model: data.model,
    promptTokens: data.usage.prompt_tokens,
    completionTokens: data.usage.completion_tokens,
    cachedTokens: data.usage.prompt_tokens_details?.cached_tokens ?? 0,
    costUsd: data.usage.cost ?? 0,
  }
}
