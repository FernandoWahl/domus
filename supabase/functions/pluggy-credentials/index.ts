import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { pluggyGate } from '../_shared/pluggy-flag.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Guarda o Client ID/Secret da Pluggy (Open Finance) de CADA usuário. Nunca
// exposto pro client depois de salvo — client_secret não tem policy de RLS
// nenhuma pra anon/authenticated (ver migration 20260904190000), só essa
// function (service_role) lê/escreve. 'status' devolve no máximo o client_id;
// 'save' valida as chaves direto na Pluggy antes de gravar.
//
// Webhook (Open Finance v2): ao salvar, registra na aplicação Pluggy da
// pessoa um webhook "all" apontando pra pluggy-webhook, com um token secreto
// no header x-domus-webhook-token (o banco guarda só o sha256). 'webhook'
// tenta registrar de novo; 'delete' remove o webhook junto com as chaves.
// Pluggy só aceita URL https — em dev local fica registrado o motivo em
// webhook_error (PLUGGY_WEBHOOK_URL sobrescreve a URL, ex.: túnel).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  })

const PLUGGY_API = 'https://api.pluggy.ai'

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function apiKeyFor(clientId: string, clientSecret: string): Promise<string | null> {
  const res = await fetch(`${PLUGGY_API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret })
  })
  if (!res.ok) return null
  return (await res.json()).apiKey ?? null
}

async function deleteWebhook(apiKey: string, webhookId: string | null) {
  if (!webhookId) return
  await fetch(`${PLUGGY_API}/webhooks/${encodeURIComponent(webhookId)}`, {
    method: 'DELETE',
    headers: { 'X-API-KEY': apiKey }
  }).catch((err) => console.error('Falha ao remover webhook antigo na Pluggy:', err))
}

// Registra (ou re-registra) o webhook e grava id + hash do token + erro.
// deno-lint-ignore no-explicit-any
async function registerWebhook(supabase: any, userId: string, apiKey: string, previousId: string | null) {
  const url = Deno.env.get('PLUGGY_WEBHOOK_URL') ?? `${Deno.env.get('SUPABASE_URL') ?? ''}/functions/v1/pluggy-webhook`
  let webhookId: string | null = null
  let tokenHash: string | null = null
  let webhookError: string | null = null

  if (!url.startsWith('https://')) {
    webhookError = 'A Pluggy só aceita webhook em endereço https (funciona em produção).'
  } else {
    await deleteWebhook(apiKey, previousId)
    const token = randomToken()
    const res = await fetch(`${PLUGGY_API}/webhooks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': apiKey },
      body: JSON.stringify({ url, event: 'all', headers: { 'x-domus-webhook-token': token } })
    })
    if (res.ok) {
      webhookId = (await res.json()).id ?? null
      tokenHash = await sha256Hex(token)
    } else {
      const body = await res.json().catch(() => ({}))
      webhookError = `A Pluggy recusou o webhook: ${body.message ?? res.status}`
    }
  }

  const { error } = await supabase.from('pluggy_credentials').update({
    webhook_id: webhookId,
    webhook_token_hash: tokenHash,
    webhook_error: webhookError,
  }).eq('user_id', userId)
  if (error) throw error
  return { registered: !!webhookId, error: webhookError }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const { action, client_id, client_secret, workspaceId } = await req.json()

    // Tudo menos 'delete' (limpeza) exige um espaço com Open Finance liberado.
    if (action !== 'delete') {
      const blocked = await pluggyGate(supabaseClient, user.id, workspaceId)
      if (blocked) return jsonResponse(blocked.body, blocked.status)
    }

    if (action === 'status') {
      const { data } = await supabaseClient
        .from('pluggy_credentials')
        .select('client_id, updated_at')
        .eq('user_id', user.id)
        .single()

      return jsonResponse({
        configured: !!data,
        client_id: data?.client_id ?? null,
        updated_at: data?.updated_at ?? null
      })
    }

    if (action === 'save') {
      if (!client_id?.trim() || !client_secret?.trim()) {
        return jsonResponse({ error: 'Client ID e Client Secret são obrigatórios' }, 400)
      }

      // Valida as chaves direto na Pluggy antes de gravar — evita salvar chave
      // errada sem o usuário saber até tentar conectar um banco de verdade.
      const authResponse = await fetch('https://api.pluggy.ai/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: client_id.trim(), clientSecret: client_secret.trim() })
      })

      if (!authResponse.ok) {
        return jsonResponse({
          error: 'Client ID ou Client Secret inválidos. Confira se copiou certo do Dashboard da Pluggy.'
        }, 400)
      }

      const { error } = await supabaseClient
        .from('pluggy_credentials')
        .upsert({
          user_id: user.id,
          client_id: client_id.trim(),
          client_secret: client_secret.trim(),
          updated_at: new Date().toISOString()
        })

      if (error) throw error

      const { data: saved } = await supabaseClient
        .from('pluggy_credentials').select('webhook_id').eq('user_id', user.id).single()
      const { apiKey } = await authResponse.json()
      const webhook = await registerWebhook(supabaseClient, user.id, apiKey, saved?.webhook_id ?? null)

      return jsonResponse({ success: true, message: 'Credenciais Pluggy salvas com sucesso', webhook })
    }

    if (action === 'webhook') {
      const { data: creds } = await supabaseClient
        .from('pluggy_credentials')
        .select('client_id, client_secret, webhook_id')
        .eq('user_id', user.id)
        .maybeSingle()
      if (!creds) return jsonResponse({ error: 'Configure suas credenciais Pluggy primeiro' }, 400)
      const apiKey = await apiKeyFor(creds.client_id, creds.client_secret)
      if (!apiKey) return jsonResponse({ error: 'Não foi possível autenticar na Pluggy' }, 502)
      const webhook = await registerWebhook(supabaseClient, user.id, apiKey, creds.webhook_id)
      return jsonResponse({ success: true, webhook })
    }

    if (action === 'delete') {
      const { data: creds } = await supabaseClient
        .from('pluggy_credentials')
        .select('client_id, client_secret, webhook_id')
        .eq('user_id', user.id)
        .maybeSingle()
      if (creds?.webhook_id) {
        const apiKey = await apiKeyFor(creds.client_id, creds.client_secret)
        if (apiKey) await deleteWebhook(apiKey, creds.webhook_id)
      }

      const { error } = await supabaseClient
        .from('pluggy_credentials')
        .delete()
        .eq('user_id', user.id)

      if (error) throw error

      return jsonResponse({ success: true, message: 'Credenciais Pluggy removidas' })
    }

    return jsonResponse({ error: 'Ação inválida' }, 400)

  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : 'Erro interno' }, 500)
  }
})
