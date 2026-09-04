import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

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
    const embeddingVector = await generateEmbedding(textToEmbed);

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

async function generateEmbedding(text: string): Promise<number[] | null> {
  try {
    const cleanText = text.replace(/\n/g, ' ').trim();
    
    const response = await fetch('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('OPENROUTER_API_KEY')}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://cato-app.com',
        'X-Title': 'Cato Database Embedder',
      },
      body: JSON.stringify({
        model: 'openai/text-embedding-3-small', // Modelo compatível com pgvector(1536)
        input: cleanText
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error(`Erro OpenRouter API (${response.status}):`, errText);
      return null;
    }

    const data = await response.json();
    
    if (data?.data?.[0]?.embedding) {
      return data.data[0].embedding;
    }
    
    console.error('Formato inesperado do OpenRouter:', JSON.stringify(data));
    return null;

  } catch (e) {
    console.error('Erro no fetch do OpenRouter:', e);
    return null;
  }
}
