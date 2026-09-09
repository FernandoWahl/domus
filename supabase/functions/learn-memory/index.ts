import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { getWorkspaceOpenRouterKey, logAIUsage, extractUsage } from "../_shared/openrouter.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Mesmo primário+fallback do chat/index.ts — não faz sentido pagar por um
// modelo a mais só pra extrair memória quando o Cato já paga pelo Qwen.
const CATO_MODELS = ['qwen/qwen3.5-9b', 'z-ai/glm-5.3-flash']

serve(async (req) => {
  // Handle CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Autenticação: extrair e validar o JWT do usuário chamador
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

    const { message, workspaceId } = await req.json()

    if (!message || !workspaceId) {
      return new Response(JSON.stringify({ error: 'Missing data' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Autorização: usuário precisa ser membro do workspaceId informado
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

    // Fire-and-forget do ponto de vista do Chat.vue (.catch(() => {})) — se
    // não tem chave, só não extrai memória dessa mensagem, sem erro visível.
    const openRouterKey = await getWorkspaceOpenRouterKey(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      workspaceId,
    )
    if (!openRouterKey) {
      return new Response(JSON.stringify({ extracted: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // 1. O PROMPT DO ANALISTA DE MEMÓRIA
    // Instruímos a IA a ser um extrator de fatos estrito.
    const systemPrompt = `
      Você é um Extrator de Memórias para um Assistente Financeiro.
      Sua função é analisar a mensagem do usuário e extrair FATOS RELEVANTES de longo prazo.
      
      O QUE EXTRAIR:
      - Objetivos Financeiros (ex: "Quero comprar um carro", "Vou casar").
      - Preferências (ex: "Odeio taxas", "Sou conservador nos investimentos").
      - Detalhes Pessoais (ex: "Tenho 2 filhos", "Moro em SP").
      - Mudanças de Vida (ex: "Mudei de emprego", "Fui promovido").

      O QUE IGNORAR:
      - Perguntas simples ("Quanto gastei?", "Qual meu saldo?").
      - Cumprimentos ("Oi", "Bom dia").
      - Reclamações momentâneas sem contexto.

      SAÍDA ESPERADA (JSON APENAS):
      Retorne um array de objetos JSON. Se nada for relevante, retorne um array vazio [].
      Formato: [{"content": "O usuário planeja casar em dezembro de 2025", "importance": 5}]
      A importância vai de 1 (trivial) a 5 (vital).
    `;

    // 2. CHAMADA AO OPENROUTER
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://domus.fwahl.me',
        'X-Title': 'Cato Memory Learner',
      },
      body: JSON.stringify({
        models: CATO_MODELS, // mesmo modelo (+fallback) do resto do Cato — ver chat/index.ts
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message }
        ],
        temperature: 0.1, // Baixa temperatura para ser preciso e não alucinar fatos
        response_format: { type: "json_object" }, // Força JSON se o modelo suportar
        usage: { include: true },
      })
    });

    if (!response.ok) {
      console.error('Erro OpenRouter Learning:', await response.text());
      return new Response(JSON.stringify({ error: 'AI Error' }), { status: 500 });
    }

    const data = await response.json();

    const usage = extractUsage(data)
    if (usage) {
      await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
        workspaceId,
        source: 'learn-memory',
        ...usage,
      })
    }
    let memories = [];
    
    try {
      // Tenta limpar o JSON caso a IA mande texto em volta (ex: ```json ... ```)
      const rawContent = data.choices[0]?.message?.content || "[]";
      const cleanJson = rawContent.replace(/```json/g, '').replace(/```/g, '').trim();
      
      // Verifica se a resposta está encapsulada em um objeto ou é direta
      const parsed = JSON.parse(cleanJson);
      if (Array.isArray(parsed)) {
        memories = parsed;
      } else if (parsed.memories && Array.isArray(parsed.memories)) {
        memories = parsed.memories; // Caso a IA envolva em { "memories": [...] }
      }
    } catch (e) {
      console.error('Erro ao parsear JSON de memórias:', e);
      // Não falha a requisição, apenas não salva nada
    }

    console.log(`Fatos extraídos: ${memories.length}`);

    // 3. SALVAR NO SUPABASE
    if (memories.length > 0) {
      // Prepara os dados para insert
      const rowsToInsert = memories.map((m: any) => ({
        workspace_id: workspaceId,
        content: m.content,
        importance: m.importance || 3,
        // embedding: NULL (o Webhook embed-data vai preencher isso depois!)
      }));

      const { error } = await supabase.from('memories').insert(rowsToInsert);

      if (error) {
        console.error('Erro ao salvar memórias:', error);
        throw error;
      }
    }

    return new Response(JSON.stringify({ extracted: memories.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error: any) {
    console.error('Erro Fatal Learn-Memory:', error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: corsHeaders })
  }
})
