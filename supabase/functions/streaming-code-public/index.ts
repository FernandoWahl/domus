import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { currentCodesForToken } from '../_shared/streaming-share.ts'

// Serve a página pública do amigo (/streaming/:token no front) — sem login,
// sem JWT nenhum, o token na querystring É a autenticação. Devolve só os
// códigos "atuais" (1 por serviço, últimos 30min) — sem histórico de
// propósito, essa tela não mostra mais nada do Domus.

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  })

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } })
  }
  if (req.method !== 'GET') return jsonResponse({ error: 'Método não suportado' }, 405)

  const token = new URL(req.url).searchParams.get('token') ?? ''

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  )

  const result = await currentCodesForToken(supabase, token)
  if ('error' in result) return jsonResponse({ error: result.error }, result.status)
  return jsonResponse({ ok: true, current: result.codes })
})
