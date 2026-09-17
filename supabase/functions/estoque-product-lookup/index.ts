import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { lookupProduct } from '../_shared/productLookup.ts'

// Lookup de produto por EAN pro ItemModal.vue (scanner/criação manual) —
// wrapper fino em cima de _shared/productLookup.ts (Open Food Facts).
// Roda server-side (não fetch direto do browser) porque o download da
// foto pode esbarrar em CORS dependendo do CDN — ver fetch-remote-image.
//
// Segurança: só exige usuário autenticado (product_catalog é cache global,
// sem workspace_id — não há membership pra checar aqui).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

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
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const body = await req.json().catch(() => ({}))
    const ean = (body.ean ?? '').toString().trim()
    if (!ean) return jsonResponse({ error: 'ean é obrigatório' }, 400)

    const result = await lookupProduct(supabaseClient, ean, user.id)
    return jsonResponse(result)
  } catch (err) {
    console.error('Erro em estoque-product-lookup:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
