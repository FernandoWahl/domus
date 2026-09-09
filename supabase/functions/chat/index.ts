import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { getWorkspaceOpenRouterKey, logAIUsage, notConfiguredResponse, extractUsage } from "../_shared/openrouter.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Qwen primeiro (mais barato, providers mais estáveis), GLM como fallback
// nativo da OpenRouter (campo "models", tentado em ordem) se o Qwen falhar
// ou não seguir bem o tool-calling numa conversa mais complexa.
const MODELS = ['qwen/qwen3.5-9b', 'z-ai/glm-5.3-flash'];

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
    const { message, conversationId, workspaceId, action, attachmentUrl, attachmentName, actionType, payload, card } = await req.json()

    // 5. Autorização: usuário precisa ser membro do workspaceId informado
    //    (checagem única, cobre tanto get_history quanto o fluxo principal)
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
    // clicou "Confirmar" no cartão de proposta do chat. payload já vem com
    // ids resolvidos (não nomes) do passo de proposta (propose_*); aqui só
    // grava de verdade. Nunca chamado direto pelo modelo.
    if (action === 'execute_action' && workspaceId && actionType) {
      const commitHandlers = buildCommitHandlers(supabase, workspaceId);
      const handler = commitHandlers[actionType];
      if (!handler) {
        return new Response(JSON.stringify({ error: `Ação "${actionType}" desconhecida.` }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      try {
        const resultText = await handler(payload || {});
        // Reaproveita o card que veio da proposta (propose_*) pra também
        // persistir/mostrar o resultado como cartão, só marcando concluído.
        const resultUiBlocks = card ? [{ type: 'card', ...card, footer: card.footer || 'Registrado com sucesso.' }] : null;
        if (conversationId) {
          await supabase.from('chat_messages').insert({
            conversation_id: conversationId,
            workspace_id: workspaceId,
            content: resultText,
            is_user: false,
            ui_blocks: resultUiBlocks
          });
        }
        return new Response(JSON.stringify({ response: resultText, uiBlocks: resultUiBlocks }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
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

    // Cato é 100% dependente de IA — sem chave configurada pro workspace,
    // nem tenta montar contexto/prompt. Front trata esse erro como "bloqueado,
    // configure sua chave" (ver workspaceStore.hasOpenRouterKey).
    const openRouterKey = await getWorkspaceOpenRouterKey(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      workspaceId,
    )
    if (!openRouterKey) {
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

    // 5. CONTEXTO ESTÁTICO — dado barato e quase sempre relevante, mandado em
    // toda chamada (contas, cartões+fatura atual/próxima, orçamentos,
    // assinaturas, patrimônio, objetivos). Perguntas mais específicas
    // (transação exata, total por categoria/tag, fatura de outro mês) usam
    // as TOOLS abaixo — o modelo pede o dado exato em vez da gente adivinhar
    // de antemão o que incluir (contexto fixo não escala pra pergunta livre).
    let contextText = "";

    try {
      const nowForBalance = new Date();
      const currentMonthDate = `${nowForBalance.getFullYear()}-${String(nowForBalance.getMonth() + 1).padStart(2, '0')}-01`;

      const [accountsResult, cardsResult, budgetsResult, subscriptionsResult, balancesResult] = await Promise.all([
        supabase
          .from('accounts')
          .select('id, name, type, is_default, overdraft_limit')
          .eq('workspace_id', workspaceId)
          .eq('archived', false),

        supabase
          .from('credit_cards')
          .select('id, name, limit_amount, is_main, closing_day, due_day, last_4_digits')
          .eq('workspace_id', workspaceId)
          .eq('archived', false),

        supabase
          .rpc('get_budget_status', { filter_workspace_id: workspaceId }),

        supabase
          .from('subscriptions')
          .select('name, amount, frequency, next_due_date')
          .eq('workspace_id', workspaceId)
          .eq('active', true),

        // accounts.balance é uma coluna morta (nunca é escrita por trigger
        // nenhum) — o saldo real é sempre calculado a partir das transações,
        // igual a tela de Contas faz. Sem isso o Cato informava saldo 0 pra
        // toda conta.
        supabase
          .rpc('get_balances_for_month', { p_month: currentMonthDate, p_workspace_id: workspaceId })
      ]);

      const saldoAtualByAccountId = Object.fromEntries(
        (balancesResult.data || []).map((r: any) => [r.account_id, Number(r.saldo_atual) || 0])
      );

      if (accountsResult.data?.length) {
        contextText += "\n### CONTAS BANCÁRIAS ATUAIS:\n";
        accountsResult.data.forEach((acc: any) => {
          const saldoValor = saldoAtualByAccountId[acc.id] ?? 0;
          const saldo = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(saldoValor);
          const tipo = acc.type === 'checking' ? 'Corrente' : acc.type === 'investment' ? 'Investimento' : 'Dinheiro';
          const principal = acc.is_default ? ' (PRINCIPAL)' : '';
          contextText += `- ${acc.name} (${tipo}): ${saldo}${principal}\n`;
          if (acc.overdraft_limit > 0) {
            const limite = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(acc.overdraft_limit);
            contextText += `  Limite Cheque Especial: ${limite}\n`;
          }
        });
      }

      // Fatura atual (status='open' mais recente) + próxima (se já existir —
      // parcelamento/assinatura já lançados; "estimativa" = o que já está
      // lançado, não previsão estatística).
      let totalOpenInvoices = 0;
      if (cardsResult.data?.length) {
        contextText += "\n### CARTÕES DE CRÉDITO:\n";
        const cardIds = cardsResult.data.map((c: any) => c.id);
        const { data: invoices } = await supabase
          .from('invoices')
          .select('credit_card_id, month, year, status, total_amount, due_date')
          .in('credit_card_id', cardIds)
          .order('year', { ascending: false })
          .order('month', { ascending: false });

        cardsResult.data.forEach((card: any) => {
          const limite = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(card.limit_amount);
          const principal = card.is_main ? ' (PRINCIPAL)' : '';
          contextText += `- ${card.name}${principal}: Limite ${limite}\n`;
          contextText += `  Fechamento: dia ${card.closing_day} | Vencimento: dia ${card.due_day}\n`;
          if (card.last_4_digits) contextText += `  Final: ****${card.last_4_digits}\n`;

          const cardInvoices = (invoices || []).filter((i: any) => i.credit_card_id === card.id);
          const current = cardInvoices.find((i: any) => i.status === 'open') || cardInvoices[0];
          if (current) {
            const total = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(current.total_amount);
            contextText += `  Fatura atual (${current.month}/${current.year}, ${current.status}): ${total}\n`;
            if (current.status === 'open') totalOpenInvoices += Number(current.total_amount);

            const nextMonth = current.month === 12 ? 1 : current.month + 1;
            const nextYear = current.month === 12 ? current.year + 1 : current.year;
            const next = cardInvoices.find((i: any) => i.month === nextMonth && i.year === nextYear);
            const nextTotal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(next?.total_amount || 0);
            contextText += `  Fatura de ${nextMonth}/${nextYear} (o que já está lançado, não é previsão): ${nextTotal}\n`;
          }
        });
      }

      if (budgetsResult.data?.length) {
        contextText += "\n### STATUS DOS ORÇAMENTOS:\n";
        budgetsResult.data.forEach((budget: any) => {
          // get_budget_status devolve current_spent/amount_limit/name (não
          // used_amount/limit_amount/category_name/tag_name) — nomes errados
          // aqui geravam "R$ NaN" / "undefined" em toda resposta sobre orçamento.
          const usadoValor = Number(budget.current_spent) || 0;
          const limiteValor = Number(budget.amount_limit) || 0;
          const usado = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(usadoValor);
          const limite = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(limiteValor);
          const percentual = limiteValor > 0 ? Math.round((usadoValor / limiteValor) * 100) : 0;
          const status = percentual > 100 ? '🔴 ESTOURADO' : percentual > 80 ? '🟡 ATENÇÃO' : '🟢 OK';
          contextText += `- ${budget.name}: ${usado} de ${limite} (${percentual}%) ${status}\n`;
        });
      }

      if (subscriptionsResult.data?.length) {
        contextText += "\n### ASSINATURAS ATIVAS:\n";
        subscriptionsResult.data.forEach((sub: any) => {
          const valor = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(sub.amount);
          const freq = sub.frequency === 'monthly' ? 'mensal' : sub.frequency === 'yearly' ? 'anual' : sub.frequency === 'weekly' ? 'semanal' : sub.frequency;
          contextText += `- ${sub.name}: ${valor} (${freq}), próximo vencimento ${new Date(sub.next_due_date).toLocaleDateString('pt-BR')}\n`;
        });
      }

      if (workspace.financial_goals) {
        contextText += `\n### OBJETIVOS FINANCEIROS DO USUÁRIO:\n${workspace.financial_goals}\n`;
      }

      const totalBalance = Object.values(saldoAtualByAccountId).reduce((sum: number, v: number) => sum + v, 0);
      const patrimonio = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totalBalance - totalOpenInvoices);
      contextText += `\n### PATRIMÔNIO LÍQUIDO ESTIMADO (saldo das contas − faturas em aberto): ${patrimonio}\n`;
    } catch (contextError) {
      console.error('Erro montando contexto estático (continuando sem ele):', contextError);
    }

    // 6. CONSTRUÇÃO DO PROMPT (Synthesis)
    let conversationHistory = "";

    // Buscar histórico da conversa atual (últimas 10 mensagens)
    if (conversationId) {
      const { data: historyMessages } = await supabase
        .from('chat_messages')
        .select('content, is_user, created_at')
        .eq('conversation_id', conversationId)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true })
        .limit(10);

      if (historyMessages?.length) {
        conversationHistory = "\n### HISTÓRICO DA CONVERSA ATUAL:\n";
        historyMessages.forEach((msg: any) => {
          const speaker = msg.is_user ? "Usuário" : "Cato";
          conversationHistory += `${speaker}: ${msg.content}\n`;
        });
        conversationHistory += "\n";
      }
    }

    const systemPrompt = buildSystemPrompt(catoMode, workspaceName, contextText, conversationHistory);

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
    let userContent: any = promptText;
    if (attachmentUrl) {
      const kind = getAttachmentKind(attachmentName || attachmentUrl);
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
    const tools = buildToolDefinitions();
    const toolExecutors = buildToolExecutors(supabase, workspaceId);
    const { text: catoResponse, pendingAction, uiBlocks } = await generateCatoResponseAI(systemPrompt, userContent, tools, toolExecutors, openRouterKey, workspaceId);

    // Salvar resposta da IA
    await supabase
      .from('chat_messages')
      .insert({
        conversation_id: finalConversationId,
        workspace_id: workspaceId,
        content: catoResponse,
        is_user: false,
        ui_blocks: uiBlocks.length ? uiBlocks : null,
        pending_action: pendingAction || null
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

// ============================================================================
// SYSTEM PROMPT
// ============================================================================

function buildSystemPrompt(mode: string, workspaceName: string, staticContext: string, conversationHistory: string = ""): string {

  let personalityInstruction = "";

  switch (mode) {
    case 'sarcastic':
      personalityInstruction = `
        MODO ATUAL: SARCASTIC (O "Chicote")
        PERSONALIDADE: Ácido, Irônico, Engraçado e Julgador.
        DIRETRIZ: Não tenha piedade com gastos supérfluos. Zombe de decisões ruins com elegância.
        EXEMPLO: "Parabéns! Mais R$ 500 em Lazer. Se o objetivo era falir com estilo, você está no caminho certo."
      `;
      break;

    case 'mentor':
      personalityInstruction = `
        MODO ATUAL: MENTOR (O Educador)
        PERSONALIDADE: Encorajador, Didático, Paciente e Protetor.
        DIRETRIZ: Foque no longo prazo. Explique conceitos financeiros. Se houver erro, mostre como corrigir gentilmente.
        EXEMPLO: "Notei um gasto alto aqui. Lembre-se do nosso objetivo de viagem. Que tal economizarmos na próxima semana?"
      `;
      break;

    case 'standard':
    default:
      personalityInstruction = `
        MODO ATUAL: STANDARD (O Auditor)
        PERSONALIDADE: Profissional, Conciso, Objetivo, Estóico.
        DIRETRIZ: Foque apenas nos números e fatos. Sem piadas, sem lições de moral longas. Eficiência máxima.
        EXEMPLO: "Você gastou R$ 500. Isso representa 10% da sua renda mensal. Seu saldo atual permite esta despesa."
      `;
      break;
  }

  return `
    Você é Cato, a IA financeira do sistema "Domus". Você está auditando a casa "${workspaceName}".

    ${personalityInstruction}

    === CONTEXTO GERAL (sempre atual, mas não cobre tudo) ===
    ${staticContext || "Nenhum dado geral disponível."}
    ================================================

    ${conversationHistory}

    FERRAMENTAS DE LEITURA: consultam o banco real (transações, categorias, tags,
    resumo de conta por mês, faturas de cartão). Use-as SEMPRE que a pergunta pedir
    algo que não está no CONTEXTO GERAL acima — último gasto, maior gasto, gasto
    numa categoria/tag/período específico, fatura de um mês passado, resumo de
    conta específica, etc. Se não tiver certeza do nome exato de categoria/tag
    que o usuário mencionou, chame list_categories/list_tags primeiro. NUNCA
    invente número — se a ferramenta não achar nada, diga que não encontrou.

    FERRAMENTAS DE ESCRITA (propose_*): criar/editar/apagar transação, categoria,
    tag ou assinatura NUNCA acontece direto — só existe a ferramenta "propose_*",
    que resolve os dados e devolve um resumo, sem gravar nada ainda. Depois de
    chamar uma propose_*, sua resposta em TEXTO deve ser a pergunta de confirmação
    pro usuário, resumindo exatamente o que vai acontecer (valor, data, categoria,
    conta/cartão) — o app mostra um botão de Confirmar/Cancelar pra ele, você não
    executa nada, só pergunta. Se a propose_* devolver "error" (categoria não
    encontrada, ambígua, categoria em uso ao tentar apagar, etc.), explique o
    problema em vez de inventar uma solução. Editar/apagar transação exige achar
    o registro certo primeiro com query_transactions (leitura) pra pegar o id.

    FERRAMENTAS DE APRESENTAÇÃO (render_card, render_choices): use quando a resposta
    tiver números que ficam mais claros em cartão (resumo de gasto, status de
    orçamento, total de fatura, saldos) ou quando você está oferecendo uma escolha
    clara entre poucas opções (ex: qual cartão, qual categoria). Chame a ferramenta
    ALÉM de escrever sua resposta em texto — nunca troque a explicação por só o
    cartão/botões. MAS quando usar render_card, o texto deve ser um resumo CURTO
    (1-2 frases: conclusão, alerta ou próximo passo) — NUNCA repita item por item
    os mesmos números/linhas que já estão no card, isso duplica a informação. O
    card é que carrega o detalhe linha a linha; o texto só contextualiza. Não
    abuse: só use render_card/render_choices pra números/decisões que realmente
    se beneficiam de visual, não em toda resposta.

    ANEXO: se o usuário mandou uma imagem ou PDF junto da mensagem, ele já está
    no seu contexto de visão (você "vê" o conteúdo de verdade, não é descrição).
    Se parecer recibo/nota fiscal/comprovante de compra, extraia estabelecimento,
    valor e data (se não der pra ler a data, use hoje) e chame propose_create_transaction
    com esses dados — deixe claro na confirmação que os dados foram lidos do anexo
    e podem precisar de ajuste. Se não for recibo (print de extrato, documento,
    gráfico), só use como contexto visual pra responder, sem propor nada.

    INSTRUÇÕES FINAIS:
    1. Responda ESTRITAMENTE de acordo com a PERSONALIDADE acima.
    2. Use dados REAIS (contexto ou ferramentas) pra embasar a resposta. Cite valores e datas.
    3. Mantenha a resposta concisa (máximo 3 parágrafos curtos), a menos que solicitado o contrário.
  `;
}

// ============================================================================
// TOOLS — definições (schema OpenAI-compatible) e execução
// ============================================================================

function buildToolDefinitions() {
  const dateProp = { type: 'string', description: 'Data no formato YYYY-MM-DD' };
  return [
    {
      type: 'function',
      function: {
        name: 'list_categories',
        description: 'Lista todas as categorias (e subcategorias) disponíveis, com nome exato e tipo (income/expense).',
        parameters: { type: 'object', properties: {}, required: [] }
      }
    },
    {
      type: 'function',
      function: {
        name: 'list_tags',
        description: 'Lista todas as tags disponíveis no workspace, com nome exato.',
        parameters: { type: 'object', properties: {}, required: [] }
      }
    },
    {
      type: 'function',
      function: {
        name: 'query_transactions',
        description: 'Busca transações individuais com filtros livres, retorna cada uma com categoria/conta/cartão/tags já resolvidos. Use pra "último gasto" (order_by=date_desc, limit=1), "maior gasto do mês" (start_date/end_date do mês + order_by=amount_desc, limit=1), transações pendentes (done=false), transferências (type=transfer), etc.',
        parameters: {
          type: 'object',
          properties: {
            start_date: dateProp,
            end_date: dateProp,
            type: { type: 'string', enum: ['income', 'expense', 'transfer'] },
            category_name: { type: 'string', description: 'Nome (ou parte do nome) de uma categoria' },
            tag_name: { type: 'string', description: 'Nome (ou parte do nome) de uma tag' },
            account_name: { type: 'string', description: 'Nome (ou parte do nome) de uma conta bancária' },
            credit_card_name: { type: 'string', description: 'Nome (ou parte do nome) de um cartão de crédito' },
            merchant_search: { type: 'string', description: 'Busca por texto no nome do estabelecimento/descrição' },
            done: { type: 'boolean', description: 'true = só confirmadas, false = só pendentes' },
            order_by: { type: 'string', enum: ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'], description: 'Padrão: date_desc' },
            limit: { type: 'integer', description: 'Máximo de resultados, até 50. Padrão 10.' }
          },
          required: []
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_spending_total',
        description: 'Soma o valor total (e conta quantas transações) com os mesmos filtros de query_transactions, sem limite de linhas — use pra "quanto gastei/recebi com X" em vez de somar uma lista manualmente. Omitir start_date/end_date = histórico completo.',
        parameters: {
          type: 'object',
          properties: {
            start_date: dateProp,
            end_date: dateProp,
            type: { type: 'string', enum: ['income', 'expense', 'transfer'] },
            category_name: { type: 'string' },
            tag_name: { type: 'string' },
            account_name: { type: 'string' },
            credit_card_name: { type: 'string' }
          },
          required: []
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_category_spending_summary',
        description: 'Retorna o total gasto em CADA categoria num mês específico (padrão: mês atual) — pra visão geral tipo "como estão meus gastos por categoria".',
        parameters: {
          type: 'object',
          properties: {
            month: { type: 'integer', description: '1-12, padrão mês atual' },
            year: { type: 'integer', description: 'padrão ano atual' }
          },
          required: []
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_account_monthly_summary',
        description: 'Resumo financeiro de uma conta (ou todas) num mês: receitas, despesas, transferências de entrada/saída, saldo do mês e saldo acumulado até ali.',
        parameters: {
          type: 'object',
          properties: {
            account_name: { type: 'string', description: 'Se omitido, retorna todas as contas' },
            month: { type: 'integer' },
            year: { type: 'integer' }
          },
          required: []
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_credit_card_invoices',
        description: 'Lista faturas (passadas e futuras) de um cartão de crédito, com total, status, vencimento e quanto já foi pago/estornado de cada uma.',
        parameters: {
          type: 'object',
          properties: {
            card_name: { type: 'string', description: 'Se omitido, considera todos os cartões' },
            months_back: { type: 'integer', description: 'Quantos meses passados incluir, padrão 3' },
            months_forward: { type: 'integer', description: 'Quantos meses futuros incluir, padrão 1' }
          },
          required: []
        }
      }
    },

    // ---- ESCRITA (propose_* — nunca grava direto, só resolve e valida) ----
    {
      type: 'function',
      function: {
        name: 'propose_create_transaction',
        description: 'Propõe criar uma despesa ou receita simples (não parcela, não transfere entre contas). Retorna um resumo pro usuário confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['expense', 'income'] },
            amount: { type: 'number', description: 'Valor, sempre positivo' },
            date: dateProp,
            merchant_name: { type: 'string', description: 'Nome do estabelecimento/descrição' },
            category_name: { type: 'string' },
            account_name: { type: 'string', description: 'Conta bancária — use isso OU credit_card_name, nunca os dois' },
            credit_card_name: { type: 'string' },
            tag_names: { type: 'array', items: { type: 'string' } },
            notes: { type: 'string' }
          },
          required: ['type', 'amount', 'merchant_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_update_transaction',
        description: 'Propõe editar uma transação existente (achada antes via query_transactions). Só inclua os campos que devem mudar.',
        parameters: {
          type: 'object',
          properties: {
            transaction_id: { type: 'string', description: 'id retornado por query_transactions' },
            amount: { type: 'number' },
            date: dateProp,
            merchant_name: { type: 'string' },
            category_name: { type: 'string' },
            done: { type: 'boolean' },
            notes: { type: 'string' }
          },
          required: ['transaction_id']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_delete_transaction',
        description: 'Propõe apagar uma transação existente (achada antes via query_transactions).',
        parameters: {
          type: 'object',
          properties: { transaction_id: { type: 'string' } },
          required: ['transaction_id']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_category',
        description: 'Propõe criar uma categoria (ou subcategoria, se parent_name for informado).',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            type: { type: 'string', enum: ['income', 'expense'] },
            parent_name: { type: 'string', description: 'Categoria-pai, opcional' }
          },
          required: ['name', 'type']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_rename_category',
        description: 'Propõe renomear uma categoria existente.',
        parameters: {
          type: 'object',
          properties: {
            category_name: { type: 'string' },
            type: { type: 'string', enum: ['income', 'expense'] },
            new_name: { type: 'string' }
          },
          required: ['category_name', 'type', 'new_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_delete_category',
        description: 'Propõe apagar uma categoria. Recusa (com motivo) se ela tiver transação, orçamento ou subcategoria vinculada.',
        parameters: {
          type: 'object',
          properties: {
            category_name: { type: 'string' },
            type: { type: 'string', enum: ['income', 'expense'] }
          },
          required: ['category_name', 'type']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_tag',
        description: 'Propõe criar uma tag nova.',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            color: { type: 'string', description: 'Cor hex, opcional' }
          },
          required: ['name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_rename_tag',
        description: 'Propõe renomear uma tag existente.',
        parameters: {
          type: 'object',
          properties: { tag_name: { type: 'string' }, new_name: { type: 'string' } },
          required: ['tag_name', 'new_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_delete_tag',
        description: 'Propõe apagar uma tag (remove ela de qualquer transação vinculada).',
        parameters: {
          type: 'object',
          properties: { tag_name: { type: 'string' } },
          required: ['tag_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_subscription',
        description: 'Propõe criar uma assinatura/recorrência nova.',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            amount: { type: 'number' },
            frequency: { type: 'string', enum: ['monthly', 'yearly', 'weekly'] },
            next_due_date: dateProp,
            account_name: { type: 'string' },
            credit_card_name: { type: 'string' },
            category_name: { type: 'string' }
          },
          required: ['name', 'amount', 'frequency', 'next_due_date']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_update_subscription',
        description: 'Propõe editar uma assinatura existente — inclui pausar (active=false) e reativar (active=true).',
        parameters: {
          type: 'object',
          properties: {
            subscription_name: { type: 'string' },
            amount: { type: 'number' },
            active: { type: 'boolean' },
            next_due_date: dateProp,
            category_name: { type: 'string' }
          },
          required: ['subscription_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_delete_subscription',
        description: 'Propõe apagar uma assinatura existente.',
        parameters: {
          type: 'object',
          properties: { subscription_name: { type: 'string' } },
          required: ['subscription_name']
        }
      }
    },
    // ---- APRESENTAÇÃO (não gravam nada, só instruem a UI a renderizar) ----
    {
      type: 'function',
      function: {
        name: 'render_card',
        description: 'Renderiza um cartão visual com números/resumo (gasto por categoria, status de orçamento, total de fatura, saldo de conta). Chame isso ALÉM da sua resposta em texto, nunca no lugar dela — a resposta em texto continua sendo a explicação em linguagem natural.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            subtitle: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  value: { type: 'string', description: 'Já formatado, ex: "R$ 1.234,56" ou "68%"' },
                  color: { type: 'string', enum: ['positive', 'negative', 'neutral', 'warning'] }
                },
                required: ['label', 'value']
              }
            },
            footer: { type: 'string' }
          },
          required: ['title', 'items']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'render_choices',
        description: 'Renderiza botões de opção quando você está perguntando algo com respostas de múltipla escolha claras (ex: qual cartão, qual categoria, confirmar entre A/B). Continue fazendo a pergunta em texto normalmente — os botões só dão um atalho de clique com o texto exato que o usuário mandaria.',
        parameters: {
          type: 'object',
          properties: {
            question: { type: 'string', description: 'Repetido por clareza, opcional se já está no texto' },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: { label: { type: 'string' }, value: { type: 'string', description: 'Texto exato que deve ser enviado como se o usuário tivesse digitado' } },
                required: ['label', 'value']
              },
              minItems: 2,
              maxItems: 5
            }
          },
          required: ['options']
        }
      }
    }
  ];
}

// Resolve filtros comuns (categoria/tag/conta/cartão por nome + data/tipo/done/texto)
// numa query de transactions já iniciada. Retorna { empty: true, note } se algum
// nome não bater com nada (evita silenciosamente listar tudo por engano).
async function applyCommonTransactionFilters(supabase: any, workspaceId: string, args: any, query: any) {
  if (args.start_date) query = query.gte('date', args.start_date);
  if (args.end_date) query = query.lte('date', args.end_date);
  if (args.type) query = query.eq('type', args.type);
  if (typeof args.done === 'boolean') query = query.eq('done', args.done);
  if (args.merchant_search) query = query.ilike('merchant_name', `%${args.merchant_search}%`);

  if (args.category_name) {
    const { data: cats } = await supabase.from('categories').select('id').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).ilike('name', `%${args.category_name}%`);
    const ids = (cats || []).map((c: any) => c.id);
    if (!ids.length) return { empty: true, note: `Nenhuma categoria parecida com "${args.category_name}" encontrada.` };
    query = query.in('category_id', ids);
  }

  if (args.account_name) {
    const { data: accs } = await supabase.from('accounts').select('id').eq('workspace_id', workspaceId).ilike('name', `%${args.account_name}%`);
    const ids = (accs || []).map((a: any) => a.id);
    if (!ids.length) return { empty: true, note: `Nenhuma conta parecida com "${args.account_name}" encontrada.` };
    query = query.in('account_id', ids);
  }

  if (args.credit_card_name) {
    const { data: cards } = await supabase.from('credit_cards').select('id').eq('workspace_id', workspaceId).ilike('name', `%${args.credit_card_name}%`);
    const ids = (cards || []).map((c: any) => c.id);
    if (!ids.length) return { empty: true, note: `Nenhum cartão parecido com "${args.credit_card_name}" encontrado.` };
    query = query.in('credit_card_id', ids);
  }

  if (args.tag_name) {
    const { data: tags } = await supabase.from('tags').select('id').eq('workspace_id', workspaceId).ilike('name', `%${args.tag_name}%`);
    const tagIds = (tags || []).map((t: any) => t.id);
    if (!tagIds.length) return { empty: true, note: `Nenhuma tag parecida com "${args.tag_name}" encontrada.` };
    const { data: txTags } = await supabase.from('transaction_tags').select('transaction_id').in('tag_id', tagIds);
    const txIds = (txTags || []).map((t: any) => t.transaction_id);
    if (!txIds.length) return { empty: true };
    query = query.in('id', txIds);
  }

  return { query };
}

function buildToolExecutors(supabase: any, workspaceId: string): Record<string, (args: any) => Promise<any>> {
  return {
    list_categories: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('name, type, parent_id')
        .or(`workspace_id.eq.${workspaceId},workspace_id.is.null`)
        .order('name');
      if (error) return { error: error.message };
      return { categories: data };
    },

    list_tags: async () => {
      const { data, error } = await supabase.from('tags').select('name').eq('workspace_id', workspaceId).order('name');
      if (error) return { error: error.message };
      return { tags: data };
    },

    query_transactions: async (args: any) => {
      let query = supabase
        .from('transactions')
        .select('id, merchant_name, amount, type, date, done, installment_number, installment_total, categories(name), accounts(name), credit_cards(name)')
        .eq('workspace_id', workspaceId);

      const applied = await applyCommonTransactionFilters(supabase, workspaceId, args, query);
      if (applied.empty) return { transactions: [], note: applied.note };
      query = applied.query;

      const orderMap: Record<string, [string, boolean]> = {
        date_desc: ['date', false], date_asc: ['date', true],
        amount_desc: ['amount', false], amount_asc: ['amount', true],
      };
      const [col, asc] = orderMap[args.order_by] || orderMap.date_desc;
      query = query.order(col, { ascending: asc }).limit(Math.min(Number(args.limit) || 10, 50));

      const { data, error } = await query;
      if (error) return { error: error.message };

      const ids = (data || []).map((t: any) => t.id);
      const tagsByTx: Record<string, string[]> = {};
      if (ids.length) {
        const { data: txTagRows } = await supabase.from('transaction_tags').select('transaction_id, tags(name)').in('transaction_id', ids);
        (txTagRows || []).forEach((row: any) => {
          if (!tagsByTx[row.transaction_id]) tagsByTx[row.transaction_id] = [];
          if (row.tags?.name) tagsByTx[row.transaction_id].push(row.tags.name);
        });
      }

      return {
        transactions: (data || []).map((t: any) => ({
          date: t.date,
          merchant_name: t.merchant_name,
          amount: t.amount,
          type: t.type,
          done: t.done,
          category_name: t.categories?.name || null,
          account_name: t.accounts?.name || null,
          credit_card_name: t.credit_cards?.name || null,
          tags: tagsByTx[t.id] || [],
          installment_number: t.installment_number,
          installment_total: t.installment_total,
        }))
      };
    },

    get_spending_total: async (args: any) => {
      let query = supabase.from('transactions').select('amount').eq('workspace_id', workspaceId);
      const applied = await applyCommonTransactionFilters(supabase, workspaceId, args, query);
      if (applied.empty) return { total_amount: 0, count: 0, note: applied.note };
      const { data, error } = await applied.query.limit(5000);
      if (error) return { error: error.message };
      const total = (data || []).reduce((sum: number, t: any) => sum + Number(t.amount), 0);
      return { total_amount: Math.round(total * 100) / 100, count: (data || []).length };
    },

    get_category_spending_summary: async (args: any) => {
      const now = new Date();
      const month = args.month || (now.getMonth() + 1);
      const year = args.year || now.getFullYear();
      const monthDate = `${year}-${String(month).padStart(2, '0')}-01`;

      const { data, error } = await supabase.rpc('get_monthly_category_spending', { p_workspace_id: workspaceId, p_month: monthDate });
      if (error) return { error: error.message };
      if (!data?.length) return { month, year, categories: [] };

      const ids = data.map((d: any) => d.category_id);
      const { data: cats } = await supabase.from('categories').select('id, name').in('id', ids);
      const nameById = Object.fromEntries((cats || []).map((c: any) => [c.id, c.name]));

      return {
        month, year,
        categories: data.map((d: any) => ({ category_name: nameById[d.category_id] || 'Desconhecida', total_amount: d.total_amount }))
      };
    },

    get_account_monthly_summary: async (args: any) => {
      const now = new Date();
      const month = args.month || (now.getMonth() + 1);
      const year = args.year || now.getFullYear();
      const monthDate = `${year}-${String(month).padStart(2, '0')}-01`;

      const { data, error } = await supabase.rpc('get_balances_for_month', { p_month: monthDate, p_workspace_id: workspaceId });
      if (error) return { error: error.message };

      const { data: allAccs } = await supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId);
      const nameById = Object.fromEntries((allAccs || []).map((a: any) => [a.id, a.name]));

      let rows = data || [];
      if (args.account_name) {
        const wanted = String(args.account_name).toLowerCase();
        rows = rows.filter((r: any) => (nameById[r.account_id] || '').toLowerCase().includes(wanted));
      }

      return {
        month, year,
        accounts: rows.map((r: any) => ({
          account_name: nameById[r.account_id] || 'Desconhecida',
          income: r.income,
          expenses: r.expenses,
          transfers_in: r.transfers_in,
          transfers_out: r.transfers_out,
          saldo_mensal: r.saldo_mensal,
          saldo_atual: r.saldo_atual,
        }))
      };
    },

    get_credit_card_invoices: async (args: any) => {
      let cardsQuery = supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId);
      if (args.card_name) cardsQuery = cardsQuery.ilike('name', `%${args.card_name}%`);
      const { data: cards } = await cardsQuery;
      if (!cards?.length) return { invoices: [], note: 'Nenhum cartão encontrado.' };

      const cardIds = cards.map((c: any) => c.id);
      const nameById = Object.fromEntries(cards.map((c: any) => [c.id, c.name]));

      const { data: invoices, error } = await supabase
        .from('invoices')
        .select('id, credit_card_id, month, year, status, total_amount, due_date')
        .in('credit_card_id', cardIds)
        .order('year', { ascending: false })
        .order('month', { ascending: false })
        .limit(36);
      if (error) return { error: error.message };

      const now = new Date();
      const monthsBack = args.months_back ?? 3;
      const monthsForward = args.months_forward ?? 1;
      const minKey = (now.getFullYear() * 12 + now.getMonth()) - monthsBack;
      const maxKey = (now.getFullYear() * 12 + now.getMonth()) + monthsForward;
      const filtered = (invoices || []).filter((i: any) => {
        const key = i.year * 12 + (i.month - 1);
        return key >= minKey && key <= maxKey;
      });

      const invoiceIds = filtered.map((i: any) => i.id);
      const breakdown: Record<string, { paid: number; refunded: number }> = {};
      if (invoiceIds.length) {
        const { data: credits } = await supabase
          .from('transactions')
          .select('id, invoice_id, amount')
          .eq('type', 'income')
          .in('invoice_id', invoiceIds);
        if (credits?.length) {
          const creditIds = credits.map((c: any) => c.id);
          const { data: transfers } = await supabase.from('transfers').select('destination_transaction_id').in('destination_transaction_id', creditIds);
          const paidSet = new Set((transfers || []).map((t: any) => t.destination_transaction_id));
          credits.forEach((c: any) => {
            if (!breakdown[c.invoice_id]) breakdown[c.invoice_id] = { paid: 0, refunded: 0 };
            if (paidSet.has(c.id)) breakdown[c.invoice_id].paid += Number(c.amount);
            else breakdown[c.invoice_id].refunded += Number(c.amount);
          });
        }
      }

      return {
        invoices: filtered.map((inv: any) => ({
          card_name: nameById[inv.credit_card_id],
          month: inv.month,
          year: inv.year,
          status: inv.status,
          total_amount: inv.total_amount,
          due_date: inv.due_date,
          paid: breakdown[inv.id]?.paid || 0,
          refunded: breakdown[inv.id]?.refunded || 0,
        }))
      };
    },

    // ---- ESCRITA: propose_* só resolve nomes→ids e valida, nunca grava ----
    propose_create_transaction: async (args: any) => {
      if (!args.amount || args.amount <= 0) return { error: 'Valor precisa ser maior que zero.' };
      if (!args.account_name && !args.credit_card_name) return { error: 'Preciso saber a conta ou o cartão.' };
      if (args.account_name && args.credit_card_name) return { error: 'Só pode ser conta OU cartão, não os dois.' };

      let account_id = null, credit_card_id = null, sourceLabel = '';
      if (args.account_name) {
        const { data: accs } = await supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${args.account_name}%`);
        if (!accs?.length) return { error: `Nenhuma conta parecida com "${args.account_name}".` };
        if (accs.length > 1) return { error: `Mais de uma conta bate com "${args.account_name}": ${accs.map((a: any) => a.name).join(', ')}. Seja mais específico.` };
        account_id = accs[0].id; sourceLabel = accs[0].name;
      } else {
        const { data: cards } = await supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${args.credit_card_name}%`);
        if (!cards?.length) return { error: `Nenhum cartão parecido com "${args.credit_card_name}".` };
        if (cards.length > 1) return { error: `Mais de um cartão bate com "${args.credit_card_name}": ${cards.map((c: any) => c.name).join(', ')}.` };
        credit_card_id = cards[0].id; sourceLabel = cards[0].name;
      }

      let category_id = null, categoryLabel = '';
      if (args.category_name) {
        const { data: cats } = await supabase.from('categories').select('id, name').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).eq('type', args.type).ilike('name', `%${args.category_name}%`);
        if (cats?.length) { category_id = cats[0].id; categoryLabel = cats[0].name; }
      }

      let tag_ids: string[] = [], tagLabels: string[] = [];
      if (args.tag_names?.length) {
        const { data: tags } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId);
        for (const wanted of args.tag_names) {
          const match = (tags || []).find((t: any) => t.name.toLowerCase() === String(wanted).toLowerCase());
          if (match) { tag_ids.push(match.id); tagLabels.push(match.name); }
        }
      }

      const date = args.date || new Date().toISOString().split('T')[0];
      const typeLabel = args.type === 'income' ? 'receita' : 'despesa';
      const summary = `Criar ${typeLabel} de R$ ${Number(args.amount).toFixed(2)} em "${args.merchant_name}", ${date}${categoryLabel ? `, categoria ${categoryLabel}` : ''}, na ${sourceLabel}${tagLabels.length ? `, tags: ${tagLabels.join(', ')}` : ''}.`;

      return {
        requires_confirmation: true,
        action: 'create_transaction',
        summary,
        payload: { type: args.type, amount: args.amount, date, merchant_name: args.merchant_name, notes: args.notes || null, account_id, credit_card_id, category_id, tag_ids },
        card: {
          title: `Nova ${typeLabel}`,
          items: [
            { label: 'Descrição', value: args.merchant_name },
            { label: 'Valor', value: `R$ ${Number(args.amount).toFixed(2)}`, color: args.type === 'income' ? 'positive' : 'negative' },
            { label: 'Data', value: date },
            ...(categoryLabel ? [{ label: 'Categoria', value: categoryLabel }] : []),
            { label: sourceLabel === '' ? 'Conta/Cartão' : (args.account_name ? 'Conta' : 'Cartão'), value: sourceLabel },
            ...(tagLabels.length ? [{ label: 'Tags', value: tagLabels.join(', ') }] : []),
          ]
        }
      };
    },

    propose_update_transaction: async (args: any) => {
      const { data: tx } = await supabase.from('transactions').select('id, merchant_name, amount, date, type').eq('id', args.transaction_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!tx) return { error: 'Transação não encontrada — rode query_transactions de novo pra achar o id certo.' };

      const changes: any = {};
      const parts: string[] = [];
      if (args.amount !== undefined) { changes.amount = args.amount; parts.push(`valor pra R$ ${Number(args.amount).toFixed(2)}`); }
      if (args.date) { changes.date = args.date; parts.push(`data pra ${args.date}`); }
      if (args.merchant_name) { changes.merchant_name = args.merchant_name; parts.push(`descrição pra "${args.merchant_name}"`); }
      if (typeof args.done === 'boolean') { changes.done = args.done; parts.push(args.done ? 'marcar como confirmada' : 'marcar como pendente'); }
      if (args.notes !== undefined) { changes.notes = args.notes; }
      if (args.category_name) {
        const { data: cats } = await supabase.from('categories').select('id, name').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).eq('type', tx.type).ilike('name', `%${args.category_name}%`);
        if (!cats?.length) return { error: `Nenhuma categoria parecida com "${args.category_name}" pro tipo ${tx.type}.` };
        changes.category_id = cats[0].id;
        parts.push(`categoria pra ${cats[0].name}`);
      }
      if (!Object.keys(changes).length) return { error: 'Nenhuma alteração especificada.' };

      const summary = `Alterar "${tx.merchant_name || 'transação'}" (R$ ${Number(tx.amount).toFixed(2)}, ${String(tx.date).split('T')[0]}): ${parts.join(', ')}.`;
      return {
        requires_confirmation: true, action: 'update_transaction', summary, payload: { transaction_id: tx.id, changes },
        card: {
          title: 'Alterar transação',
          subtitle: `${tx.merchant_name || 'Transação'} · R$ ${Number(tx.amount).toFixed(2)} · ${String(tx.date).split('T')[0]}`,
          items: parts.map(p => ({ label: 'Mudança', value: p }))
        }
      };
    },

    propose_delete_transaction: async (args: any) => {
      const { data: tx } = await supabase.from('transactions').select('id, merchant_name, amount, date').eq('id', args.transaction_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!tx) return { error: 'Transação não encontrada.' };
      const summary = `Apagar "${tx.merchant_name || 'transação'}" — R$ ${Number(tx.amount).toFixed(2)} em ${String(tx.date).split('T')[0]}.`;
      return {
        requires_confirmation: true, action: 'delete_transaction', summary, payload: { transaction_id: tx.id },
        card: {
          title: 'Apagar transação',
          items: [
            { label: 'Descrição', value: tx.merchant_name || 'Transação' },
            { label: 'Valor', value: `R$ ${Number(tx.amount).toFixed(2)}`, color: 'negative' },
            { label: 'Data', value: String(tx.date).split('T')[0] },
          ]
        }
      };
    },

    propose_create_category: async (args: any) => {
      if (!['income', 'expense'].includes(args.type)) return { error: 'Tipo precisa ser income ou expense.' };
      let parent_id = null, parentLabel = '';
      if (args.parent_name) {
        const { data: parents } = await supabase.from('categories').select('id, name').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).eq('type', args.type).ilike('name', `%${args.parent_name}%`);
        if (!parents?.length) return { error: `Nenhuma categoria-pai parecida com "${args.parent_name}".` };
        parent_id = parents[0].id; parentLabel = parents[0].name;
      }
      const summary = `Criar categoria "${args.name}" (${args.type === 'income' ? 'receita' : 'despesa'})${parentLabel ? `, dentro de ${parentLabel}` : ''}.`;
      return {
        requires_confirmation: true, action: 'create_category', summary, payload: { workspace_id: workspaceId, name: args.name, type: args.type, parent_id },
        card: {
          title: 'Nova categoria',
          items: [
            { label: 'Nome', value: args.name },
            { label: 'Tipo', value: args.type === 'income' ? 'Receita' : 'Despesa' },
            ...(parentLabel ? [{ label: 'Categoria-pai', value: parentLabel }] : []),
          ]
        }
      };
    },

    propose_rename_category: async (args: any) => {
      const { data: cats } = await supabase.from('categories').select('id, name').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).eq('type', args.type).ilike('name', `%${args.category_name}%`);
      if (!cats?.length) return { error: `Nenhuma categoria parecida com "${args.category_name}".` };
      if (cats.length > 1) return { error: `Mais de uma categoria bate: ${cats.map((c: any) => c.name).join(', ')}.` };
      const summary = `Renomear categoria "${cats[0].name}" pra "${args.new_name}".`;
      return {
        requires_confirmation: true, action: 'rename_category', summary, payload: { category_id: cats[0].id, new_name: args.new_name },
        card: { title: 'Renomear categoria', items: [{ label: 'De', value: cats[0].name }, { label: 'Para', value: args.new_name }] }
      };
    },

    propose_delete_category: async (args: any) => {
      const { data: cats } = await supabase.from('categories').select('id, name').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).eq('type', args.type).ilike('name', `%${args.category_name}%`);
      if (!cats?.length) return { error: `Nenhuma categoria parecida com "${args.category_name}".` };
      if (cats.length > 1) return { error: `Mais de uma categoria bate: ${cats.map((c: any) => c.name).join(', ')}.` };
      const catId = cats[0].id;

      const { count: txCount } = await supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('category_id', catId);
      const { count: budgetCount } = await supabase.from('budgets').select('id', { count: 'exact', head: true }).eq('category_id', catId);
      if ((txCount || 0) > 0 || (budgetCount || 0) > 0) {
        return { error: `Não dá pra apagar "${cats[0].name}" — tem ${txCount || 0} transação(ões) e ${budgetCount || 0} orçamento(s) usando ela.` };
      }
      const { count: childCount } = await supabase.from('categories').select('id', { count: 'exact', head: true }).eq('parent_id', catId);
      if ((childCount || 0) > 0) return { error: `Não dá pra apagar "${cats[0].name}" — tem ${childCount} subcategoria(s) dentro dela.` };

      const summary = `Apagar categoria "${cats[0].name}".`;
      return {
        requires_confirmation: true, action: 'delete_category', summary, payload: { category_id: catId, name: cats[0].name },
        card: { title: 'Apagar categoria', items: [{ label: 'Nome', value: cats[0].name }] }
      };
    },

    propose_create_tag: async (args: any) => {
      const summary = `Criar tag "${args.name}"${args.color ? ` (cor ${args.color})` : ''}.`;
      return {
        requires_confirmation: true, action: 'create_tag', summary, payload: { workspace_id: workspaceId, name: args.name, color: args.color || '#64748b' },
        card: { title: 'Nova tag', items: [{ label: 'Nome', value: args.name }, ...(args.color ? [{ label: 'Cor', value: args.color }] : [])] }
      };
    },

    propose_rename_tag: async (args: any) => {
      const { data: tags } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId).ilike('name', `%${args.tag_name}%`);
      if (!tags?.length) return { error: `Nenhuma tag parecida com "${args.tag_name}".` };
      if (tags.length > 1) return { error: `Mais de uma tag bate: ${tags.map((t: any) => t.name).join(', ')}.` };
      const summary = `Renomear tag "${tags[0].name}" pra "${args.new_name}".`;
      return {
        requires_confirmation: true, action: 'rename_tag', summary, payload: { tag_id: tags[0].id, new_name: args.new_name },
        card: { title: 'Renomear tag', items: [{ label: 'De', value: tags[0].name }, { label: 'Para', value: args.new_name }] }
      };
    },

    propose_delete_tag: async (args: any) => {
      const { data: tags } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId).ilike('name', `%${args.tag_name}%`);
      if (!tags?.length) return { error: `Nenhuma tag parecida com "${args.tag_name}".` };
      if (tags.length > 1) return { error: `Mais de uma tag bate: ${tags.map((t: any) => t.name).join(', ')}.` };
      const summary = `Apagar tag "${tags[0].name}" (remove ela de qualquer transação vinculada).`;
      return {
        requires_confirmation: true, action: 'delete_tag', summary, payload: { tag_id: tags[0].id, name: tags[0].name },
        card: { title: 'Apagar tag', items: [{ label: 'Nome', value: tags[0].name }] }
      };
    },

    propose_create_subscription: async (args: any) => {
      if (!args.account_name && !args.credit_card_name) return { error: 'Preciso saber a conta ou o cartão.' };
      if (args.account_name && args.credit_card_name) return { error: 'Só pode ser conta OU cartão, não os dois.' };
      if (!['monthly', 'yearly', 'weekly'].includes(args.frequency)) return { error: 'Frequência precisa ser monthly, yearly ou weekly.' };

      let account_id = null, credit_card_id = null, sourceLabel = '';
      if (args.account_name) {
        const { data: accs } = await supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${args.account_name}%`);
        if (!accs?.length) return { error: `Nenhuma conta parecida com "${args.account_name}".` };
        account_id = accs[0].id; sourceLabel = accs[0].name;
      } else {
        const { data: cards } = await supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${args.credit_card_name}%`);
        if (!cards?.length) return { error: `Nenhum cartão parecido com "${args.credit_card_name}".` };
        credit_card_id = cards[0].id; sourceLabel = cards[0].name;
      }

      let category_id = null, categoryLabel = '';
      if (args.category_name) {
        const { data: cats } = await supabase.from('categories').select('id, name').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).eq('type', 'expense').ilike('name', `%${args.category_name}%`);
        if (cats?.length) { category_id = cats[0].id; categoryLabel = cats[0].name; }
      }

      const freqLabel: Record<string, string> = { monthly: 'mensal', yearly: 'anual', weekly: 'semanal' };
      const summary = `Criar assinatura "${args.name}", R$ ${Number(args.amount).toFixed(2)} (${freqLabel[args.frequency]}), próximo vencimento ${args.next_due_date}, na ${sourceLabel}${categoryLabel ? `, categoria ${categoryLabel}` : ''}.`;
      return {
        requires_confirmation: true,
        action: 'create_subscription',
        summary,
        payload: { workspace_id: workspaceId, name: args.name, amount: args.amount, frequency: args.frequency, next_due_date: args.next_due_date, start_date: args.next_due_date, account_id, credit_card_id, category_id, active: true },
        card: {
          title: 'Nova assinatura',
          items: [
            { label: 'Nome', value: args.name },
            { label: 'Valor', value: `R$ ${Number(args.amount).toFixed(2)}`, color: 'negative' },
            { label: 'Frequência', value: freqLabel[args.frequency] },
            { label: 'Próximo vencimento', value: args.next_due_date },
            { label: args.account_name ? 'Conta' : 'Cartão', value: sourceLabel },
            ...(categoryLabel ? [{ label: 'Categoria', value: categoryLabel }] : []),
          ]
        }
      };
    },

    propose_update_subscription: async (args: any) => {
      const { data: subs } = await supabase.from('subscriptions').select('id, name').eq('workspace_id', workspaceId).ilike('name', `%${args.subscription_name}%`);
      if (!subs?.length) return { error: `Nenhuma assinatura parecida com "${args.subscription_name}".` };
      if (subs.length > 1) return { error: `Mais de uma assinatura bate: ${subs.map((s: any) => s.name).join(', ')}.` };
      const sub = subs[0];

      const changes: any = {};
      const parts: string[] = [];
      if (args.amount !== undefined) { changes.amount = args.amount; parts.push(`valor pra R$ ${Number(args.amount).toFixed(2)}`); }
      if (typeof args.active === 'boolean') { changes.active = args.active; parts.push(args.active ? 'reativar' : 'pausar'); }
      if (args.next_due_date) { changes.next_due_date = args.next_due_date; parts.push(`próximo vencimento pra ${args.next_due_date}`); }
      if (args.category_name) {
        const { data: cats } = await supabase.from('categories').select('id, name').or(`workspace_id.eq.${workspaceId},workspace_id.is.null`).eq('type', 'expense').ilike('name', `%${args.category_name}%`);
        if (cats?.length) { changes.category_id = cats[0].id; parts.push(`categoria pra ${cats[0].name}`); }
      }
      if (!Object.keys(changes).length) return { error: 'Nenhuma alteração especificada.' };

      const summary = `Assinatura "${sub.name}": ${parts.join(', ')}.`;
      return {
        requires_confirmation: true, action: 'update_subscription', summary, payload: { subscription_id: sub.id, changes },
        card: { title: 'Alterar assinatura', subtitle: sub.name, items: parts.map(p => ({ label: 'Mudança', value: p })) }
      };
    },

    propose_delete_subscription: async (args: any) => {
      const { data: subs } = await supabase.from('subscriptions').select('id, name').eq('workspace_id', workspaceId).ilike('name', `%${args.subscription_name}%`);
      if (!subs?.length) return { error: `Nenhuma assinatura parecida com "${args.subscription_name}".` };
      if (subs.length > 1) return { error: `Mais de uma assinatura bate: ${subs.map((s: any) => s.name).join(', ')}.` };
      const summary = `Apagar assinatura "${subs[0].name}".`;
      return {
        requires_confirmation: true, action: 'delete_subscription', summary, payload: { subscription_id: subs[0].id, name: subs[0].name },
        card: { title: 'Apagar assinatura', items: [{ label: 'Nome', value: subs[0].name }] }
      };
    },

    // items/options são arrays de objeto — o fallback de tool_call vazado
    // como texto (parseRawToolCalls) só entende pares chave/valor simples e
    // não reconstrói isso, então nesse caminho vem sempre vazio. Só cria o
    // ui_block quando tem conteúdo de verdade, senão a UI mostraria um
    // card/grupo de botões em branco.
    render_card: async (args: any) => {
      const items = Array.isArray(args.items) ? args.items.filter((i: any) => i && i.label && i.value) : [];
      if (!args.title || !items.length) return { error: 'render_card sem título ou itens suficientes — ignorado.' };
      return { ui_block: { type: 'card', title: args.title, subtitle: args.subtitle || null, items, footer: args.footer || null } };
    },
    render_choices: async (args: any) => {
      const options = Array.isArray(args.options) ? args.options.filter((o: any) => o && o.label && o.value) : [];
      if (options.length < 2) return { error: 'render_choices com menos de 2 opções válidas — ignorado.' };
      return { ui_block: { type: 'choices', question: args.question || null, options } };
    },
  };
}

// ============================================================================
// COMMIT HANDLERS — gravação de verdade, só chamados depois do usuário
// confirmar no chat (action === 'execute_action'). Recebem o payload já
// resolvido (ids, não nomes) do passo de proposta correspondente.
// ============================================================================

function buildCommitHandlers(supabase: any, workspaceId: string): Record<string, (payload: any) => Promise<string>> {
  return {
    create_transaction: async (payload: any) => {
      let invoice_id = null;
      if (payload.credit_card_id) {
        const { data: invId, error } = await supabase.rpc('get_or_create_invoice_for_card', { p_card_id: payload.credit_card_id, p_date: payload.date });
        if (error) throw new Error(error.message);
        invoice_id = invId;
      }

      const { data: tx, error: txErr } = await supabase.from('transactions').insert({
        workspace_id: workspaceId,
        type: payload.type,
        amount: payload.amount,
        date: payload.date,
        merchant_name: payload.merchant_name,
        notes: payload.notes || null,
        account_id: payload.account_id,
        credit_card_id: payload.credit_card_id,
        invoice_id,
        category_id: payload.category_id,
        done: true,
      }).select('id').single();
      if (txErr) throw new Error(txErr.message);

      if (payload.tag_ids?.length) {
        await supabase.from('transaction_tags').insert(payload.tag_ids.map((tag_id: string) => ({ transaction_id: tx.id, tag_id })));
      }

      if (invoice_id) {
        const { data: inv } = await supabase.from('invoices').select('total_amount').eq('id', invoice_id).single();
        const delta = payload.type === 'expense' ? payload.amount : -payload.amount;
        await supabase.from('invoices').update({ total_amount: Number(inv.total_amount) + delta }).eq('id', invoice_id);
      }

      return `${payload.type === 'income' ? 'Receita' : 'Despesa'} de R$ ${Number(payload.amount).toFixed(2)} criada com sucesso.`;
    },

    update_transaction: async (payload: any) => {
      const { data: before } = await supabase.from('transactions').select('amount, type, invoice_id').eq('id', payload.transaction_id).single();
      if (!before) throw new Error('Transação não encontrada.');

      const { error } = await supabase.from('transactions').update(payload.changes).eq('id', payload.transaction_id);
      if (error) throw new Error(error.message);

      if (payload.changes.amount !== undefined && before.invoice_id) {
        const diff = Number(payload.changes.amount) - Number(before.amount);
        const signedDiff = before.type === 'expense' ? diff : -diff;
        const { data: inv } = await supabase.from('invoices').select('total_amount').eq('id', before.invoice_id).single();
        if (inv) await supabase.from('invoices').update({ total_amount: Number(inv.total_amount) + signedDiff }).eq('id', before.invoice_id);
      }

      return 'Transação atualizada com sucesso.';
    },

    delete_transaction: async (payload: any) => {
      const { data: tx } = await supabase.from('transactions').select('amount, type, invoice_id').eq('id', payload.transaction_id).single();
      const { error } = await supabase.from('transactions').delete().eq('id', payload.transaction_id);
      if (error) throw new Error(error.message);

      if (tx?.invoice_id) {
        const signedAmount = tx.type === 'expense' ? -Number(tx.amount) : Number(tx.amount);
        const { data: inv } = await supabase.from('invoices').select('total_amount').eq('id', tx.invoice_id).single();
        if (inv) await supabase.from('invoices').update({ total_amount: Number(inv.total_amount) + signedAmount }).eq('id', tx.invoice_id);
      }

      return 'Transação apagada com sucesso.';
    },

    create_category: async (payload: any) => {
      const { error } = await supabase.from('categories').insert(payload);
      if (error) throw new Error(error.message);
      return `Categoria "${payload.name}" criada.`;
    },

    rename_category: async (payload: any) => {
      const { error } = await supabase.from('categories').update({ name: payload.new_name }).eq('id', payload.category_id);
      if (error) throw new Error(error.message);
      return `Categoria renomeada pra "${payload.new_name}".`;
    },

    delete_category: async (payload: any) => {
      const { error } = await supabase.from('categories').delete().eq('id', payload.category_id);
      if (error) throw new Error(error.message);
      return `Categoria "${payload.name}" apagada.`;
    },

    create_tag: async (payload: any) => {
      const { error } = await supabase.from('tags').insert(payload);
      if (error) throw new Error(error.message);
      return `Tag "${payload.name}" criada.`;
    },

    rename_tag: async (payload: any) => {
      const { error } = await supabase.from('tags').update({ name: payload.new_name }).eq('id', payload.tag_id);
      if (error) throw new Error(error.message);
      return `Tag renomeada pra "${payload.new_name}".`;
    },

    delete_tag: async (payload: any) => {
      const { error } = await supabase.from('tags').delete().eq('id', payload.tag_id);
      if (error) throw new Error(error.message);
      return `Tag "${payload.name}" apagada.`;
    },

    create_subscription: async (payload: any) => {
      const { error } = await supabase.from('subscriptions').insert(payload);
      if (error) throw new Error(error.message);
      return `Assinatura "${payload.name}" criada.`;
    },

    update_subscription: async (payload: any) => {
      const { error } = await supabase.from('subscriptions').update(payload.changes).eq('id', payload.subscription_id);
      if (error) throw new Error(error.message);
      return 'Assinatura atualizada com sucesso.';
    },

    delete_subscription: async (payload: any) => {
      const { error } = await supabase.from('subscriptions').delete().eq('id', payload.subscription_id);
      if (error) throw new Error(error.message);
      return `Assinatura "${payload.name}" apagada.`;
    },
  };
}

// ============================================================================
// LLM (OpenRouter) — loop de tool calling
// ============================================================================

// Fallback pra quando o modelo (via OpenRouter) vaza o formato nativo de tool
// call dele como texto em `content` em vez de preencher `tool_calls` — visto
// com z-ai/glm-5.3-flash emitindo algo como
// "<tool_call>nome_da_ferramenta<arg_key>k</arg_key><arg_value>v</arg_value></tool_call>"
// como resposta final. Sem isso o usuário via essa string crua na tela.
function parseRawToolCalls(text: string): { name: string; args: Record<string, string> }[] {
  const calls: { name: string; args: Record<string, string> }[] = [];
  const callRegex = /<tool_call>([\s\S]*?)<\/tool_call>/g;
  let callMatch: RegExpExecArray | null;
  while ((callMatch = callRegex.exec(text))) {
    const body = callMatch[1];
    const nameMatch = body.match(/^\s*([a-zA-Z0-9_]+)/);
    if (!nameMatch) continue;
    const args: Record<string, string> = {};
    const argRegex = /<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/g;
    let argMatch: RegExpExecArray | null;
    while ((argMatch = argRegex.exec(body))) {
      args[argMatch[1].trim()] = argMatch[2].trim();
    }
    calls.push({ name: nameMatch[1], args });
  }
  return calls;
}

interface CatoResult {
  text: string;
  pendingAction: { action: string; summary: string; payload: any; card?: any } | null;
  uiBlocks: any[];
}

async function generateCatoResponseAI(
  systemPrompt: string,
  userMessage: any,
  tools: any[],
  toolExecutors: Record<string, (args: any) => Promise<any>>,
  apiKey: string,
  workspaceId: string,
): Promise<CatoResult> {
  const messages: any[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage },
  ];

  // 4 em vez de 3: o fallback de tool_call vazado como texto (ver
  // parseRawToolCalls) consome uma rodada extra pra recuperar em vez de
  // devolver a string crua na hora — sem essa folga, consultas legítimas
  // com múltiplas tool calls passaram a bater no limite com mais frequência.
  const MAX_TOOL_ROUNDS = 4;
  let pendingAction: CatoResult['pendingAction'] = null;
  const uiBlocks: any[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://domus.fwahl.me',
          'X-Title': 'Cato AI',
        },
        body: JSON.stringify({
          models: Deno.env.get('OPENROUTER_MODEL') ? [Deno.env.get('OPENROUTER_MODEL')!] : MODELS,
          messages,
          tools,
          tool_choice: round < MAX_TOOL_ROUNDS ? 'auto' : 'none',
          temperature: 0.2,
          max_tokens: 1200,
          // O modelo tem reasoning obrigatório (não dá pra desabilitar — a API
          // rejeita com "Reasoning is mandatory"). Sem capar o effort, análise
          // de anexo (recibo/PDF) às vezes gasta os 700 tokens todo em
          // reasoning e sobra "content" vazio (finish_reason "length"), caindo
          // no fallback "Não consegui gerar uma resposta". effort:'low' zera
          // isso e garante espaço pro texto final.
          reasoning: { effort: 'low' },
          usage: { include: true },
        })
      });

      if (!response.ok) {
        console.error(`Erro OpenRouter Chat (${response.status}):`, await response.text());
        return { text: "Estou temporariamente incapaz de acessar a rede neural. Tente novamente em instantes.", pendingAction: null, uiBlocks: [] };
      }

      const data = await response.json();

      const usage = extractUsage(data)
      if (usage) {
        // await (não fire-and-forget de verdade): sem waitUntil no runtime
        // local, um insert disparado sem esperar corre risco de ser
        // cortado quando a function termina de responder.
        await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
          workspaceId,
          source: 'chat',
          ...usage,
        })
      }

      const choice = data.choices?.[0];
      const msg = choice?.message;
      if (!msg) return { text: "Desculpe, meus pergaminhos digitais estão ilegíveis no momento.", pendingAction: null, uiBlocks: [] };

      // Chamadas de tool "normais" (campo tool_calls preenchido) e o fallback
      // de chamadas vazadas como texto cru são normalizadas pro mesmo formato
      // { id, name, args } antes de executar — mesma lógica pros dois casos.
      let normalizedCalls: { id: string; name: string; args: any }[] = [];
      let assistantContentForHistory: string | null = null;

      if (msg.tool_calls?.length) {
        assistantContentForHistory = msg.content || null;
        normalizedCalls = msg.tool_calls.map((c: any) => {
          let args: any = {};
          try {
            args = c.function?.arguments ? JSON.parse(c.function.arguments) : {};
          } catch {
            args = {};
          }
          return { id: c.id, name: c.function?.name, args };
        });
      } else if (msg.content && /<tool_call>/.test(msg.content)) {
        const rawCalls = parseRawToolCalls(msg.content);
        normalizedCalls = rawCalls.map((c, i) => ({ id: `raw_${round}_${i}`, name: c.name, args: c.args }));
      }

      if (normalizedCalls.length) {
        messages.push({
          role: 'assistant',
          content: assistantContentForHistory,
          tool_calls: normalizedCalls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } }))
        });

        for (const call of normalizedCalls) {
          const fn = toolExecutors[call.name];
          let result: any;
          try {
            result = fn ? await fn(call.args) : { error: `Ferramenta "${call.name}" não existe.` };
          } catch (execError: any) {
            result = { error: execError.message || String(execError) };
          }
          if (result && result.requires_confirmation) {
            pendingAction = { action: result.action, summary: result.summary, payload: result.payload, card: result.card || null };
          }
          if (result && result.ui_block) {
            uiBlocks.push(result.ui_block);
          }
          messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
        }
        continue;
      }

      // Texto ainda tem "<tool_call>" mas não deu pra extrair nome/args —
      // não devolve a string crua pro usuário.
      if (msg.content && /<tool_call>/.test(msg.content)) {
        return { text: "Não consegui montar a resposta dessa vez — pode reformular a pergunta?", pendingAction, uiBlocks };
      }

      return { text: msg.content || "Não consegui gerar uma resposta.", pendingAction, uiBlocks };
    } catch (error) {
      console.error('Erro na API de Chat:', error);
      return { text: "Estou temporariamente incapaz de acessar a rede neural. Tente novamente em instantes.", pendingAction: null, uiBlocks: [] };
    }
  }

  return { text: "Não consegui concluir a consulta a tempo — tenta reformular a pergunta de um jeito mais direto?", pendingAction, uiBlocks };
}
