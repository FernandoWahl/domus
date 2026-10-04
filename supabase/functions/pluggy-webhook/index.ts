import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { isPluggyEnabled } from '../_shared/pluggy-flag.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  fetchItem, fetchTransactions, ingestTransactions, markDeleted, pluggyApiKey, refreshItemAccounts,
} from '../_shared/pluggy.ts'

// Recebe os eventos da Pluggy (Open Finance v2). Público (verify_jwt = false):
// quem prova a origem é o header x-domus-webhook-token, que o Domus mandou a
// Pluggy devolver quando registrou o webhook (pluggy-credentials › save). O
// banco guarda só o sha256 do token.
//
// Nada vira lançamento: transações vão pra bank_feed_entries
// (Lançamentos › A conferir).
//
// Resposta: 200 assim que o evento é gravado (event_id único → o mesmo evento
// reenviado não é processado de novo); o processamento continua em segundo
// plano. 401 = token inválido (a Pluggy não reenvia 4xx); 5xx = falha
// temporária (a Pluggy tenta de novo em ~15 min e ~2 h).

// deno-lint-ignore no-explicit-any
declare const EdgeRuntime: { waitUntil(p: Promise<any>): void } | undefined

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

const ITEM_STATUS_BY_EVENT: Record<string, string> = {
  'item/error': 'LOGIN_ERROR',
  'item/waiting_user_input': 'WAITING_USER_INPUT',
  'item/waiting_user_action': 'WAITING_USER_INPUT',
  'item/login_succeeded': 'UPDATING',
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método não suportado' }, 405)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  )

  const token = req.headers.get('x-domus-webhook-token') ?? ''
  if (!token) return jsonResponse({ error: 'Não autorizado' }, 401)

  const { data: cred, error: credError } = await supabase
    .from('pluggy_credentials')
    .select('user_id, client_id, client_secret')
    .eq('webhook_token_hash', await sha256Hex(token))
    .maybeSingle()
  if (credError) return jsonResponse({ error: 'Falha temporária' }, 503)
  if (!cred) return jsonResponse({ error: 'Não autorizado' }, 401)

  // deno-lint-ignore no-explicit-any
  let payload: any
  try {
    payload = await req.json()
  } catch {
    return jsonResponse({ error: 'JSON inválido' }, 400)
  }
  const eventId = String(payload?.eventId ?? payload?.id ?? crypto.randomUUID())
  const event = String(payload?.event ?? 'unknown')

  const { error: insertError } = await supabase.from('pluggy_webhook_events').insert({
    event_id: eventId,
    user_id: cred.user_id,
    event,
    pluggy_item_id: payload?.itemId ?? null,
    payload,
  })
  if (insertError?.code === '23505') {
    return jsonResponse({ ok: true, duplicate: true })
  }
  if (insertError) {
    console.error('pluggy-webhook: falha ao gravar evento', insertError.message)
    return jsonResponse({ error: 'Falha temporária' }, 503)
  }

  const work = processEvent(supabase, cred, payload)
    .then(() => supabase.from('pluggy_webhook_events').update({ processed_at: new Date().toISOString() }).eq('event_id', eventId))
    .catch(async (err) => {
      console.error(`pluggy-webhook: ${event} falhou`, err)
      await supabase.from('pluggy_webhook_events').update({
        processed_at: new Date().toISOString(),
        error: err instanceof Error ? err.message.slice(0, 500) : 'erro',
      }).eq('event_id', eventId)
    })

  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work)
  else await work

  return jsonResponse({ ok: true })
})

// deno-lint-ignore no-explicit-any
async function processEvent(supabase: any, cred: any, payload: any): Promise<void> {
  const event: string = payload.event
  if (event === 'connector/status_updated') return

  const { data: item } = await supabase
    .from('pluggy_items')
    .select('id, workspace_id, pluggy_item_id, user_id')
    .eq('pluggy_item_id', payload.itemId)
    .eq('user_id', cred.user_id)
    .maybeSingle()
  // Conexão que o Domus não conhece (ex.: criada direto no Dashboard da
  // Pluggy): só fica registrada no log.
  if (!item) throw new Error('Conexão não encontrada no Domus — conecte o banco pela tela Open Finance')

  // Open Finance desligado para o espaço (app_feature_flags): ignora o evento sem
  // erro (a Pluggy já recebeu 200 e não reenvia); nada é gravado.
  if (!(await isPluggyEnabled(supabase, item.workspace_id))) {
    console.log('pluggy-webhook: Open Finance desligado para o espaço, evento ignorado')
    return
  }

  if (event === 'item/deleted') {
    await supabase.from('pluggy_items').update({ status: 'DELETED' }).eq('id', item.id)
    return
  }
  if (ITEM_STATUS_BY_EVENT[event]) {
    await supabase.from('pluggy_items').update({ status: ITEM_STATUS_BY_EVENT[event] }).eq('id', item.id)
    return
  }

  // Não precisa da API da Pluggy.
  if (event === 'transactions/deleted') {
    await markDeleted(supabase, (payload.transactionIds ?? []).map(String))
    return
  }

  const apiKey = await pluggyApiKey(cred)

  if (event === 'item/created' || event === 'item/updated') {
    const remote = await fetchItem(item.pluggy_item_id, apiKey)
    await supabase.from('pluggy_items').update({
      status: remote?.status ?? 'UPDATED',
      last_synced_at: new Date().toISOString(),
    }).eq('id', item.id)
    // Saldo/limite atualizados; transações chegam pelos eventos transactions/*.
    await refreshItemAccounts(supabase, item, apiKey)
    return
  }

  if (event === 'transactions/created' || event === 'transactions/updated') {
    const accountId = String(payload.accountId ?? '')
    if (!accountId) return
    let { data: account } = await supabase
      .from('pluggy_accounts').select('*').eq('pluggy_account_id', accountId).maybeSingle()
    if (!account) {
      // Conta nova no banco: registra (desligada) antes de seguir.
      const accounts = await refreshItemAccounts(supabase, item, apiKey)
      account = accounts.get(accountId) ?? null
    }
    if (!account || !account.enabled) return

    const txs = event === 'transactions/created'
      ? await fetchTransactions(apiKey, { accountId, createdAtFrom: payload.transactionsCreatedAtFrom })
      : await fetchTransactions(apiKey, { accountId, ids: (payload.transactionIds ?? []).map(String) })
    await ingestTransactions(supabase, account, txs)
    await supabase.from('pluggy_items').update({ last_synced_at: new Date().toISOString() }).eq('id', item.id)
  }
}
