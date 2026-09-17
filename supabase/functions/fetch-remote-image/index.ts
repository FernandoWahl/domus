import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { encode as encodeBase64 } from "https://deno.land/std@0.168.0/encoding/base64.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Proxy server-side pra baixar imagem de fonte externa (Open Food Facts) e
// devolver pro client como base64 — necessário porque nem todo CDN libera
// CORS pra fetch() do browser (varia por imagem/servidor, mesmo dentro do
// próprio OFF). <img> cross-origin funciona sem CORS (por isso o preview
// no formulário aparece normal), mas fetch()/canvas pro upload real precisa
// disso. Usado por ItemModal.vue::applyRemotePhoto — nunca chamado com URL
// vinda de input livre do usuário, só com image_url já resolvido pelo
// próprio lookup.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const MAX_BYTES = 5 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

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
    const url = (body.url ?? '').toString().trim()
    if (!url || !/^https?:\/\//i.test(url)) return jsonResponse({ error: 'url inválida' }, 400)

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 10_000)
    let res: Response
    try {
      res = await fetch(url, { signal: controller.signal })
    } finally {
      clearTimeout(timeoutId)
    }
    if (!res.ok) return jsonResponse({ error: `Fonte respondeu ${res.status}` }, 502)

    const contentType = res.headers.get('content-type')?.split(';')[0].trim() || ''
    if (!ALLOWED_TYPES.includes(contentType)) return jsonResponse({ error: `Tipo não suportado: ${contentType}` }, 415)

    const buf = await res.arrayBuffer()
    if (buf.byteLength > MAX_BYTES) return jsonResponse({ error: 'Imagem maior que 5MB' }, 413)

    return jsonResponse({ base64: encodeBase64(buf), contentType })
  } catch (err) {
    console.error('Erro em fetch-remote-image:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
