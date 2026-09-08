import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Guarda o Client ID/Secret da Pluggy (Open Finance) de CADA usuário. Nunca
// exposto pro client depois de salvo — client_secret não tem policy de RLS
// nenhuma pra anon/authenticated (ver migration 20260904190000), só essa
// function (service_role) lê/escreve. 'status' devolve no máximo o client_id;
// 'save' valida as chaves direto na Pluggy antes de gravar.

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

    const { action, client_id, client_secret } = await req.json()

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

      return jsonResponse({ success: true, message: 'Credenciais Pluggy salvas com sucesso' })
    }

    if (action === 'delete') {
      const { error } = await supabaseClient
        .from('pluggy_credentials')
        .delete()
        .eq('user_id', user.id)

      if (error) throw error

      return jsonResponse({ success: true, message: 'Credenciais Pluggy removidas' })
    }

    return jsonResponse({ error: 'Ação inválida' }, 400)

  } catch (error) {
    return jsonResponse({ error: error.message }, 500)
  }
})
