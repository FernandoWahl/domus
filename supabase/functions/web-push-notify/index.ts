import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import webpush from "npm:web-push@3.6.7"
import { resolveRecipients } from "../_shared/notification-recipients.ts"

// Database Webhook (chamado pelo trigger trigger_notify_web_push() via
// pg_net, não por usuário logado) — encaminha notificação nova (fatura,
// orçamento, assinatura, estoque etc — a mesma tabela que alimenta o sino do
// app e o fan-out do Telegram) via Web Push pro(s) device(s) inscrito(s)
// pelos membros do workspace. Mesmo padrão de segurança do telegram-notify:
// sem JWT de usuário, autentica por secret compartilhado
// (WEB_PUSH_NOTIFY_WEBHOOK_SECRET), setado 1x no vault (ver migration
// 20260916031000_add_web_push_notifications.sql).

serve(async (req) => {
  try {
    const expectedSecret = Deno.env.get('WEB_PUSH_NOTIFY_WEBHOOK_SECRET')
    const authHeader = req.headers.get('Authorization')
    if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
      return new Response('Unauthorized', { status: 401 })
    }

    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')
    if (!vapidPublicKey || !vapidPrivateKey) {
      console.error('VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY não configurados — não consigo notificar.')
      return new Response('ok')
    }
    webpush.setVapidDetails('mailto:suporte@domus.app', vapidPublicKey, vapidPrivateKey)

    const payload = await req.json().catch(() => ({}))
    const record = payload.record
    if (!record?.workspace_id) {
      return new Response('ok')
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const { data: members } = await supabase
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', record.workspace_id)

    if (!members?.length) {
      return new Response('ok')
    }

    // Só quem deixou o tipo ligado nas próprias configurações de notificação.
    const recipients = await resolveRecipients(
      supabase, record.workspace_id, record.type, members.map((m: any) => m.user_id),
    )
    if (!recipients.length) {
      return new Response('ok')
    }

    const { data: subscriptions } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .in('user_id', recipients)

    if (!subscriptions?.length) {
      return new Response('ok')
    }

    const notificationPayload = JSON.stringify({
      title: record.title,
      body: record.body ?? '',
      url: '/notifications',
      // Mesmo assunto (ex.: a mesma fatura) substitui o aviso anterior na
      // barra do celular em vez de empilhar (src/sw.ts).
      tag: record.related_entity_id ? `${record.type}:${record.related_entity_id}` : undefined,
    })

    await Promise.all(subscriptions.map(async (sub: any) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          notificationPayload,
        )
      } catch (err: any) {
        // 404/410 = subscription expirada/revogada pelo browser — limpa pra
        // não ficar tentando de novo a cada notificação nova.
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await supabase.from('push_subscriptions').delete().eq('id', sub.id)
        } else {
          console.error('Erro ao enviar web push:', err)
        }
      }
    }))

    return new Response('ok')
  } catch (err) {
    console.error('Erro em web-push-notify:', err)
    // Nunca propaga erro pro trigger que chamou (é fire-and-forget via
    // pg_net) — só loga.
    return new Response('ok')
  }
})
