import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { buildSystemPrompt, buildToolDefinitions, buildStaticContext, buildToolExecutors, buildCommitHandlers, generateCatoResponseAI } from "../_shared/cato-core.ts"
import { getWorkspaceOpenRouterKey, notConfiguredResponse } from "../_shared/openrouter.ts"
import { parseCommand, COMMAND_HANDLERS, HELP_TEXT, escapeHtml } from "../_shared/telegram-commands.ts"

// Recebe update do Telegram e conversa com o Cato pelo mesmo motor do chat
// web (_shared/cato-core.ts). Sem JWT de usuário — quem prova identidade é o
// vínculo chat_id -> workspace_id (channel_links), criado 1x via pareamento
// (ver channel-pairing/index.ts). Confirmação de ação (propose_*) também não
// tem botão de UI aqui: fica em texto ("responda SIM/NÃO"), com o
// pendingAction salvo em channel_links.pending_action entre 1 mensagem e a
// próxima (Telegram é stateless por mensagem, diferente do browser que
// guarda isso na memória do Vue).
//
// Segurança: X-Telegram-Bot-Api-Secret-Token comparado contra
// TELEGRAM_WEBHOOK_SECRET (mesmo padrão do embed-data — webhook não-JWT
// validado por secret compartilhado), configurado 1x no `setWebhook`.

const PENDING_ACTION_TTL_MS = 5 * 60 * 1000
const AFFIRMATIVE = /^\/?(sim|s|confirma|confirmar|confirmado|ok|okay|yes|y)$/i
const NEGATIVE = /^\/?(não|nao|n|cancela|cancelar|cancelado|no)$/i

const sendTelegramMessage = async (chatId: number | string, text: string) => {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken) {
    console.error('TELEGRAM_BOT_TOKEN não configurado — não consigo responder.')
    return
  }
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    })
  } catch (err) {
    console.error('Erro ao enviar mensagem pro Telegram:', err)
  }
}

// "Digitando..." — o Telegram some com o indicador sozinho depois de ~5s,
// então precisa reenviar em loop enquanto o Cato ainda tá processando (loop
// LLM com tool calling pode passar bem disso). startTyping() já dispara o
// primeiro envio na hora e retorna a função de parar (chamar no finally).
const startTyping = (chatId: number | string): (() => void) => {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken) return () => {}

  const ping = () => {
    fetch(`https://api.telegram.org/bot${botToken}/sendChatAction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action: 'typing' }),
    }).catch((err) => console.error('Erro ao enviar "digitando..." pro Telegram:', err))
  }

  ping()
  const interval = setInterval(ping, 4000)
  return () => clearInterval(interval)
}

const WELCOME_TEXT = '👋 <b>Oi! Ainda não encontrei seu vínculo.</b>\n\nAbra o Domus → Configurações → Telegram → Gerar código, e me manda <code>/start &lt;código&gt;</code> aqui (ou clica no link que a tela gera).'
const NOT_LINKED_TEXT = '🔒 <b>Esse chat ainda não está vinculado</b> a nenhuma casa do Domus.\n\nAbra o app → Configurações → Telegram → Gerar código, e me manda <code>/start &lt;código&gt;</code> aqui.'

// Card visual (emoji + título em negrito) pro resultado de uma ação
// confirmada (SIM) — resultText já vem pronto do buildCommitHandlers
// (cato-core.ts, compartilhado com o chat web em texto puro), aqui só
// decoramos pro Telegram. Nunca usa dado bruto sem escapar: resultText pode
// conter nome de estabelecimento/categoria com "&"/"<" digitado pelo
// usuário.
const ACTION_CARD: Record<string, { emoji: string; title: string }> = {
  update_transaction: { emoji: '✏️', title: 'Transação atualizada' },
  delete_transaction: { emoji: '🗑️', title: 'Transação apagada' },
  create_category: { emoji: '🏷️', title: 'Categoria criada' },
  rename_category: { emoji: '✏️', title: 'Categoria renomeada' },
  delete_category: { emoji: '🗑️', title: 'Categoria apagada' },
  create_tag: { emoji: '🔖', title: 'Tag criada' },
  rename_tag: { emoji: '✏️', title: 'Tag renomeada' },
  delete_tag: { emoji: '🗑️', title: 'Tag apagada' },
  create_subscription: { emoji: '🔁', title: 'Assinatura criada' },
  update_subscription: { emoji: '✏️', title: 'Assinatura atualizada' },
  delete_subscription: { emoji: '🗑️', title: 'Assinatura apagada' },
  estoque_consumption: { emoji: '📦', title: 'Baixa de estoque registrada' },
  estoque_entry: { emoji: '📦', title: 'Entrada de estoque registrada' },
}

const formatCommitCard = (action: string, payload: any, resultText: string): string => {
  const meta = action === 'create_transaction'
    ? (payload?.type === 'income' ? { emoji: '💰', title: 'Receita registrada' } : { emoji: '💸', title: 'Despesa registrada' })
    : ACTION_CARD[action] || { emoji: '✅', title: 'Feito' }
  return `${meta.emoji} <b>${meta.title}</b>\n\n${escapeHtml(resultText)}`
}

// Baixa um arquivo do Telegram (foto ou documento) e devolve já em base64 —
// mesmo formato "data: URL" que chat/index.ts usa pro anexo do chat web
// (getFile pega o path, o endpoint /file/ devolve os bytes de verdade).
// Loop manual de byte pra string (em vez de spread) evita estourar o limite
// de argumentos do V8 em imagem grande — mesmo cuidado do chat/index.ts.
const downloadTelegramFile = async (fileId: string, mime: string): Promise<{ base64: string; mime: string } | null> => {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken) return null
  try {
    const infoRes = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`)
    const info = await infoRes.json()
    const filePath = info?.result?.file_path
    if (!filePath) return null

    const fileRes = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`)
    if (!fileRes.ok) return null
    const buf = new Uint8Array(await fileRes.arrayBuffer())
    let binary = ''
    for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i])
    return { base64: btoa(binary), mime }
  } catch (err) {
    console.error('Erro ao baixar arquivo do Telegram:', err)
    return null
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok')
  }

  try {
    const expectedSecret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET')
    const incomingSecret = req.headers.get('X-Telegram-Bot-Api-Secret-Token')
    if (!expectedSecret || incomingSecret !== expectedSecret) {
      return new Response('Unauthorized', { status: 401 })
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const update = await req.json().catch(() => ({}))
    const message = update.message
    const chatId: number | undefined = message?.chat?.id
    const text: string = (message?.text ?? '').trim()

    if (!chatId) {
      return new Response('ok')
    }
    const externalId = String(chatId)

    // ---- bloqueio explícito (nunca silencioso) de álbum/formato não suportado ----
    // Telegram não deixa "impedir" o usuário de anexar isso do lado do cliente
    // — o bloqueio só existe respondendo em vez de processar. Só foto é
    // aceita como comprovante — documento/PDF não (mesmo um PDF é recusado).
    if (message?.media_group_id) {
      await sendTelegramMessage(chatId, '🚫 Manda 1 comprovante por vez, por favor.')
      return new Response('ok')
    }
    if (message?.document) {
      await sendTelegramMessage(chatId, '🚫 Só aceito <b>foto</b> de comprovante/nota — arquivo/documento (incluindo PDF) não é suportado.')
      return new Response('ok')
    }
    if (!text && !message?.photo?.length && (message?.video || message?.voice || message?.audio || message?.sticker || message?.video_note || message?.animation || message?.location || message?.contact)) {
      await sendTelegramMessage(chatId, '🚫 Esse tipo de mensagem não é suportado — manda texto ou foto do comprovante.')
      return new Response('ok')
    }

    const photo = message?.photo?.length ? message.photo[message.photo.length - 1] : null // último = maior resolução
    const hasMedia = !!photo

    if (!hasMedia && !text) {
      // Update sem texto nem mídia suportada (ex: mensagem só com emoji de
      // reação, edição de mensagem antiga etc) — silencioso mesmo.
      return new Response('ok')
    }

    // ---- /start (pareamento) ----
    if (text === '/start' || text === '/start@') {
      await sendTelegramMessage(chatId, WELCOME_TEXT)
      return new Response('ok')
    }

    const startMatch = text.match(/^\/start\s+(\d{6})$/)
    if (startMatch) {
      const code = startMatch[1]
      const { data: pairing } = await supabase
        .from('channel_pairing_codes')
        .select('id, workspace_id, user_id, expires_at, used_at')
        .eq('channel', 'telegram')
        .eq('code', code)
        .maybeSingle()

      if (!pairing || pairing.used_at || new Date(pairing.expires_at) < new Date()) {
        await sendTelegramMessage(chatId, '⚠️ <b>Código inválido ou expirado.</b>\nGere um novo em Configurações → Telegram no app.')
        return new Response('ok')
      }

      const { data: conversation, error: convErr } = await supabase
        .from('chat_conversations')
        .insert({ workspace_id: pairing.workspace_id, title: 'Telegram' })
        .select('id')
        .single()
      if (convErr) throw convErr

      const from = message?.from
      const displayName = from?.username
        ? `@${from.username}`
        : [from?.first_name, from?.last_name].filter(Boolean).join(' ') || null

      const { error: linkErr } = await supabase.from('channel_links').upsert({
        workspace_id: pairing.workspace_id,
        user_id: pairing.user_id,
        channel: 'telegram',
        external_id: externalId,
        conversation_id: conversation.id,
        display_name: displayName,
      }, { onConflict: 'channel,external_id' })
      if (linkErr) throw linkErr

      await supabase.from('channel_pairing_codes').update({ used_at: new Date().toISOString() }).eq('id', pairing.id)

      await sendTelegramMessage(chatId, `✅ <b>Vinculado!</b> Pode falar comigo por aqui.\n\n${HELP_TEXT}`)
      return new Response('ok')
    }

    // ---- resolve vínculo ----
    const { data: link } = await supabase
      .from('channel_links')
      .select('id, workspace_id, conversation_id, pending_action, pending_action_expires_at')
      .eq('channel', 'telegram')
      .eq('external_id', externalId)
      .maybeSingle()

    if (!link) {
      await sendTelegramMessage(chatId, NOT_LINKED_TEXT)
      return new Response('ok')
    }

    // ---- comandos fixos (sem IA, sem OpenRouter) — só faz sentido pra texto ----
    if (!hasMedia) {
      const parsedCommand = parseCommand(text)
      if (parsedCommand && COMMAND_HANDLERS[parsedCommand.command]) {
        let resultText: string
        try {
          resultText = await COMMAND_HANDLERS[parsedCommand.command]({ supabase, workspaceId: link.workspace_id, argsText: parsedCommand.argsText })
        } catch (err: any) {
          resultText = `⚠️ Erro ao executar comando: ${escapeHtml(err.message || 'erro desconhecido')}.`
        }
        if (link.conversation_id) {
          await supabase.from('chat_messages').insert([
            { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: text, is_user: true },
            { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: resultText, is_user: false },
          ])
        }
        await sendTelegramMessage(chatId, resultText)
        return new Response('ok')
      }
    }

    // A partir daqui todo caminho faz pelo menos 1 escrita/chamada de IA —
    // liga o "digitando..." e só desliga no finally (garante que para mesmo
    // se algo no meio der erro).
    const stopTyping = startTyping(chatId)
    try {
      // ---- confirmação de ação pendente — só faz sentido pra texto ----
      const pendingStillValid = !hasMedia && link.pending_action && link.pending_action_expires_at && new Date(link.pending_action_expires_at) > new Date()
      if (pendingStillValid && AFFIRMATIVE.test(text)) {
        const pending = link.pending_action as { action: string; payload: any }
        const commitHandlers = buildCommitHandlers(supabase, link.workspace_id)
        const handler = commitHandlers[pending.action] as ((payload: any) => Promise<string>) | undefined
        let resultText: string
        let cardText: string
        try {
          resultText = handler ? await handler(pending.payload || {}) : 'Ação desconhecida — não consegui confirmar.'
          cardText = handler ? formatCommitCard(pending.action, pending.payload, resultText) : `⚠️ ${escapeHtml(resultText)}`
        } catch (err: any) {
          resultText = `Erro ao confirmar: ${err.message || 'erro desconhecido'}.`
          cardText = `⚠️ <b>Erro ao confirmar</b>\n\n${escapeHtml(err.message || 'erro desconhecido')}`
        }
        await supabase.from('channel_links').update({ pending_action: null, pending_action_expires_at: null }).eq('id', link.id)
        if (link.conversation_id) {
          await supabase.from('chat_messages').insert([
            { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: text, is_user: true },
            { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: resultText, is_user: false },
          ])
        }
        await sendTelegramMessage(chatId, cardText)
        return new Response('ok')
      }

      if (pendingStillValid && NEGATIVE.test(text)) {
        await supabase.from('channel_links').update({ pending_action: null, pending_action_expires_at: null }).eq('id', link.id)
        await sendTelegramMessage(chatId, '❌ Cancelado.')
        return new Response('ok')
      }

      // ---- fluxo normal do Cato ----
      const openRouterKey = await getWorkspaceOpenRouterKey(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
        link.workspace_id,
      )
      if (!openRouterKey) {
        await sendTelegramMessage(chatId, '🤖 <b>IA não configurada</b>\n\nPeça pra quem administra configurar em Configurações → Chave de IA no app.')
        return notConfiguredResponse({})
      }

      const { data: workspace } = await supabase
        .from('workspaces')
        .select('name, cato_mode, financial_goals')
        .eq('id', link.workspace_id)
        .single()

      const contextText = await buildStaticContext(supabase, link.workspace_id, workspace?.financial_goals ?? null)

      let conversationHistory = ''
      if (link.conversation_id) {
        const { data: historyMessages } = await supabase
          .from('chat_messages')
          .select('content, is_user')
          .eq('conversation_id', link.conversation_id)
          .order('created_at', { ascending: true })
          .limit(10)
        if (historyMessages?.length) {
          conversationHistory = '\n### HISTÓRICO DA CONVERSA ATUAL:\n'
          historyMessages.forEach((msg: any) => {
            conversationHistory += `${msg.is_user ? 'Usuário' : 'Cato'}: ${msg.content}\n`
          })
          conversationHistory += '\n'
        }
      }

      const systemPrompt = buildSystemPrompt(workspace?.cato_mode || 'standard', workspace?.name || 'Sua casa', contextText, conversationHistory)
      const tools = buildToolDefinitions()
      const toolExecutors = buildToolExecutors(supabase, link.workspace_id, openRouterKey)

      // Foto de comprovante/nota — baixa do Telegram e monta o mesmo
      // conteúdo multimodal que o chat web já manda pro modelo (vision),
      // em vez do texto puro. Nunca grava o base64 em chat_messages, só um
      // placeholder (savedText).
      let userContent: any = text
      let savedText = text
      if (hasMedia) {
        const file = await downloadTelegramFile(photo.file_id, 'image/jpeg')
        if (!file) {
          await sendTelegramMessage(chatId, '⚠️ Não consegui processar essa foto — manda de novo ou descreve a compra em texto.')
          return new Response('ok')
        }
        const caption = (message.caption || '').trim() || 'Registre essa transação a partir do comprovante/nota em anexo.'
        userContent = [{ type: 'text', text: caption }, { type: 'image_url', image_url: { url: `data:${file.mime};base64,${file.base64}` } }]
        savedText = '[Usuário enviou uma foto de comprovante/nota]'
      }

      const { text: catoResponse, pendingAction } = await generateCatoResponseAI(systemPrompt, userContent, tools, toolExecutors, openRouterKey, link.workspace_id)

      if (link.conversation_id) {
        await supabase.from('chat_messages').insert([
          { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: savedText, is_user: true },
          { conversation_id: link.conversation_id, workspace_id: link.workspace_id, content: catoResponse, is_user: false, pending_action: pendingAction || null },
        ])
      }

      if (pendingAction) {
        await supabase.from('channel_links').update({
          pending_action: pendingAction,
          pending_action_expires_at: new Date(Date.now() + PENDING_ACTION_TTL_MS).toISOString(),
        }).eq('id', link.id)
      }

      const replyText = pendingAction
        ? `🧾 <b>Confirmar?</b>\n\n${escapeHtml(catoResponse)}\n\n✅ Responda <b>SIM</b> pra confirmar\n❌ Responda <b>NÃO</b> pra cancelar`
        : escapeHtml(catoResponse)
      await sendTelegramMessage(chatId, replyText)

      return new Response('ok')
    } finally {
      stopTyping()
    }
  } catch (err) {
    console.error('Erro em telegram-webhook:', err)
    // Telegram reenvia o update se a resposta não for 200 — melhor engolir o
    // erro aqui (já logado) do que entrar num loop de retry infinito.
    return new Response('ok')
  }
})
