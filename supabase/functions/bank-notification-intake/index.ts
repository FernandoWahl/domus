import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { aiChat, aiMessageContent, getWorkspaceAi } from "../_shared/ai-client.ts"
import {
  buildAiPrompt, dedupeKey, isSamePurchase, mergeParsed, needsAi, parseAiResponse, parseBankNotification, safePostedAt,
  SAME_PURCHASE_WINDOW_MS, suggestTargets,
  type ParsedNotification,
} from "../_shared/bank-notification-parser.ts"

// Recebe do app Android (NotificationListenerService) o texto de notificações
// do aparelho que tragam valor em R$, interpreta (regras + IA de reserva) e
// grava em bank_notifications como 'pending' — a pessoa decide em Lançamentos ›
// A conferir. Sem JWT de usuário: autentica pelo token do aparelho
// (ingest_devices.token_hash = sha256 do Bearer). verify_jwt = false no
// config.toml. NUNCA logar o texto da notificação (dado sensível).

const OWN_PACKAGE = 'app.usedomus.domus'
const MAX_BODY_BYTES = 4096
const MAX_PER_MINUTE = 60
const STORED_TEXT_MAX = 500
const AI_TIMEOUT_MS = 12_000

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const str = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null

const aiFallback = async (workspaceId: string, raw: { title: string | null; text: string; appLabel: string | null }, sourceText: string): Promise<ParsedNotification | 'not_transaction' | null> => {
  try {
    const ai = await getWorkspaceAi(workspaceId)
    if (!ai.configured('short_text')) return null
    const { system, user } = buildAiPrompt(raw)
    const result = await aiChat(ai, 'short_text', {
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      temperature: 0,
      max_tokens: 300,
      reasoning: { effort: 'low' },
    }, { source: 'bank-notification-intake', title: 'Domus Bank Notification', timeoutMs: AI_TIMEOUT_MS })
    if (!result.ok) {
      console.error(`bank-notification-intake: IA falhou (${result.status})`)
      return null
    }
    return parseAiResponse(aiMessageContent(result.data), sourceText)
  } catch (err) {
    console.error('bank-notification-intake: erro na IA, seguindo só com as regras:', err instanceof Error ? err.message : 'desconhecido')
    return null
  }
}

serve(async (req) => {
  try {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

    const token = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/)?.[1]
    if (!token) return json(401, { error: 'unauthorized' })

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')

    const { data: device } = await supabase
      .from('ingest_devices')
      .select('id, user_id, workspace_id')
      .eq('token_hash', await sha256Hex(token))
      .is('revoked_at', null)
      .maybeSingle()
    if (!device) return json(401, { error: 'unauthorized' })

    const rawBody = await req.text()
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) return json(413, { error: 'too_large' })
    let body: any
    try {
      body = JSON.parse(rawBody)
    } catch {
      return json(400, { error: 'invalid_json' })
    }

    const pkg = str(body?.package, 200)
    const text = str(body?.text, 1000)
    if (!pkg || !text) return json(400, { error: 'invalid_body' })
    const title = str(body?.title, 200)
    const appLabel = str(body?.appLabel, 100)

    await supabase.from('ingest_devices').update({ last_seen_at: new Date().toISOString() }).eq('id', device.id)

    if (pkg === OWN_PACKAGE) return json(200, { stored: false, reason: 'own_app' })

    const { data: blocked } = await supabase
      .from('blocked_notification_apps')
      .select('package_name')
      .eq('user_id', device.user_id)
      .eq('package_name', pkg)
      .maybeSingle()
    if (blocked) return json(200, { stored: false, reason: 'blocked_app' })

    const since = new Date(Date.now() - 60_000).toISOString()
    const { count: recent } = await supabase
      .from('bank_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('device_id', device.id)
      .gte('created_at', since)
    if ((recent ?? 0) >= MAX_PER_MINUTE) return json(429, { error: 'rate_limited' })

    const raw = { title, text, appLabel }
    let parsed = parseBankNotification(raw)
    if (!parsed) return json(200, { stored: false, reason: 'not_transaction' })

    let parsedBy: 'rules' | 'ai' = 'rules'
    if (needsAi(parsed)) {
      const ai = await aiFallback(device.workspace_id, raw, [title, text].filter(Boolean).join(' — '))
      if (ai === 'not_transaction') return json(200, { stored: false, reason: 'not_transaction' })
      if (ai) {
        parsed = mergeParsed(parsed, ai)
        parsedBy = 'ai'
      }
    }

    const [{ data: cards }, { data: accounts }] = await Promise.all([
      supabase.from('credit_cards').select('id, name, last_4_digits, institution:institutions(name)').eq('workspace_id', device.workspace_id),
      supabase.from('accounts').select('id, name, institution:institutions(name)').eq('workspace_id', device.workspace_id),
    ])
    const flat = (rows: any[] | null) => (rows ?? []).map((r) => ({ ...r, institution_name: r.institution?.name ?? null }))
    const suggestion = suggestTargets(parsed, { appLabel, package: pkg }, flat(cards), flat(accounts))

    const postedAtMs = safePostedAt(body?.postedAt, Date.now())

    // A mesma compra pode vir de dois apps (banco + carteira): não duplica a pendência.
    const windowStart = new Date(postedAtMs - SAME_PURCHASE_WINDOW_MS).toISOString()
    const windowEnd = new Date(postedAtMs + SAME_PURCHASE_WINDOW_MS).toISOString()
    const { data: nearby } = await supabase
      .from('bank_notifications')
      .select('amount, merchant, posted_at')
      .eq('user_id', device.user_id)
      .eq('amount', parsed.amount)
      .gte('posted_at', windowStart)
      .lte('posted_at', windowEnd)
      .neq('status', 'ignored')
    if ((nearby ?? []).some((row) => isSamePurchase(row, parsed!, postedAtMs))) {
      return json(200, { stored: false, duplicate: true, reason: 'same_purchase' })
    }
    const { data: inserted, error } = await supabase
      .from('bank_notifications')
      .upsert({
        workspace_id: device.workspace_id,
        user_id: device.user_id,
        device_id: device.id,
        package_name: pkg,
        app_label: appLabel,
        raw_title: title,
        raw_text: text.slice(0, STORED_TEXT_MAX),
        amount: parsed.amount,
        direction: parsed.direction,
        kind: parsed.kind,
        merchant: parsed.merchant,
        card_last4: parsed.cardLast4,
        posted_at: new Date(postedAtMs).toISOString(),
        suggested_account_id: suggestion.accountId,
        suggested_credit_card_id: suggestion.creditCardId,
        parsed_by: parsedBy,
        dedupe_key: await dedupeKey(pkg, postedAtMs, [title, text].filter(Boolean).join(' ')),
      }, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true })
      .select('id')
    if (error) {
      console.error('bank-notification-intake: erro ao gravar:', error.message)
      return json(500, { error: 'write_failed' })
    }

    return json(200, { stored: (inserted?.length ?? 0) > 0, duplicate: (inserted?.length ?? 0) === 0 })
  } catch (err) {
    console.error('bank-notification-intake: erro:', err instanceof Error ? err.message : 'desconhecido')
    return json(500, { error: 'internal' })
  }
})
