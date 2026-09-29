import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { canWriteFinance, isOwnerRole, VIEWER_DENIED } from '../_shared/cato-roles.ts'

// Desconecta um banco (Item Pluggy): apaga o Item na Pluggy de verdade
// (DELETE /items) e desvincula localmente. NÃO apaga accounts/credit_cards/
// transactions já sincronizados — só remove o vínculo (pluggy_item_id/
// pluggy_account_id/snapshot ficam null), a conta/cartão continua existindo
// como se tivesse sido criado manualmente, com todo o histórico intacto. Se
// o usuário quiser apagar de fato, já existe o fluxo normal de excluir
// conta/cartão (com o fix de cascade em subscriptions).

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
    if (!itemId) {
      return jsonResponse({ error: 'itemId é obrigatório' }, 400)
    }

    const { data: pluggyItem, error: itemFetchError } = await supabaseClient
      .from('pluggy_items')
      .select('id, pluggy_item_id, workspace_id')
      .eq('id', itemId)
      .maybeSingle()

    if (itemFetchError || !pluggyItem) {
      return jsonResponse({ error: 'Conexão não encontrada' }, 404)
    }

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', pluggyItem.workspace_id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    if (!isOwnerRole(membership.role)) {

      return jsonResponse({ error: 'Só o proprietário do espaço mexe na conexão com o banco.' }, 403)

    }

    const { data: credentials } = await supabaseClient
      .from('pluggy_credentials')
      .select('client_id, client_secret')
      .eq('user_id', user.id)
      .single()

    if (credentials) {
      const authResponse = await fetch('https://api.pluggy.ai/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: credentials.client_id, clientSecret: credentials.client_secret })
      })
      if (authResponse.ok) {
        const { apiKey } = await authResponse.json()
        // Best-effort: se o item já não existir mais na Pluggy (ex: já foi
        // desconectado por lá), não bloqueia a limpeza local por causa disso.
        await fetch(`https://api.pluggy.ai/items/${pluggyItem.pluggy_item_id}`, {
          method: 'DELETE',
          headers: { 'X-API-KEY': apiKey }
        }).catch((err) => console.error('Falha ao desconectar item na Pluggy (seguindo com limpeza local):', err))
      }
    }

    await supabaseClient.from('accounts').update({
      pluggy_item_id: null,
      pluggy_account_id: null,
      pluggy_synced_balance: null,
      pluggy_last_synced_at: null
    }).eq('pluggy_item_id', pluggyItem.id)

    await supabaseClient.from('credit_cards').update({
      pluggy_item_id: null,
      pluggy_account_id: null,
      pluggy_synced_balance: null,
      pluggy_available_credit_limit: null,
      pluggy_balance_close_date: null,
      pluggy_balance_due_date: null,
      pluggy_last_synced_at: null
    }).eq('pluggy_item_id', pluggyItem.id)

    await supabaseClient.from('pluggy_items').delete().eq('id', pluggyItem.id)

    return jsonResponse({ success: true })

  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : String(error) }, 500)
  }
})
