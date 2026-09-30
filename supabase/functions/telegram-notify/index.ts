import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { resolveRecipients } from "../_shared/notification-recipients.ts"

// Database Webhook (chamado pelo trigger trigger_notify_telegram() via
// pg_net, não por usuário logado) — encaminha notificação nova (fatura,
// orçamento, assinatura, estoque etc — a mesma tabela que alimenta o sino do
// app) pro(s) chat_id do Telegram vinculado ao workspace. Mesmo padrão de
// segurança do embed-data: sem JWT de usuário, autentica por secret
// compartilhado (TELEGRAM_NOTIFY_WEBHOOK_SECRET), setado 1x no vault (ver
// migration 20260912010000_add_telegram_notifications.sql).

const SEVERITY_EMOJI: Record<string, string> = {
  info: 'ℹ️', warning: '🟡', critical: '🔴', success: '✅',
}

serve(async (req) => {
  try {
    const expectedSecret = Deno.env.get('TELEGRAM_NOTIFY_WEBHOOK_SECRET')
    const authHeader = req.headers.get('Authorization')
    if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
      return new Response('Unauthorized', { status: 401 })
    }

    const payload = await req.json().catch(() => ({}))
    const record = payload.record
    if (!record?.workspace_id) {
      return new Response('ok')
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const { data: links } = await supabase
      .from('channel_links')
      .select('external_id, user_id')
      .eq('workspace_id', record.workspace_id)
      .eq('channel', 'telegram')
      .eq('notify_enabled', true)

    if (!links?.length) {
      return new Response('ok')
    }

    // Cada chat vinculado pertence a um usuário: só manda pra quem deixou o
    // tipo ligado nas próprias configurações de notificação.
    const recipients = new Set(await resolveRecipients(
      supabase, record.workspace_id, record.type, links.map((l: any) => l.user_id),
    ))
    const targets = links.filter((l: any) => recipients.has(l.user_id))
    if (!targets.length) {
      return new Response('ok')
    }

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    if (!botToken) {
      console.error('TELEGRAM_BOT_TOKEN não configurado — não consigo notificar.')
      return new Response('ok')
    }

    const emoji = SEVERITY_EMOJI[record.severity] || 'ℹ️'
    const text = record.body ? `${emoji} ${record.title}\n${record.body}` : `${emoji} ${record.title}`

    await Promise.all(targets.map((link: any) =>
      fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: link.external_id, text }),
      }).catch((err) => console.error('Erro ao notificar Telegram:', err))
    ))

    return new Response('ok')
  } catch (err) {
    console.error('Erro em telegram-notify:', err)
    // Nunca propaga erro pro trigger que chamou (é fire-and-forget via
    // pg_net) — só loga.
    return new Response('ok')
  }
})
