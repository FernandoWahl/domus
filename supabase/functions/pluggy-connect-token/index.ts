import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Gera o Connect Token que o frontend usa pra abrir o widget Pluggy Connect.
// Fluxo: pega client_id/client_secret já validados do usuário (pluggy_credentials,
// só acessível via service_role), autentica na Pluggy (POST /auth) pra conseguir
// uma apiKey de servidor, e troca isso por um accessToken de curta duração
// (POST /connect_token) — esse sim é seguro de expor no client, dá acesso só
// ao Item sendo conectado.
//
// Passa itemId no body pra reconectar/atualizar uma conexão existente (modo
// "update" da Pluggy) em vez de criar uma nova — usado quando o status vira
// LOGIN_ERROR e o usuário precisa reautenticar no banco.
//
// webhookUrl aponta pra pluggy-webhook mesmo essa function ainda sendo só um
// esqueleto (Fase 2 usa botão manual "Sincronizar agora"; o webhook passa a
// valer quando o projeto for exposto publicamente, sem mudar nada aqui).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  })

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

    const { itemId } = await req.json().catch(() => ({}))

    const { data: credentials, error: credentialsError } = await supabaseClient
      .from('pluggy_credentials')
      .select('client_id, client_secret')
      .eq('user_id', user.id)
      .single()

    if (credentialsError || !credentials) {
      return jsonResponse({ error: 'Configure suas credenciais Pluggy antes de conectar um banco' }, 400)
    }

    const authResponse = await fetch('https://api.pluggy.ai/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: credentials.client_id,
        clientSecret: credentials.client_secret
      })
    })

    if (!authResponse.ok) {
      return jsonResponse({
        error: 'Não foi possível autenticar na Pluggy. Confira suas credenciais em Open Finance.'
      }, 502)
    }

    const { apiKey } = await authResponse.json()

    // Pluggy exige webhookUrl https (rejeita com 400 se não for) — em dev local
    // o SUPABASE_URL é http://127.0.0.1, então não dá pra mandar webhook (é
    // exatamente a limitação prevista no plano: local usa botão manual
    // "Sincronizar agora", webhook real só entra quando o projeto for exposto
    // com https). Omitir o campo em vez de mandar uma URL inválida.
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const webhookUrl = supabaseUrl.startsWith('https://')
      ? `${supabaseUrl}/functions/v1/pluggy-webhook`
      : undefined

    const connectTokenResponse = await fetch('https://api.pluggy.ai/connect_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey
      },
      body: JSON.stringify({
        ...(itemId ? { itemId } : {}),
        options: {
          clientUserId: user.id,
          ...(webhookUrl ? { webhookUrl } : {}),
          avoidDuplicates: true
        }
      })
    })

    if (!connectTokenResponse.ok) {
      const errorBody = await connectTokenResponse.json().catch(() => ({}))
      return jsonResponse({
        error: errorBody.message || 'Não foi possível gerar o token de conexão com a Pluggy.'
      }, 502)
    }

    const { accessToken } = await connectTokenResponse.json()

    return jsonResponse({ accessToken })

  } catch (error) {
    return jsonResponse({ error: error.message }, 500)
  }
})
