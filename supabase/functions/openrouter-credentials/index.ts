import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Chave OpenRouter por workspace — mesmo padrão do pluggy-credentials, mas
// escopo de workspace (não de usuário) e valor guardado no Vault, não em
// texto puro (ver migration 20260909020000_add_openrouter_credentials.sql).
// 'status' nunca devolve a chave, nem parcial. 'save' valida contra
// GET /api/v1/key da OpenRouter antes de gravar. 'save'/'delete' exigem
// owner/admin do workspace — 'status' só exige ser membro.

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

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const { action, workspaceId, apiKey } = await req.json()

    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
    }

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    if (action === 'status') {
      const { data } = await supabaseClient
        .from('openrouter_credentials')
        .select('updated_at')
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      return jsonResponse({ configured: !!data, updated_at: data?.updated_at ?? null })
    }

    // save/delete: mais sensível que só ver status (chave billável,
    // compartilhada por todo o workspace) — restrito a owner/admin, mesma
    // checagem usada em manage-members/index.ts.
    if (action === 'save' || action === 'delete') {
      if (!['owner', 'admin'].includes(membership.role)) {
        return jsonResponse({ error: 'Só owner ou admin do workspace pode alterar a chave de IA' }, 403)
      }
    }

    if (action === 'save') {
      if (!apiKey?.trim()) {
        return jsonResponse({ error: 'Chave de API é obrigatória' }, 400)
      }
      const trimmedKey = apiKey.trim()

      // Valida contra a própria OpenRouter antes de gravar — evita salvar
      // chave errada sem o usuário saber até a primeira tentativa de uso.
      const validateResponse = await fetch('https://openrouter.ai/api/v1/key', {
        headers: { Authorization: `Bearer ${trimmedKey}` },
      })
      if (!validateResponse.ok) {
        return jsonResponse({ error: 'Chave inválida. Confira se copiou certo do OpenRouter.' }, 400)
      }

      const { data: existing } = await supabaseClient
        .from('openrouter_credentials')
        .select('secret_id')
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      let secretId: string
      if (existing?.secret_id) {
        const { error: updateError } = await supabaseClient.rpc('vault_update_secret', {
          p_secret_id: existing.secret_id,
          p_secret: trimmedKey,
        })
        if (updateError) throw updateError
        secretId = existing.secret_id
      } else {
        const { data: newSecretId, error: createError } = await supabaseClient.rpc('vault_write_secret', {
          p_secret: trimmedKey,
          p_name: `openrouter:${workspaceId}`,
        })
        if (createError) throw createError
        secretId = newSecretId as string
      }

      const { error: upsertError } = await supabaseClient
        .from('openrouter_credentials')
        .upsert({ workspace_id: workspaceId, secret_id: secretId, updated_at: new Date().toISOString() })
      if (upsertError) throw upsertError

      return jsonResponse({ success: true, message: 'Chave de IA salva com sucesso' })
    }

    if (action === 'delete') {
      const { data: existing } = await supabaseClient
        .from('openrouter_credentials')
        .select('secret_id')
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      if (existing?.secret_id) {
        await supabaseClient.rpc('vault_delete_secret', { p_secret_id: existing.secret_id })
      }

      const { error } = await supabaseClient
        .from('openrouter_credentials')
        .delete()
        .eq('workspace_id', workspaceId)
      if (error) throw error

      return jsonResponse({ success: true, message: 'Chave de IA removida' })
    }

    return jsonResponse({ error: 'action deve ser "status", "save" ou "delete"' }, 400)
  } catch (err) {
    console.error('Erro em openrouter-credentials:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
