import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { intakeCode } from '../_shared/streaming-share.ts'

// Recebido do Worker Cloudflare (evolução do streaming_pass_share) quando um
// código de verificação chega por email. Público (verify_jwt = false) —
// quem prova a origem é STREAMING_INTAKE_SECRET em header, mesmo padrão do
// telegram-webhook (X-Telegram-Bot-Api-Secret-Token/TELEGRAM_WEBHOOK_SECRET).

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Método não suportado' }, 405)

  const expectedSecret = Deno.env.get('STREAMING_INTAKE_SECRET')
  const incomingSecret = req.headers.get('X-Streaming-Intake-Secret')
  if (!expectedSecret || incomingSecret !== expectedSecret) {
    return jsonResponse({ error: 'Não autorizado' }, 401)
  }

  // deno-lint-ignore no-explicit-any
  let body: any
  try {
    body = await req.json()
  } catch {
    return jsonResponse({ error: 'JSON inválido' }, 400)
  }

  const inboundSlug = String(body?.inbound_slug ?? '')
  const service = String(body?.service ?? '')
  const code = String(body?.code ?? '')
  const codeType = body?.code_type === 'link' ? 'link' : 'code'
  const rawSubject = body?.raw_subject ? String(body.raw_subject) : null
  const fromAddress = body?.from_address ? String(body.from_address) : null
  if (!inboundSlug || !service || !code) {
    return jsonResponse({ error: 'inbound_slug, service e code são obrigatórios' }, 400)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  )

  const result = await intakeCode(supabase, { inboundSlug, service, code, codeType, rawSubject, fromAddress })
  if ('error' in result) {
    console.log(`[streaming-code-intake] ${result.error} (slug=${inboundSlug})`)
    // 200 mesmo em slug desconhecido/pausado — não dá pra Cloudflare Email
    // Routing reenviar, e não é erro do Worker (é config do destinatário).
    return jsonResponse({ ok: false, error: result.error })
  }
  return jsonResponse({ ok: true })
})
