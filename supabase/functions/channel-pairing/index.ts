import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Gera/lista/remove o vínculo chat_id (Telegram) <-> workspace. O vínculo em
// si (channel_links) só é criado pelo telegram-webhook, quando o usuário
// manda "/start <código>" pro bot — essa function só cuida do código de
// pareamento (channel_pairing_codes) e da listagem/remoção do vínculo já
// feito. Mesmo padrão de auth das outras credential functions
// (openrouter-credentials/pluggy-credentials): client SERVICE_ROLE_KEY +
// auth.getUser(token) + checagem manual de workspace_members (RLS das 2
// tabelas é deny-all, ninguém acessa direto).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const PAIRING_CODE_TTL_MS = 10 * 60 * 1000

const generateCode = (): string => String(Math.floor(100000 + Math.random() * 900000))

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

    const { action, workspaceId, linkId, enabled } = await req.json()
    const channel = 'telegram'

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

    if (action === 'generate') {
      // Invalida qualquer código anterior ainda não usado desse usuário —
      // evita acumular códigos válidos simultâneos pro mesmo par
      // workspace/usuário (só o mais recente deve funcionar).
      await supabaseClient
        .from('channel_pairing_codes')
        .update({ used_at: new Date().toISOString() })
        .eq('workspace_id', workspaceId)
        .eq('user_id', user.id)
        .eq('channel', channel)
        .is('used_at', null)

      const code = generateCode()
      const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString()

      const { error } = await supabaseClient.from('channel_pairing_codes').insert({
        workspace_id: workspaceId, user_id: user.id, channel, code, expires_at: expiresAt,
      })
      if (error) throw error

      const botUsername = Deno.env.get('TELEGRAM_BOT_USERNAME') ?? null
      return jsonResponse({
        code,
        expires_at: expiresAt,
        deep_link: botUsername ? `https://t.me/${botUsername}?start=${code}` : null,
      })
    }

    if (action === 'list') {
      const { data: links } = await supabaseClient
        .from('channel_links')
        .select('id, channel, external_id, linked_at, user_id, display_name, notify_enabled, chat_type, chat_title')
        .eq('workspace_id', workspaceId)
        .eq('channel', channel)
        .order('linked_at', { ascending: false })

      return jsonResponse({ links: links || [] })
    }

    if (action === 'set_notify_enabled') {
      if (!linkId) return jsonResponse({ error: 'linkId é obrigatório' }, 400)

      const { data: link } = await supabaseClient
        .from('channel_links')
        .select('id, user_id, workspace_id')
        .eq('id', linkId)
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      if (!link) return jsonResponse({ error: 'Vínculo não encontrado' }, 404)

      // Mesma regra do unlink — só quem vinculou ou owner/admin mexe nisso.
      if (link.user_id !== user.id && !['owner', 'admin'].includes(membership.role)) {
        return jsonResponse({ error: 'Sem permissão pra alterar esse vínculo' }, 403)
      }

      const { error } = await supabaseClient.from('channel_links').update({ notify_enabled: !!enabled }).eq('id', linkId)
      if (error) throw error

      return jsonResponse({ success: true })
    }

    if (action === 'unlink') {
      if (!linkId) return jsonResponse({ error: 'linkId é obrigatório' }, 400)

      const { data: link } = await supabaseClient
        .from('channel_links')
        .select('id, user_id, workspace_id')
        .eq('id', linkId)
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      if (!link) return jsonResponse({ error: 'Vínculo não encontrado' }, 404)

      // Só quem vinculou ou owner/admin do workspace pode desvincular.
      if (link.user_id !== user.id && !['owner', 'admin'].includes(membership.role)) {
        return jsonResponse({ error: 'Sem permissão pra desvincular esse chat' }, 403)
      }

      const { error } = await supabaseClient.from('channel_links').delete().eq('id', linkId)
      if (error) throw error

      return jsonResponse({ success: true })
    }

    return jsonResponse({ error: 'action deve ser "generate", "list", "unlink" ou "set_notify_enabled"' }, 400)
  } catch (err) {
    console.error('Erro em channel-pairing:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
