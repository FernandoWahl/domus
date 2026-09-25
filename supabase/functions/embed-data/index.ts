import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { getWorkspaceOpenRouterKey, logAIUsage, extractUsage } from "../_shared/openrouter.ts"

console.log("Embed-data function started");

serve(async (req) => {
  try {
    // 1. Verificação de Segurança (Webhook Secret)
    // ACHADO NO AUDIT, CORRIGIDO: antes só checava que o header Authorization
    // EXISTIA (qualquer valor passava) — diferente de chat/learn-memory, que
    // validam o JWT de verdade. Esta function é um Database Webhook (não
    // recebe JWT de usuário, é chamada pelo próprio Postgres), então a defesa
    // certa é comparar contra um segredo compartilhado configurado no
    // Webhook (Supabase Studio > Database > Webhooks > HTTP Headers), não
    // validar sessão de usuário.
    const expectedSecret = Deno.env.get('EMBED_WEBHOOK_SECRET');
    const authHeader = req.headers.get('Authorization');
    if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
      return new Response('Unauthorized', { status: 401 });
    }

    // 2. Ler o payload do Webhook
    const payload = await req.json();
    const { type, table, record } = payload;
    
    // Processar apenas INSERT ou UPDATE
    if (type !== 'INSERT' && type !== 'UPDATE') {
      return new Response('Skipped (not insert/update)', { status: 200 });
    }

    // Se o registro foi deletado ou não tem ID, ignorar
    if (!record || !record.id) {
      return new Response('No record data', { status: 400 });
    }

    // 3. Definir o texto que será transformado em vetor
    let textToEmbed = "";

    if (table === 'transactions') {
      // Prioridade: search_text (se existir) > montagem manual
      if (record.search_text) {
        textToEmbed = record.search_text;
      } else {
        // Monta uma string rica: "McDonalds 50.00 expense"
        const merchant = record.merchant_name || record.description || 'Desconhecido';
        const amount = record.amount || 0;
        const type = record.type || 'expense';
        textToEmbed = `${merchant} ${amount} ${type}`;
      }
      
    } else if (table === 'memories') {
      textToEmbed = record.content;
    } else {
      return new Response(`Table '${table}' not supported`, { status: 200 });
    }

    // Validação final do texto
    if (!textToEmbed || typeof textToEmbed !== 'string' || !textToEmbed.trim()) {
      return new Response('Empty text to embed', { status: 200 });
    }

    console.log(`Gerando embedding para [${table}:${record.id}]: "${textToEmbed.substring(0, 50)}..."`);

    // 4. Gerar Embedding (Via OpenRouter)
    const embeddingVector = await generateEmbedding(textToEmbed, record.workspace_id ?? null);

    if (!embeddingVector) {
      throw new Error('Falha ao gerar vetor via OpenRouter');
    }

    // 5. Salvar o vetor de volta no Banco de Dados
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!; // Necessário Service Role para bypass RLS se preciso
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { error } = await supabase
      .from(table)
      .update({ embedding: embeddingVector })
      .eq('id', record.id);

    if (error) {
      console.error('Supabase Update Error:', error);
      throw error;
    }

    console.log(`Sucesso! Vetor salvo para ID ${record.id}`);

    return new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200
    });

  } catch (err: any) {
    console.error('Fatal Error:', err);
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});

// --- FUNÇÃO AUXILIAR ---

// Qwen3 Embedding 8B primeiro (metade do preço da OpenAI, multilíngue de
// propósito — nosso dado é todo pt-BR — e suporta Matryoshka truncation:
// "dimensions: 1536" devolve exatamente 1536, testado ao vivo, compatível
// com o vector(1536) do schema sem migration nenhuma). Fallback pra OpenAI
// só se o Qwen falhar (rede, provider fora do ar) — /embeddings não tem o
// campo "models" nativo de fallback que /chat/completions tem (confirmado:
// 400 "expected string, received undefined" quando testado), então o
// fallback é feito na mão aqui.
const EMBEDDING_MODELS = ['qwen/qwen3-embedding-8b', 'openai/text-embedding-3-small']
const EMBEDDING_DIMENSIONS = 1536

// Embeddings ficam SEMPRE no OpenRouter (decisão de produto: o vetor precisa
// de 1536 dimensões e trocar de modelo exigiria recalcular todos). Usa a chave
// do workspace do registro; a global (OPENROUTER_API_KEY) só como fallback para
// workspaces sem chave, como era antes.
async function generateEmbedding(text: string, workspaceId: string | null): Promise<number[] | null> {
  const cleanText = text.replace(/\n/g, ' ').trim()
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const workspaceKey = workspaceId ? await getWorkspaceOpenRouterKey(supabaseUrl, serviceRoleKey, workspaceId) : null
  const apiKey = workspaceKey ?? Deno.env.get('OPENROUTER_API_KEY')
  if (!apiKey) {
    console.error('Sem chave OpenRouter para embeddings (workspace nem global).')
    return null
  }

  for (const model of EMBEDDING_MODELS) {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/embeddings', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://domus.fwahl.me',
          'X-Title': 'Cato Database Embedder',
        },
        body: JSON.stringify({
          model,
          input: cleanText,
          dimensions: EMBEDDING_DIMENSIONS,
          usage: { include: true },
        })
      })

      if (!response.ok) {
        console.error(`Erro OpenRouter API (${model}, ${response.status}):`, await response.text())
        continue
      }

      const data = await response.json()
      const embedding = data?.data?.[0]?.embedding
      if (embedding?.length === EMBEDDING_DIMENSIONS) {
        // Só registra quando a chave é do workspace (a global não é cobrada dele).
        const usage = workspaceKey && workspaceId ? extractUsage(data) : null
        if (usage) {
          await logAIUsage(supabaseUrl, serviceRoleKey, { workspaceId: workspaceId!, source: 'embed-data', ...usage, model: usage.model ?? model })
        }
        return embedding
      }

      console.error(`Formato/dimensão inesperada do OpenRouter (${model}):`, JSON.stringify(data).slice(0, 300))
    } catch (e) {
      console.error(`Erro no fetch do OpenRouter (${model}):`, e)
    }
  }

  return null
}
