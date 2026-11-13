import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { notConfiguredResponse } from '../_shared/openrouter.ts'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import {
  buildSystemPrompt, buildToolDefinitions, buildStaticContext, buildToolExecutors, buildCommitHandlers, generateCatoResponseAI,
} from "../_shared/cato-core.ts"
import { commitHandlersForRole, executorsForRole, toolsForRole } from '../_shared/cato-roles.ts';
import { resolvePendingAction } from "../_shared/pending-action.ts"
import { loadConversationHistory } from "../_shared/cato-history.ts"
import { COMMAND_CATALOG, COMMAND_HANDLERS, escapeHtml, parseCommand, telegramHtmlToMarkdown } from "../_shared/telegram-commands.ts"

// Core do Cato (prompt/tools/executors/commit handlers/loop de tool-calling)
// mora em _shared/cato-core.ts — reusado também pelo telegram-webhook. Esse
// arquivo cuida só do fluxo HTTP em si (auth JWT, ações get_history/
// list_conversations/execute_action, anexos, persistência em
// chat_conversations/chat_messages).

// Mesmo TTL do telegram-webhook (PENDING_TTL_MS) — pending_action de
// chat_messages segue o mesmo contrato de channel_links.pending_action.
const PENDING_TTL_MS = 5 * 60 * 1000

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // 1. Handle CORS Preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // 2. Setup Supabase
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! // Necessário Service Role para as tools consultarem dado real
    );

    // 3. Autenticação: extrair e validar o JWT do usuário chamador
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 4. Parse do Request
    const { message, conversationId, workspaceId, action, attachmentUrl, attachmentName, actionType, card } = await req.json()

    // 5. Autorização: usuário precisa ser membro do workspaceId informado
    //    (checagem única, cobre tanto get_history quanto o fluxo principal)
    let memberRole: string | null = null;
    if (workspaceId) {
      const { data: membership, error: memberError } = await supabase
        .from('workspace_members')
        .select('role')
        .eq('workspace_id', workspaceId)
        .eq('user_id', user.id)
        .single()

      if (memberError || !membership) {
        return new Response(JSON.stringify({ error: 'Acesso negado' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      memberRole = membership.role;
    }

    // 5b. AÇÃO: LISTAR COMANDOS (botão "Comandos" do web/app — mesmos comandos
    // fixos do Telegram, sem IA)
    if (action === 'list_commands') {
      return new Response(
        JSON.stringify({ commands: COMMAND_CATALOG }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 6. AÇÃO: BUSCAR HISTÓRICO
    if (action === 'get_history' && conversationId && workspaceId) {
      const { data: historyMessages } = await supabase
        .from('chat_messages')
        .select('id, content, is_user, created_at, attachment_url, attachment_name, ui_blocks, pending_action')
        .eq('conversation_id', conversationId)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true });

      return new Response(
        JSON.stringify({ messages: historyMessages || [] }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 7b. AÇÃO: LISTAR CONVERSAS (pra sidebar de histórico)
    if (action === 'list_conversations' && workspaceId) {
      const { data: conversations } = await supabase
        .from('chat_conversations')
        .select('id, title, updated_at')
        .eq('workspace_id', workspaceId)
        .order('updated_at', { ascending: false })
        .limit(50);

      return new Response(
        JSON.stringify({ conversations: conversations || [] }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 7c. AÇÃO: EXECUTAR AÇÃO CONFIRMADA (fase 2 — escrita) — o usuário
    // clicou "Confirmar" no cartão de proposta do chat. F-01 (auditoria
    // 14/09/2026): actionType/payload NUNCA vêm mais do body — só serviam
    // pra IDOR (usuário forjava payload.transaction_id de outro workspace).
    // A pendência real é lida de volta de chat_messages.pending_action
    // (gravada pelo próprio servidor na resposta da IA, ver passo 8 abaixo)
    // — mesmo padrão que telegram-webhook já usa com channel_links.pending_action.
    if (action === 'execute_action' && workspaceId && conversationId) {
      const { data: lastAiMessage } = await supabase
        .from('chat_messages')
        .select('id, pending_action, pending_action_expires_at')
        .eq('conversation_id', conversationId)
        .eq('workspace_id', workspaceId)
        .eq('is_user', false)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const resolved = resolvePendingAction(lastAiMessage, actionType);
      if (!resolved.valid) {
        return new Response(JSON.stringify({ error: resolved.error }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const commitHandlers = commitHandlersForRole(buildCommitHandlers(supabase, workspaceId, user.id), memberRole);
      const handler = commitHandlers[resolved.action!];
      if (!handler) {
        return new Response(JSON.stringify({ error: `Ação "${resolved.action}" desconhecida.` }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      try {
        // Anexo financeiro: o arquivo é o que veio junto da mensagem que gerou a proposta.
        const payload = resolved.action === 'attach_finance_file'
          ? { ...(resolved.payload || {}), chat_attachment_path: lastAiMessage!.pending_action?.chatAttachmentUrl ?? null }
          : (resolved.payload || {});
        const resultText = await handler(payload);

        // Comprovante mandado por foto no chat: anexa a mesma imagem na
        // transação recém-criada. O id vem raspado do link que o próprio
        // resultText carrega (.../<uuid> ou .../<uuid>?invoice=...) — mesmo
        // truque do telegram-webhook, evita mudar o retorno dos outros 13
        // commit handlers só por causa desse único caso.
        let finalResultText = resultText;
        if (resolved.action === 'create_transaction' && lastAiMessage!.pending_action?.chatAttachmentUrl) {
          const txIdMatch = resultText.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\?|$)/i);
          if (txIdMatch) {
            try {
              await attachChatReceiptToTransaction(supabase, workspaceId, txIdMatch[1], lastAiMessage!.pending_action.chatAttachmentUrl);
            } catch (attachErr: any) {
              console.error('Erro ao anexar comprovante do chat na transação:', attachErr);
              finalResultText += `\n\n⚠️ Transação criada, mas não consegui anexar o comprovante: ${attachErr.message || 'erro desconhecido'}`;
            }
          }
        }

        // Reaproveita o card que veio da proposta (propose_*) pra também
        // persistir/mostrar o resultado como cartão, só marcando concluído.
        const resultUiBlocks = card ? [{ type: 'card', ...card, footer: card.footer || 'Registrado com sucesso.' }] : null;
        // Zera a pendência ANTES de responder — impede reexecução da mesma
        // pending_action (mesmo padrão de clearPending do telegram-webhook).
        await supabase.from('chat_messages').update({ pending_action: null, pending_action_expires_at: null }).eq('id', lastAiMessage!.id);
        await supabase.from('chat_messages').insert({
          conversation_id: conversationId,
          workspace_id: workspaceId,
          content: finalResultText,
          is_user: false,
          ui_blocks: resultUiBlocks
        });
        return new Response(JSON.stringify({ response: finalResultText, uiBlocks: resultUiBlocks }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      } catch (commitError: any) {
        return new Response(JSON.stringify({ error: commitError.message || 'Erro ao executar ação.' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }

    // 7. AÇÃO: ENVIAR MENSAGEM (fluxo original)
    // Mensagem pode vir vazia se for só um anexo — mas precisa de pelo menos
    // um dos dois (texto ou anexo).
    if ((!message && !attachmentUrl) || !workspaceId) {
      return new Response(JSON.stringify({ error: 'Message and workspaceId are required' }), { status: 400, headers: corsHeaders })
    }

    // Comandos fixos (/saldo, /fatura...) — os mesmos do Telegram. Respondem na
    // hora, sem IA (funcionam até sem chave configurada), então vêm ANTES da
    // checagem de IA. A conversa é gravada como qualquer outra, pra aparecer
    // no histórico.
    const parsedCommand = !attachmentUrl && message ? parseCommand(message) : null
    if (parsedCommand && COMMAND_HANDLERS[parsedCommand.command]) {
      let resultText: string
      try {
        resultText = await COMMAND_HANDLERS[parsedCommand.command]({ supabase, workspaceId, argsText: parsedCommand.argsText })
      } catch (err: any) {
        console.error('Erro ao executar comando', parsedCommand.command, err)
        resultText = `⚠️ Erro ao executar comando: ${escapeHtml(err?.message || 'erro desconhecido')}.`
      }
      const response = telegramHtmlToMarkdown(resultText)

      let commandConversationId: string | null = null
      if (conversationId) {
        const { data: existing } = await supabase
          .from('chat_conversations')
          .select('id')
          .eq('id', conversationId)
          .eq('workspace_id', workspaceId)
          .single()
        commandConversationId = existing?.id ?? null
      }
      if (!commandConversationId) {
        const { data: created, error: createError } = await supabase
          .from('chat_conversations')
          .insert({ workspace_id: workspaceId, title: message.substring(0, 50) })
          .select('id')
          .single()
        if (createError) throw createError
        commandConversationId = created.id
      }

      await supabase.from('chat_messages').insert([
        { conversation_id: commandConversationId, workspace_id: workspaceId, content: message, is_user: true },
        { conversation_id: commandConversationId, workspace_id: workspaceId, content: response, is_user: false },
      ])

      return new Response(
        JSON.stringify({ response, conversationId: commandConversationId, pendingAction: null, uiBlocks: null }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Cato é 100% dependente de IA — sem chave configurada pro workspace,
    // nem tenta montar contexto/prompt. Front trata esse erro como "bloqueado,
    // configure sua chave" (ver workspaceStore.hasOpenRouterKey).
    const ai = await getWorkspaceAi(workspaceId)
    if (!ai.configured('chat')) {
      return notConfiguredResponse(corsHeaders)
    }

    // Texto neutro usado pra salvar em chat_messages/título da conversa —
    // não é o que vai pro modelo quando o anexo é imagem/PDF (ver
    // "userContent" mais abaixo, que manda o arquivo de verdade pro modelo).
    const promptText = message || `[Usuário anexou um arquivo${attachmentName ? `: ${attachmentName}` : ''}]`;

    // 4. BUSCAR CONTEXTO DO WORKSPACE (Personalidade)
    const { data: workspace, error: wsError } = await supabase
      .from('workspaces')
      .select('name, cato_mode, owner_id, financial_goals')
      .eq('id', workspaceId)
      .single();

    if (wsError || !workspace) throw new Error("Workspace não encontrado ou sem acesso.");

    const catoMode = workspace.cato_mode || 'standard';
    const workspaceName = workspace.name;

    const contextText = await buildStaticContext(supabase, workspaceId, workspace.financial_goals);

    // 6. CONSTRUÇÃO DO PROMPT (Synthesis)
    // Últimas mensagens da conversa (ver _shared/cato-history.ts).
    const conversationHistory = conversationId
      ? await loadConversationHistory(supabase, { conversationId, workspaceId })
      : "";

    const systemPrompt = buildSystemPrompt(catoMode, workspaceName, contextText, conversationHistory, memberRole);

    // 7. GERENCIAMENTO DE HISTÓRICO (PostgreSQL)
    let conversationRecord;

    if (conversationId) {
      // Buscar conversa existente
      const { data } = await supabase
        .from('chat_conversations')
        .select('id')
        .eq('id', conversationId)
        .eq('workspace_id', workspaceId)
        .single();
      conversationRecord = data;
    }

    if (!conversationRecord) {
      // Criar nova conversa
      const { data, error } = await supabase
        .from('chat_conversations')
        .insert({
          workspace_id: workspaceId,
          title: promptText.substring(0, 50) + (promptText.length > 50 ? '...' : '')
        })
        .select('id')
        .single();

      if (error) throw error;
      conversationRecord = data;
    }

    const finalConversationId = conversationRecord.id;

    // Salvar pergunta do usuário
    await supabase
      .from('chat_messages')
      .insert({
        conversation_id: finalConversationId,
        workspace_id: workspaceId,
        content: message || '',
        is_user: true,
        attachment_url: attachmentUrl || null,
        attachment_name: attachmentName || null
      });

    // 7d. ANEXO: monta conteúdo multimodal pro modelo (só formatos de recibo
    // — jpeg/png/webp como imagem, pdf via bloco "file"; gif fica de fora).
    // Bucket é privado (não alcançável de fora só com URL, ainda mais em dev
    // local onde SUPABASE_URL é 127.0.0.1 — o servidor do OpenRouter não
    // resolve isso) — os dois formatos vão em base64 (data: URL), recomendado
    // pelo próprio OpenRouter pra documento/imagem privados.
    // Calculado fora do "if" pra ficar disponível também na hora de gravar
    // o pending_action (mais abaixo) — precisa saber se o anexo era imagem
    // pra decidir se ele vira comprovante anexável na transação.
    const attachmentKind = attachmentUrl ? getAttachmentKind(attachmentName || attachmentUrl) : null;
    let userContent: any = promptText;
    if (attachmentUrl) {
      const kind = attachmentKind;
      try {
        if (kind === 'image' || kind === 'pdf') {
          const { data: fileBlob, error: dlErr } = await supabase.storage.from('chat-attachments').download(attachmentUrl);
          if (!dlErr && fileBlob) {
            const buf = new Uint8Array(await fileBlob.arrayBuffer());
            let binary = '';
            for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
            const base64 = btoa(binary);

            if (kind === 'image') {
              const mime = attachmentName?.toLowerCase().endsWith('.png') ? 'image/png' : attachmentName?.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/jpeg';
              userContent = [
                { type: 'text', text: promptText },
                { type: 'image_url', image_url: { url: `data:${mime};base64,${base64}` } }
              ];
            } else {
              userContent = [
                { type: 'text', text: promptText },
                { type: 'file', file: { filename: attachmentName || 'documento.pdf', file_data: `data:application/pdf;base64,${base64}` } }
              ];
            }
          }
        }
        if (userContent === promptText) {
          // formato não suportado (ex.: gif) ou falha ao ler o arquivo —
          // avisa o modelo sem fingir que "viu" o anexo.
          userContent = `${promptText}\n[Não consegui processar esse anexo — peça pro usuário descrever o conteúdo em texto se for importante pra responder.]`;
        }
      } catch (attachmentError) {
        console.error('Erro processando anexo pro modelo (seguindo sem ele):', attachmentError);
      }
    }

    // 8. GERAÇÃO DA RESPOSTA (LLM via OpenRouter, com tool calling)
    // Papel do espaço: Visualizador só consulta finanças (_shared/cato-roles.ts).
    const tools = toolsForRole(buildToolDefinitions(), memberRole);
    const toolExecutors = executorsForRole(buildToolExecutors(supabase, workspaceId, ai, { userId: user.id }), memberRole);
    const { text: catoResponse, pendingAction, uiBlocks } = await generateCatoResponseAI(systemPrompt, userContent, tools, toolExecutors, ai);

    // Carrega o anexo até a etapa de confirmação — mesmo padrão do
    // telegramPhotoFileId em channel_links.pending_action (telegram-webhook).
    // create_transaction: imagem vira comprovante (transactions.receipt_url).
    // attach_finance_file: PDF ou imagem vai pro A pagar/A receber
    // (finance_attachments, _shared/cato-reimbursements.ts).
    const carriesAttachment = pendingAction && (
      (attachmentKind === 'image' && pendingAction.action === 'create_transaction') ||
      (!!attachmentKind && pendingAction.action === 'attach_finance_file')
    );
    const pendingActionToStore = carriesAttachment
      ? { ...pendingAction, chatAttachmentUrl: attachmentUrl }
      : pendingAction;

    // Salvar resposta da IA
    await supabase
      .from('chat_messages')
      .insert({
        conversation_id: finalConversationId,
        workspace_id: workspaceId,
        content: catoResponse,
        is_user: false,
        ui_blocks: uiBlocks.length ? uiBlocks : null,
        pending_action: pendingActionToStore || null,
        pending_action_expires_at: pendingAction ? new Date(Date.now() + PENDING_TTL_MS).toISOString() : null
      });

    // chat_conversations.updated_at já é atualizado sozinho por
    // trigger_update_conversation_timestamp (after insert em chat_messages).

    return new Response(
      JSON.stringify({
        conversationId: finalConversationId,
        response: catoResponse,
        pendingAction: pendingAction || null,
        uiBlocks: uiBlocks.length ? uiBlocks : null
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error: any) {
    console.error('Fatal Error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

// Só formatos-padrão de recibo/nota: jpeg/png/webp como imagem, pdf como
// documento. GIF fica de fora de propósito (não é formato de recibo).
function getAttachmentKind(nameOrPath: string): 'image' | 'pdf' | null {
  const lower = (nameOrPath || '').toLowerCase();
  if (/\.(jpe?g|png|webp)$/.test(lower)) return 'image';
  if (/\.pdf$/.test(lower)) return 'pdf';
  return null;
}

// Anexa a mesma imagem que o usuário mandou pro Cato como comprovante da
// transação recém-criada — equivalente web do attachReceiptToTransaction
// do telegram-webhook, só que a fonte já está no nosso storage
// (chat-attachments), não precisa rebaixar de serviço externo nem
// converter formato (upload manual de comprovante em TransactionModal.vue
// também não converte, mantém o arquivo como veio).
async function attachChatReceiptToTransaction(supabase: any, workspaceId: string, transactionId: string, chatAttachmentUrl: string): Promise<void> {
  const { data: fileBlob, error: dlErr } = await supabase.storage.from('chat-attachments').download(chatAttachmentUrl);
  if (dlErr || !fileBlob) throw new Error('Não consegui reabrir o anexo do chat pra anexar na transação.');
  const ext = chatAttachmentUrl.match(/\.[a-zA-Z0-9]+$/)?.[0] || '.jpg';
  const path = `${workspaceId}/${transactionId}/${crypto.randomUUID()}${ext}`;
  const { error: uploadError } = await supabase.storage.from('receipts').upload(path, fileBlob, { contentType: fileBlob.type || 'application/octet-stream' });
  if (uploadError) throw new Error(uploadError.message);
  const { error: updateError } = await supabase.from('transactions').update({ receipt_url: path }).eq('id', transactionId);
  if (updateError) throw new Error(updateError.message);
}
