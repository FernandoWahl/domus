import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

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
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! // Necessário Service Role para RAG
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
    const { message, conversationId, workspaceId, action } = await req.json()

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
        .select('id, content, is_user, created_at')
        .eq('conversation_id', conversationId)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true });

      return new Response(
        JSON.stringify({ messages: historyMessages || [] }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 7. AÇÃO: ENVIAR MENSAGEM (fluxo original)
    if (!message || !workspaceId) {
      return new Response(JSON.stringify({ error: 'Message and workspaceId are required' }), { status: 400, headers: corsHeaders })
    }

    // 4. BUSCAR CONTEXTO DO WORKSPACE (Personalidade)
    const { data: workspace, error: wsError } = await supabase
      .from('workspaces')
      .select('name, cato_mode, owner_id')
      .eq('id', workspaceId)
      .single();

    if (wsError || !workspace) throw new Error("Workspace não encontrado ou sem acesso.");

    const catoMode = workspace.cato_mode || 'standard';
    const workspaceName = workspace.name;

    // 5. RAG PIPELINE (Retrieval)
    let contextText = "";
    
    try {
      // A. Buscar dados financeiros diretos
      const [accountsResult, cardsResult, budgetsResult] = await Promise.all([
        // Contas
        supabase
          .from('accounts')
          .select('name, type, balance, is_default, overdraft_limit')
          .eq('workspace_id', workspaceId),
        
        // Cartões de crédito
        supabase
          .from('credit_cards')
          .select('name, limit_amount, is_main, closing_day, due_day, last_4_digits')
          .eq('workspace_id', workspaceId),
        
        // Status dos orçamentos
        supabase
          .rpc('get_budget_status', { filter_workspace_id: workspaceId })
      ]);

      // B. Formatar dados financeiros diretos
      if (accountsResult.data?.length) {
        contextText += "\n### CONTAS BANCÁRIAS ATUAIS:\n";
        accountsResult.data.forEach((acc: any) => {
          const saldo = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(acc.balance);
          const tipo = acc.type === 'checking' ? 'Corrente' : acc.type === 'investment' ? 'Investimento' : 'Dinheiro';
          const principal = acc.is_default ? ' (PRINCIPAL)' : '';
          contextText += `- ${acc.name} (${tipo}): ${saldo}${principal}\n`;
          if (acc.overdraft_limit > 0) {
            const limite = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(acc.overdraft_limit);
            contextText += `  Limite Cheque Especial: ${limite}\n`;
          }
        });
      }

      if (cardsResult.data?.length) {
        contextText += "\n### CARTÕES DE CRÉDITO:\n";
        cardsResult.data.forEach((card: any) => {
          const limite = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(card.limit_amount);
          const principal = card.is_main ? ' (PRINCIPAL)' : '';
          contextText += `- ${card.name}${principal}: Limite ${limite}\n`;
          contextText += `  Fechamento: dia ${card.closing_day} | Vencimento: dia ${card.due_day}\n`;
          if (card.last_4_digits) {
            contextText += `  Final: ****${card.last_4_digits}\n`;
          }
        });
      }

      if (budgetsResult.data?.length) {
        contextText += "\n### STATUS DOS ORÇAMENTOS:\n";
        budgetsResult.data.forEach((budget: any) => {
          const usado = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(budget.used_amount || 0);
          const limite = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(budget.limit_amount);
          const percentual = Math.round((budget.used_amount || 0) / budget.limit_amount * 100);
          const status = percentual > 100 ? '🔴 ESTOURADO' : percentual > 80 ? '🟡 ATENÇÃO' : '🟢 OK';
          contextText += `- ${budget.category_name || budget.tag_name}: ${usado} de ${limite} (${percentual}%) ${status}\n`;
        });
      }

      // C. Gerar Embedding via OpenRouter para busca semântica
      const embedding = await generateEmbedding(message);
      
      if (embedding) {
        // D. Buscar Dados (Transações e Memórias) em paralelo
        const [transResult, memResult] = await Promise.all([
          supabase.rpc('search_transactions', {
            query_embedding: embedding,
            match_threshold: 0.6,
            match_count: 5,
            filter_workspace_id: workspaceId
          }),
          supabase.rpc('search_memories', {
            query_embedding: embedding,
            match_threshold: 0.65,
            match_count: 3,
            filter_workspace_id: workspaceId
          })
        ]);

        // E. Formatar Contexto Semântico
        if (memResult.data?.length) {
          contextText += "\n### MEMÓRIAS RELEVANTES (Fatos sobre o usuário):\n";
          memResult.data.forEach((m: any) => contextText += `- ${m.content} (Importância: ${m.importance})\n`);
        }

        if (transResult.data?.length) {
          contextText += "\n### HISTÓRICO FINANCEIRO RECENTE (Transações similares):\n";
          transResult.data.forEach((t: any) => {
             const val = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(t.amount);
             contextText += `- ${new Date(t.date).toLocaleDateString()}: ${t.search_text} | ${val}\n`;
          });
        }
      }
    } catch (ragError) {
      console.error('Erro no RAG (continuando sem contexto):', ragError);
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
          title: message.substring(0, 50) + (message.length > 50 ? '...' : '')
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
        content: message,
        is_user: true
      });

    // 8. GERAÇÃO DA RESPOSTA (LLM via OpenRouter)
    const catoResponse = await generateCatoResponseAI(message, systemPrompt);

    // Salvar resposta da IA
    await supabase
      .from('chat_messages')
      .insert({
        conversation_id: finalConversationId,
        workspace_id: workspaceId,
        content: catoResponse,
        is_user: false
      });

    return new Response(
      JSON.stringify({
        conversationId: finalConversationId,
        response: catoResponse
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

// ============================================================================
// FUNÇÕES AUXILIARES
// ============================================================================

/**
 * 1. Constrói o System Prompt com base no Modo, Contexto RAG e Histórico
 */
function buildSystemPrompt(mode: string, workspaceName: string, ragContext: string, conversationHistory: string = ""): string {
  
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

    === DADOS REAIS DO BANCO DE DADOS (CONTEXTO) ===
    ${ragContext || "Nenhum dado específico encontrado para esta consulta no banco de dados."}
    ================================================

    ${conversationHistory}

    INSTRUÇÕES FINAIS:
    1. Responda ESTRITAMENTE de acordo com a PERSONALIDADE acima.
    2. Use os DADOS REAIS para embasar sua resposta. Cite valores e datas se estiverem no contexto.
    3. Se o usuário perguntar algo que NÃO está no contexto, diga que não sabe ou dê uma resposta genérica sobre finanças, mas NUNCA invente números do usuário.
    4. Mantenha a resposta concisa (máximo 3 parágrafos curtos), a menos que solicitado o contrário.
  `;
}

/**
 * 2. Gera Embeddings usando OpenRouter (openai/text-embedding-3-small)
 */
async function generateEmbedding(text: string): Promise<number[] | null> {
  try {
    if (!text || typeof text !== 'string') return null;
    const cleanText = text.replace(/\n/g, ' ').trim();
    if (!cleanText) return null;

    const response = await fetch('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('OPENROUTER_API_KEY')}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://cato-app.com',
        'X-Title': 'Cato AI',
      },
      body: JSON.stringify({
        model: 'openai/text-embedding-3-small', 
        input: cleanText
      })
    });

    if (!response.ok) {
      console.error(`Erro OpenRouter Embeddings (${response.status}):`, await response.text());
      return null;
    }

    const data = await response.json();
    if (data?.data?.[0]?.embedding) {
      return data.data[0].embedding;
    }
    return null;
  } catch (e) {
    console.error('Falha crítica ao gerar embedding:', e);
    return null;
  }
}

/**
 * 3. Gera Resposta do Chat usando OpenRouter (LLM)
 */
async function generateCatoResponseAI(message: string, systemPrompt: string): Promise<string> {
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('OPENROUTER_API_KEY')}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://cato-app.com',
        'X-Title': 'Cato AI',
      },
      body: JSON.stringify({
        model: Deno.env.get('OPENROUTER_MODEL') ?? 'google/gemini-2.5-flash',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message }
        ],
        temperature: 0.7, // Balanço entre criatividade (para o sarcasmo) e precisão
        max_tokens: 500
      })
    });

    if (!response.ok) throw new Error(`OpenRouter error: ${response.status}`);
    
    const data = await response.json();
    return data.choices?.[0]?.message?.content || "Desculpe, meus pergaminhos digitais estão ilegíveis no momento.";
    
  } catch (error) {
    console.error('Erro na API de Chat:', error);
    return "Estou temporariamente incapaz de acessar a rede neural. Tente novamente em instantes.";
  }
}