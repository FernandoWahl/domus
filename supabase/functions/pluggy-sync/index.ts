import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { PluggyError, fetchItem, pluggyApiKey, requestItemUpdate, syncItemToFeed } from '../_shared/pluggy.ts'
import { canWriteFinance, isOwnerRole, VIEWER_DENIED } from '../_shared/cato-roles.ts'
import { isPluggyEnabled, PLUGGY_DISABLED } from '../_shared/pluggy-flag.ts'

// "Buscar agora" / primeira conexão de um banco (Open Finance v2).
//
// Não grava lançamentos: atualiza a conexão e as contas do banco
// (pluggy_items / pluggy_accounts) e coloca as transações das contas ligadas
// em bank_feed_entries (Lançamentos › A conferir). Conta nova do banco entra
// desligada, sem vínculo — a pessoa escolhe em Configurações › Open Finance.
// Idempotente: pluggy_transaction_id é único no registro intermediário.
//
// `refresh: true` (botão "Buscar no banco agora") também pede à Pluggy que vá
// ao banco (PATCH /items/{id}); o que for novo chega depois pelo pluggy-webhook.
// Sem isso só lia o que a Pluggy já tinha guardado da última coleta dela.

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
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const body = await req.json().catch(() => ({}))
    const pluggyItemId: string | undefined = body.itemId
    if (!pluggyItemId) {
      return jsonResponse({ error: 'itemId é obrigatório' }, 400)
    }

    // Conexão já existente manda no espaço; na primeira vez vem do body.
    const { data: existingItem } = await supabase
      .from('pluggy_items')
      .select('id, workspace_id, user_id')
      .eq('pluggy_item_id', pluggyItemId)
      .maybeSingle()

    const workspaceId: string | undefined = existingItem?.workspace_id ?? body.workspaceId
    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório na primeira sincronização' }, 400)
    }

    const { data: membership } = await supabase
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }
    if (!canWriteFinance(membership.role)) {
      return jsonResponse({ error: VIEWER_DENIED }, 403)
    }
    // Open Finance desligado para este espaço (app_feature_flags): nada de credencial nem Pluggy.
    if (!(await isPluggyEnabled(supabase, workspaceId))) {
      return jsonResponse({ ...PLUGGY_DISABLED }, 403)
    }

    // A conexão é lida com as chaves de quem conectou (cada pessoa tem a sua
    // aplicação Pluggy). Outro membro do espaço pode pedir "Buscar agora".
    const ownerId: string = existingItem?.user_id ?? user.id
    const { data: credentials } = await supabase
      .from('pluggy_credentials')
      .select('client_id, client_secret')
      .eq('user_id', ownerId)
      .maybeSingle()
    if (!credentials) {
      return jsonResponse({ error: 'Configure suas credenciais Pluggy antes de sincronizar' }, 400)
    }

    const apiKey = await pluggyApiKey(credentials)
    const item = await fetchItem(pluggyItemId, apiKey)

    const { data: itemRow, error: upsertItemError } = await supabase
      .from('pluggy_items')
      .upsert({
        pluggy_item_id: pluggyItemId,
        workspace_id: workspaceId,
        user_id: ownerId,
        connector_name: item?.connector?.name ?? null,
        connector_image_url: item?.connector?.imageUrl ?? null,
        status: item?.status ?? 'UPDATED',
        last_synced_at: new Date().toISOString()
      }, { onConflict: 'pluggy_item_id' })
      .select('id, workspace_id, pluggy_item_id')
      .single()
    if (upsertItemError || !itemRow) {
      return jsonResponse({ error: 'Não foi possível salvar a conexão' }, 500)
    }

    const refreshRequested = body.refresh === true && existingItem
      ? await requestItemUpdate(pluggyItemId, apiKey)
      : false

    const result = await syncItemToFeed(supabase, itemRow, apiKey)

    return jsonResponse({
      success: true,
      itemId: pluggyItemId,
      connectorName: item?.connector?.name ?? null,
      refreshRequested,
      ...result,
    })
  } catch (error) {
    if (error instanceof PluggyError) {
      return jsonResponse({ error: error.message }, 502)
    }
    console.error('pluggy-sync:', error)
    return jsonResponse({ error: error instanceof Error ? error.message : 'Erro interno' }, 500)
  }
})
