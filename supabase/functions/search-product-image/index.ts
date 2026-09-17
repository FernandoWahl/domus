import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Busca de fotos de produto por nome/marca (Google Custom Search, imagens)
// — usada pelo botão "Buscar sugestões de foto" em ItemModal.vue. Diferente
// do lookup por EAN (Kodebar/OFF removido, só OFF hoje), essa busca é por
// TEXTO, pensada pra substituir foto de baixa qualidade (foto de usuário
// no OFF) por uma foto melhor de loja/e-commerce. Devolve uma LISTA de
// sugestões — o usuário escolhe qual usar, não aplica sozinho.
//
// Segurança: só exige usuário autenticado. Credenciais do Google (secrets
// GOOGLE_CSE_API_KEY/GOOGLE_CSE_CX) ficam só aqui — nunca no client.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const NOT_CONFIGURED_ERROR = 'google_cse_not_configured'

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) return jsonResponse({ error: 'Não autorizado' }, 401)

    const body = await req.json().catch(() => ({}))
    const name = (body.name ?? '').toString().trim()
    const brand = (body.brand ?? '').toString().trim()
    if (!name) return jsonResponse({ error: 'name é obrigatório' }, 400)

    const apiKey = Deno.env.get('GOOGLE_CSE_API_KEY')
    const cx = Deno.env.get('GOOGLE_CSE_CX')
    if (!apiKey || !cx) return jsonResponse({ error: NOT_CONFIGURED_ERROR }, 422)

    const query = [brand, name].filter(Boolean).join(' ')
    const url = new URL('https://www.googleapis.com/customsearch/v1')
    url.searchParams.set('key', apiKey)
    url.searchParams.set('cx', cx)
    url.searchParams.set('q', query)
    url.searchParams.set('searchType', 'image')
    url.searchParams.set('num', '8')
    url.searchParams.set('safe', 'active')

    const res = await fetch(url.toString())
    if (!res.ok) {
      console.error(`Erro Google Custom Search (${res.status}):`, await res.text())
      return jsonResponse({ error: `Busca de imagem falhou (${res.status})` }, 502)
    }

    const data = await res.json()
    const items = (data.items ?? []).map((item: any) => ({
      url: item.link as string,
      thumbnailUrl: (item.image?.thumbnailLink as string) || (item.link as string),
      title: (item.title as string) || '',
    }))

    return jsonResponse({ items })
  } catch (err) {
    console.error('Erro em search-product-image:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
