import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { aiChat, aiMessageContent, getWorkspaceAi } from "../_shared/ai-client.ts"
import {
  buildDigestPrompt, cleanAiText, fallbackDigest, filterByPreferences, finalizeDigest, MAX_ITEMS, sortForDigest,
  splitForTelegram, type DigestNotification,
} from "../_shared/telegram-digest.ts"

// Resumo diário do Telegram (substitui o envio de uma mensagem por
// notificação, que era o telegram-notify disparado por trigger). Chamado 1x
// por dia pelo pg_cron (trigger_telegram_digest(), 08:15 de Brasília, depois
// dos geradores de notificação), não por usuário logado: autentica por bearer
// compartilhado (TELEGRAM_NOTIFY_WEBHOOK_SECRET), como o telegram-notify.
//
// Para cada chat vinculado com notify_enabled: junta as notificações da casa
// criadas desde o último resumo (channel_links.last_digest_at), tira os tipos
// que a pessoa desligou, pede à IA da casa um texto organizado e manda UMA
// mensagem. Sem IA configurada (ou se ela falhar) manda a versão sem IA, com
// o mesmo conteúdo. O marcador só avança se o envio deu certo — senão o
// próximo resumo recupera.
//
// Teste manual sem enviar nada: POST com { "dryRun": true } (opcional
// "workspaceId") devolve o texto de cada resumo.

interface Link {
  id: string
  workspace_id: string
  user_id: string
  external_id: string
  last_digest_at: string
}

const AI_TIMEOUT_MS = 45_000

const summarize = async (workspaceId: string, workspaceName: string, items: DigestNotification[], total: number): Promise<{ text: string; usedAi: boolean }> => {
  try {
    const ai = await getWorkspaceAi(workspaceId)
    if (ai.configured('chat')) {
      const { system, user } = buildDigestPrompt(workspaceName, items)
      const result = await aiChat(ai, 'chat', {
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        temperature: 0.3,
        max_tokens: 1800,
      }, { source: 'telegram-digest', title: 'Domus Telegram Digest', timeoutMs: AI_TIMEOUT_MS })
      if (result.ok) {
        const aiText = cleanAiText(aiMessageContent(result.data))
        if (aiText) return { text: finalizeDigest(workspaceName, aiText, items.length, total), usedAi: true }
      } else {
        console.error(`telegram-digest: IA falhou (${result.status}):`, result.error)
      }
    }
  } catch (err) {
    console.error('telegram-digest: erro ao resumir com IA, usando versão sem IA:', err)
  }
  return { text: fallbackDigest(workspaceName, items, total), usedAi: false }
}

const sendToTelegram = async (botToken: string, chatId: string, text: string): Promise<boolean> => {
  for (const chunk of splitForTelegram(text)) {
    try {
      const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: chunk }),
      })
      if (!response.ok) {
        console.error(`telegram-digest: Telegram recusou (${response.status}):`, await response.text())
        return false
      }
    } catch (err) {
      console.error('telegram-digest: erro de rede ao enviar:', err)
      return false
    }
  }
  return true
}

serve(async (req) => {
  try {
    const expectedSecret = Deno.env.get('TELEGRAM_NOTIFY_WEBHOOK_SECRET')
    if (!expectedSecret || req.headers.get('Authorization') !== `Bearer ${expectedSecret}`) {
      return new Response('Unauthorized', { status: 401 })
    }

    const { dryRun = false, workspaceId = null } = await req.json().catch(() => ({}))
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    if (!botToken && !dryRun) {
      console.error('telegram-digest: TELEGRAM_BOT_TOKEN não configurado.')
      return new Response('ok')
    }

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
    // Fim da janela fixado no começo: o que entrar durante a execução fica pro próximo resumo.
    const windowEnd = new Date().toISOString()

    let linksQuery = supabase
      .from('channel_links')
      .select('id, workspace_id, user_id, external_id, last_digest_at')
      .eq('channel', 'telegram')
      .eq('notify_enabled', true)
    if (workspaceId) linksQuery = linksQuery.eq('workspace_id', workspaceId)
    const { data: links, error: linksError } = await linksQuery
    if (linksError) throw linksError
    if (!links?.length) return new Response(JSON.stringify({ sent: 0, digests: [] }), { headers: { 'Content-Type': 'application/json' } })

    const byWorkspace = new Map<string, Link[]>()
    for (const link of links as Link[]) byWorkspace.set(link.workspace_id, [...(byWorkspace.get(link.workspace_id) ?? []), link])

    const previews: { workspace_id: string; user_id: string; items: number; usedAi: boolean; text: string }[] = []
    let sent = 0

    for (const [wsId, wsLinks] of byWorkspace) {
      const since = wsLinks.reduce((min, l) => (l.last_digest_at < min ? l.last_digest_at : min), wsLinks[0].last_digest_at)
      const [{ data: workspace }, { data: notifications }] = await Promise.all([
        supabase.from('workspaces').select('name').eq('id', wsId).single(),
        supabase
          .from('notifications')
          .select('type, severity, title, body, created_at')
          .eq('workspace_id', wsId)
          .gt('created_at', since)
          .lte('created_at', windowEnd)
          .order('created_at', { ascending: true })
          .limit(500),
      ])
      const workspaceName = workspace?.name ?? 'sua casa'

      for (const link of wsLinks) {
        // Cada chat é de uma pessoa: respeita os tipos que ela desligou.
        const { data: settings } = await supabase
          .from('notification_settings')
          .select('type, enabled')
          .eq('workspace_id', wsId)
          .eq('user_id', link.user_id)
        const overrides = new Map<string, boolean>((settings ?? []).map((s: { type: string; enabled: boolean }) => [s.type, s.enabled]))

        const mine = filterByPreferences(
          ((notifications ?? []) as DigestNotification[]).filter((n) => n.created_at > link.last_digest_at),
          overrides,
        )

        if (mine.length > 0) {
          const ordered = sortForDigest(mine)
          const { text, usedAi } = await summarize(wsId, workspaceName, ordered.slice(0, MAX_ITEMS), ordered.length)
          if (dryRun) {
            previews.push({ workspace_id: wsId, user_id: link.user_id, items: ordered.length, usedAi, text })
            continue
          }
          if (!(await sendToTelegram(botToken!, link.external_id, text))) continue // mantém o marcador: tenta de novo amanhã
          sent++
        }
        if (!dryRun) {
          await supabase.from('channel_links').update({ last_digest_at: windowEnd }).eq('id', link.id)
        }
      }
    }

    return new Response(JSON.stringify({ sent, digests: dryRun ? previews : undefined }), { headers: { 'Content-Type': 'application/json' } })
  } catch (err) {
    console.error('Erro em telegram-digest:', err)
    // Chamado pelo cron via pg_net (fire-and-forget): nunca propaga erro.
    return new Response('ok')
  }
})
