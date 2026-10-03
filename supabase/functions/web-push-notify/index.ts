import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import webpush from "npm:web-push@3.6.7"
import { resolveRecipients } from "../_shared/notification-recipients.ts"
import { pushLink } from "../_shared/notification-link.ts"
import { parseServiceAccount, sendFcm } from "../_shared/fcm.ts"

// Também entrega o push nativo do Android (FCM): as linhas de push_subscriptions
// com kind='fcm' guardam o token do aparelho em `endpoint`.
//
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

    // Cada canal depende da própria config: faltar uma não bloqueia a outra.
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')
    const webEnabled = !!(vapidPublicKey && vapidPrivateKey)
    if (webEnabled) webpush.setVapidDetails('mailto:suporte@domus.app', vapidPublicKey!, vapidPrivateKey!)
    else console.error('VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY não configurados — web push desligado.')
    const fcmAccount = parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT_JSON'))

    if (!webEnabled && !fcmAccount) return new Response('ok')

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
      .select('id, kind, endpoint, p256dh, auth')
      .in('user_id', recipients)

    if (!subscriptions?.length) {
      return new Response('ok')
    }

    const url = pushLink(record)
    // Mesmo assunto (ex.: a mesma fatura) substitui o aviso anterior na
    // barra do celular em vez de empilhar (src/sw.ts).
    const tag = record.related_entity_id ? `${record.type}:${record.related_entity_id}` : undefined
    const notificationPayload = JSON.stringify({ title: record.title, body: record.body ?? '', url, tag })

    await Promise.all(subscriptions.map(async (sub: any) => {
      // 404/410 (web) e UNREGISTERED (FCM) = inscrição expirada/revogada — limpa
      // pra não ficar tentando de novo a cada notificação nova.
      const drop = () => supabase.from('push_subscriptions').delete().eq('id', sub.id)

      if (sub.kind === 'fcm') {
        if (!fcmAccount) return
        const result = await sendFcm(fcmAccount, sub.endpoint, { title: record.title, body: record.body ?? '', url, tag })
        if (result === 'invalid_token') await drop()
        return
      }

      if (!webEnabled) return
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          notificationPayload,
        )
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) await drop()
        else console.error('Erro ao enviar web push:', err)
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
