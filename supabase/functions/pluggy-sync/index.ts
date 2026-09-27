import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Id da categoria de sistema "Ajuste de Saldo" (entrada/saída) — cache por
// execução. null se não existir (lançamento segue sem categoria).
const adjustCategoryCache = new Map<string, string | null>()
// deno-lint-ignore no-explicit-any
async function adjustCategoryId(supabase: any, type: 'income' | 'expense'): Promise<string | null> {
  const key = type === 'income' ? 'balance_adjust_in' : 'balance_adjust_out'
  if (adjustCategoryCache.has(key)) return adjustCategoryCache.get(key) ?? null
  const { data, error } = await supabase.from('categories').select('id').eq('system_key', key).maybeSingle()
  if (error) console.error('Erro ao buscar categoria de ajuste:', error.message)
  const id = data?.id ?? null
  if (!error) adjustCategoryCache.set(key, id)
  return id
}

// Sincroniza uma conexão Pluggy (Item): busca contas + cartões + transações
// e grava em accounts/credit_cards/transactions. Só leitura do lado da Pluggy
// — nada é escrito de volta no banco do usuário.
//
// Idempotência: accounts.pluggy_account_id / credit_cards.pluggy_account_id /
// transactions.pluggy_transaction_id têm índice único (migration
// 20260904200000) — todo upsert usa essas colunas como chave de conflito, e
// "Sincronizar agora" pode ser chamado quantas vezes for sem duplicar nada.
//
// Vínculo de conta (decisão de produto): na primeira sincronização de uma
// conta/cartão Pluggy, o usuário escolhe entre vincular a uma conta já
// existente no Domus ou criar uma nova — vem em accountMappings. Sem UI de
// mapeamento ainda (isso é a próxima etapa do roadmap), o default sem
// accountMappings é sempre criar uma conta/cartão novo.
//
// Reconciliação de saldo bancário (accounts): accounts.balance nunca é
// confiável nessa base — get_balances_for_month soma transactions +
// accounts.initial_balance_transaction_id (criado por upsert_account). O
// histórico que a Pluggy devolve pode não cobrir a vida inteira da conta,
// então depois de importar as transações a gente ajusta essa mesma transação
// sintética ("Saldo Inicial") pra um valor que faça o saldo acumulado bater
// com o saldo real informado pela Pluggy, datada um dia antes da transação
// mais antiga importada (não polui o mês corrente com o ajuste). Reusa
// upsert_account em vez de inserir direto, pra não fugir do invariante que o
// resto do app espera dessa tabela.
//
// Cartão de crédito: fatura (invoices.total_amount) não tem trigger — é
// mantida manualmente por quem insere a transação (ver
// create_credit_card_complete). Pra transações importadas via Pluggy,
// resolvemos o invoice_id certo via get_or_create_invoice_for_card e
// incrementamos total_amount na mesma chamada, coisa que a tela manual de
// transação (TransactionModal.vue) hoje NÃO faz pra despesa avulsa de cartão
// (gap pré-existente, fora do escopo desta function).
//
// Limitação conhecida (v1): só importamos transações DEBIT (despesa) em
// cartão de crédito. Transações CREDIT no cartão (pagamento da fatura,
// estorno) são puladas e contadas em `skippedCreditCardCredits` na resposta
// — o schema não modela "pagamento de fatura" como tipo de transação e não
// tem exemplo confiável de como abater de total_amount sem arriscar
// corromper o valor da fatura.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  })

interface AccountMapping {
  pluggyAccountId: string
  mode: 'create' | 'link'
  localAccountId?: string
  localCreditCardId?: string
}

const dayFromDate = (value: string | null | undefined, fallback = 1): number => {
  if (!value) return fallback
  const d = new Date(value)
  const day = d.getUTCDate()
  return Number.isFinite(day) && day >= 1 && day <= 31 ? day : fallback
}

const merchantNameOf = (tx: any): string =>
  tx.merchant?.name ?? tx.merchant?.businessName ?? tx.description ?? 'Transação'

// GET /transactions (v1, paginado por page/pageSize) está deprecado (410
// ENDPOINT_DEPRECATED) — a Pluggy exige /v2/transactions, paginado por
// cursor. IMPORTANTE: `next` da resposta NÃO é um token solto pra mandar
// como `cursor=...` (isso dá 400 "property cursor should not exist") — já
// vem como a QUERYSTRING COMPLETA da próxima página (ex:
// "?accountId=...&after=BASE64=="), pronta pra colar direto na URL. Sem essa
// correção, qualquer conta com mais de ~500 transações (1 página) tinha a
// sincronização cortada silenciosamente (o catch abaixo só faz `break`).
// `next` ausente/null = última página.
const fetchAllPluggyTransactions = async (accountId: string, headers: Record<string, string>): Promise<any[]> => {
  const all: any[] = []
  let nextQuery: string | null = null
  do {
    const url: string = nextQuery
      ? `https://api.pluggy.ai/v2/transactions${nextQuery}`
      : `https://api.pluggy.ai/v2/transactions?accountId=${accountId}`
    const res: Response = await fetch(url, { headers })
    if (!res.ok) break
    const body: { results?: any[]; next?: string | null } = await res.json()
    all.push(...(body.results ?? []))
    nextQuery = body.next ?? null
  } while (nextQuery)
  return all
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const authHeader = req.headers.get('Authorization')!
    const token = authHeader.replace('Bearer ', '')

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser(token)
    if (authError || !user) {
      return jsonResponse({ error: 'Não autorizado' }, 401)
    }

    const body = await req.json().catch(() => ({}))
    const pluggyItemId: string | undefined = body.itemId
    const workspaceIdInput: string | undefined = body.workspaceId
    const accountMappings: AccountMapping[] = Array.isArray(body.accountMappings) ? body.accountMappings : []

    if (!pluggyItemId) {
      return jsonResponse({ error: 'itemId é obrigatório' }, 400)
    }

    // Resolve workspace: reaproveita da conexão já existente, ou exige no body
    // (primeira sincronização de um Item novo).
    const { data: existingItem } = await supabaseClient
      .from('pluggy_items')
      .select('id, workspace_id')
      .eq('pluggy_item_id', pluggyItemId)
      .maybeSingle()

    const workspaceId = existingItem?.workspace_id ?? workspaceIdInput
    if (!workspaceId) {
      return jsonResponse({ error: 'workspaceId é obrigatório na primeira sincronização' }, 400)
    }

    const { data: membership } = await supabaseClient
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)
    }

    // --- Autentica na Pluggy ---
    const { data: credentials, error: credentialsError } = await supabaseClient
      .from('pluggy_credentials')
      .select('client_id, client_secret')
      .eq('user_id', user.id)
      .single()

    if (credentialsError || !credentials) {
      return jsonResponse({ error: 'Configure suas credenciais Pluggy antes de sincronizar' }, 400)
    }

    const authResponse = await fetch('https://api.pluggy.ai/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: credentials.client_id, clientSecret: credentials.client_secret })
    })
    if (!authResponse.ok) {
      return jsonResponse({ error: 'Não foi possível autenticar na Pluggy' }, 502)
    }
    const { apiKey } = await authResponse.json()
    const pluggyHeaders = { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' }

    // --- Item ---
    const itemResponse = await fetch(`https://api.pluggy.ai/items/${pluggyItemId}`, { headers: pluggyHeaders })
    if (!itemResponse.ok) {
      return jsonResponse({ error: 'Não foi possível buscar essa conexão na Pluggy' }, 502)
    }
    const item = await itemResponse.json()
    const connectorName: string | null = item?.connector?.name ?? null
    const connectorImageUrl: string | null = item?.connector?.imageUrl ?? null

    const { data: pluggyItemRow, error: upsertItemError } = await supabaseClient
      .from('pluggy_items')
      .upsert({
        pluggy_item_id: pluggyItemId,
        workspace_id: workspaceId,
        user_id: user.id,
        connector_name: connectorName,
        connector_image_url: connectorImageUrl,
        status: item?.status ?? 'UPDATED',
        last_synced_at: new Date().toISOString()
      }, { onConflict: 'pluggy_item_id' })
      .select('id')
      .single()

    if (upsertItemError || !pluggyItemRow) {
      return jsonResponse({ error: 'Não foi possível salvar a conexão' }, 500)
    }
    const pluggyItemRowId = pluggyItemRow.id

    // --- Contas (bancárias + cartão) ---
    const accountsResponse = await fetch(`https://api.pluggy.ai/accounts?itemId=${pluggyItemId}`, { headers: pluggyHeaders })
    if (!accountsResponse.ok) {
      return jsonResponse({ error: 'Não foi possível buscar as contas dessa conexão' }, 502)
    }
    const accountsBody = await accountsResponse.json()
    const pluggyAccounts: any[] = accountsBody.results ?? accountsBody ?? []

    const syncedAccounts: Array<{ pluggyAccountId: string; localType: 'account' | 'credit_card'; localId: string }> = []
    let skippedCreditCardCredits = 0

    for (const pluggyAccount of pluggyAccounts) {
      const mapping = accountMappings.find(m => m.pluggyAccountId === pluggyAccount.id)

      if (pluggyAccount.type === 'CREDIT') {
        const creditData = pluggyAccount.creditData ?? {}

        // Já sincronizada antes? Só atualiza snapshot.
        const { data: existingCard } = await supabaseClient
          .from('credit_cards')
          .select('id')
          .eq('pluggy_account_id', pluggyAccount.id)
          .maybeSingle()

        let cardId: string

        if (existingCard) {
          cardId = existingCard.id
          await supabaseClient.from('credit_cards').update({
            pluggy_synced_balance: pluggyAccount.balance ?? null,
            pluggy_available_credit_limit: creditData.availableCreditLimit ?? null,
            pluggy_balance_close_date: creditData.balanceCloseDate ?? null,
            pluggy_balance_due_date: creditData.balanceDueDate ?? null,
            pluggy_last_synced_at: new Date().toISOString()
          }).eq('id', cardId)
        } else if (mapping?.mode === 'link' && mapping.localCreditCardId) {
          cardId = mapping.localCreditCardId
          const { error: linkError } = await supabaseClient.from('credit_cards').update({
            pluggy_item_id: pluggyItemRowId,
            pluggy_account_id: pluggyAccount.id,
            pluggy_synced_balance: pluggyAccount.balance ?? null,
            pluggy_available_credit_limit: creditData.availableCreditLimit ?? null,
            pluggy_balance_close_date: creditData.balanceCloseDate ?? null,
            pluggy_balance_due_date: creditData.balanceDueDate ?? null,
            pluggy_last_synced_at: new Date().toISOString()
          }).eq('id', cardId).eq('workspace_id', workspaceId)
          if (linkError) {
            console.error('Falha ao vincular cartão Open Finance existente:', pluggyAccount.id, linkError)
            continue
          }
        } else {
          const { data: newCard, error: insertCardError } = await supabaseClient
            .from('credit_cards')
            .insert({
              workspace_id: workspaceId,
              name: pluggyAccount.name ?? connectorName ?? 'Cartão Open Finance',
              last_4_digits: pluggyAccount.number ? String(pluggyAccount.number).slice(-4) : null,
              brand: creditData.brand ?? null,
              limit_amount: creditData.creditLimit ?? 0,
              closing_day: dayFromDate(creditData.balanceCloseDate),
              due_day: dayFromDate(creditData.balanceDueDate),
              is_main: false,
              pluggy_item_id: pluggyItemRowId,
              pluggy_account_id: pluggyAccount.id,
              pluggy_synced_balance: pluggyAccount.balance ?? null,
              pluggy_available_credit_limit: creditData.availableCreditLimit ?? null,
              pluggy_balance_close_date: creditData.balanceCloseDate ?? null,
              pluggy_balance_due_date: creditData.balanceDueDate ?? null,
              pluggy_last_synced_at: new Date().toISOString()
            })
            .select('id')
            .single()
          if (insertCardError || !newCard) {
            console.error('Falha ao criar cartão Open Finance:', pluggyAccount.id, insertCardError)
            continue
          }
          cardId = newCard.id
        }

        syncedAccounts.push({ pluggyAccountId: pluggyAccount.id, localType: 'credit_card', localId: cardId })

        // --- Transações do cartão ---
        // Em conta CREDIT, quem manda é o SINAL do amount, não o campo `type`
        // (confirmado contra a API real: compra no cartão vem com type=CREDIT
        // e amount negativo — o `type` aqui não segue a convenção DEBIT/CREDIT
        // genérica de conta bancária). amount < 0 = compra (despesa, entra na
        // fatura); amount >= 0 = pagamento/estorno (pulado por enquanto, ver
        // comentário de limitação no topo do arquivo).
        const cardTxs = await fetchAllPluggyTransactions(pluggyAccount.id, pluggyHeaders)
        for (const tx of cardTxs) {
          if (tx.amount >= 0) {
            skippedCreditCardCredits++
            continue
          }
          const amount = Math.abs(tx.amount)
          const { data: invoiceId } = await supabaseClient
            .rpc('get_or_create_invoice_for_card', { p_card_id: cardId, p_date: tx.date })

          const { data: insertedTx, error: txInsertError } = await supabaseClient
            .from('transactions')
            .upsert({
              workspace_id: workspaceId,
              created_by: user.id,
              credit_card_id: cardId,
              invoice_id: invoiceId ?? null,
              amount,
              type: 'expense',
              date: tx.date,
              merchant_name: merchantNameOf(tx),
              source: 'open_finance',
              original_description: tx.description ?? null,
              done: tx.status === 'POSTED',
              pluggy_transaction_id: tx.id
            }, { onConflict: 'pluggy_transaction_id', ignoreDuplicates: true })
            .select('id')
            .maybeSingle()

          if (!txInsertError && insertedTx && invoiceId) {
            await supabaseClient.rpc('increment_invoice_total', { p_invoice_id: invoiceId, p_amount: amount })
          }
        }

        // O app assume só uma fatura "open" por vez (fluxo manual nunca
        // importa vários meses de uma vez). Como a Pluggy devolve histórico
        // de vários meses na primeira sincronização, get_or_create_invoice_for_card
        // cria uma invoice "open" por mês encontrado — sem isso, o cartão
        // fica com várias faturas abertas ao mesmo tempo e a tela de Cartões
        // mostra a mais antiga em vez da atual. Fecha todas exceto a mais
        // recente (maior year/month).
        const { data: cardInvoices } = await supabaseClient
          .from('invoices')
          .select('id, year, month')
          .eq('credit_card_id', cardId)
          .eq('status', 'open')
          .order('year', { ascending: false })
          .order('month', { ascending: false })

        if (cardInvoices && cardInvoices.length > 1) {
          const staleInvoiceIds = cardInvoices.slice(1).map((inv: any) => inv.id)
          await supabaseClient.from('invoices').update({ status: 'closed' }).in('id', staleInvoiceIds)
        }

        continue
      }

      // --- Conta bancária (BANK) ---
      const bankData = pluggyAccount.bankData ?? {}
      const { data: existingAccount } = await supabaseClient
        .from('accounts')
        .select('id')
        .eq('pluggy_account_id', pluggyAccount.id)
        .maybeSingle()

      let accountId: string

      if (existingAccount) {
        accountId = existingAccount.id
        await supabaseClient.from('accounts').update({
          pluggy_synced_balance: pluggyAccount.balance ?? null,
          pluggy_last_synced_at: new Date().toISOString()
        }).eq('id', accountId)
      } else if (mapping?.mode === 'link' && mapping.localAccountId) {
        accountId = mapping.localAccountId
        await supabaseClient.from('accounts').update({
          pluggy_item_id: pluggyItemRowId,
          pluggy_account_id: pluggyAccount.id,
          pluggy_synced_balance: pluggyAccount.balance ?? null,
          pluggy_last_synced_at: new Date().toISOString()
        }).eq('id', accountId).eq('workspace_id', workspaceId)
      } else {
        // NÃO usar a RPC upsert_account aqui: ela é SECURITY DEFINER e checa
        // is_workspace_member(p_workspace_id) usando auth.uid() internamente.
        // Chamada via service_role (sem sessão de usuário autenticado,
        // diferente de uma chamada normal do frontend) auth.uid() é null, a
        // checagem de membership sempre falha e a RPC estoura "Access
        // denied" — silenciosamente ignorado antes por causa do `continue`
        // sem log, fazendo a conta bancária nunca ser criada (só o cartão,
        // que usa insert direto). Insert direto replica só o que a RPC faz
        // de relevante aqui (cria a conta + transação sintética "Saldo
        // Inicial" com valor 0, ajustado depois na reconciliação abaixo).
        const { data: newAccount, error: insertAccountError } = await supabaseClient
          .from('accounts')
          .insert({
            workspace_id: workspaceId,
            created_by: user.id,
            name: pluggyAccount.name ?? connectorName ?? 'Conta Open Finance',
            type: 'checking',
            overdraft_limit: bankData.overdraftContractedLimit ?? 0,
            is_default: false,
            exclude_from_totals: false,
            pluggy_item_id: pluggyItemRowId,
            pluggy_account_id: pluggyAccount.id,
            pluggy_synced_balance: pluggyAccount.balance ?? null,
            pluggy_last_synced_at: new Date().toISOString()
          })
          .select('id')
          .single()

        if (insertAccountError || !newAccount) {
          console.error('Falha ao criar conta Open Finance:', pluggyAccount.id, insertAccountError)
          continue
        }
        accountId = newAccount.id

        const { data: initialTx } = await supabaseClient
          .from('transactions')
          .insert({
            workspace_id: workspaceId,
            created_by: user.id,
            source: 'open_finance',
            account_id: accountId,
            amount: 0,
            type: 'income',
            date: new Date().toISOString(),
            merchant_name: 'Saldo Inicial',
            // Saldo inicial não é receita real: categoria de sistema "Ajuste
            // de Saldo" (mesma regra do upsert_account).
            category_id: await adjustCategoryId(supabaseClient, 'income'),
          })
          .select('id')
          .single()

        if (initialTx) {
          await supabaseClient.from('accounts').update({ initial_balance_transaction_id: initialTx.id }).eq('id', accountId)
        }
      }

      syncedAccounts.push({ pluggyAccountId: pluggyAccount.id, localType: 'account', localId: accountId })

      // --- Transações da conta ---
      // Conta bancária segue a convenção documentada type DEBIT=saída/
      // CREDIT=entrada (diferente de conta CREDIT, onde o sinal do amount é
      // que manda — ver comentário no bloco de cartão acima). Sem `type`
      // (não deveria acontecer, mas por segurança), cai pro sinal do amount.
      let earliestDate: string | null = null
      const bankTxs = await fetchAllPluggyTransactions(pluggyAccount.id, pluggyHeaders)
      for (const tx of bankTxs) {
        const amount = Math.abs(tx.amount)
        const type = tx.type ? (tx.type === 'CREDIT' ? 'income' : 'expense') : (tx.amount >= 0 ? 'income' : 'expense')
        if (!earliestDate || tx.date < earliestDate) earliestDate = tx.date

        await supabaseClient
          .from('transactions')
          .upsert({
            workspace_id: workspaceId,
            created_by: user.id,
            account_id: accountId,
            amount,
            type,
            date: tx.date,
            merchant_name: merchantNameOf(tx),
            source: 'open_finance',
            original_description: tx.description ?? null,
            done: tx.status === 'POSTED',
            pluggy_transaction_id: tx.id
          }, { onConflict: 'pluggy_transaction_id', ignoreDuplicates: true })
      }

      // --- Reconciliação do saldo inicial sintético ---
      const { data: allTxs } = await supabaseClient
        .from('transactions')
        .select('amount, type')
        .eq('account_id', accountId)
        .neq('merchant_name', 'Saldo Inicial')

      const sumSigned = (allTxs ?? []).reduce((acc: number, t: any) => {
        return acc + (t.type === 'income' ? Number(t.amount) : -Number(t.amount))
      }, 0)

      const pluggyLiveBalance = Number(pluggyAccount.balance ?? 0)
      const delta = pluggyLiveBalance - sumSigned

      const { data: accountRow } = await supabaseClient
        .from('accounts')
        .select('initial_balance_transaction_id, created_at')
        .eq('id', accountId)
        .single()

      if (accountRow?.initial_balance_transaction_id) {
        const reconciliationDate = earliestDate
          ? new Date(new Date(earliestDate).getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
          : accountRow.created_at

        const newType = delta >= 0 ? 'income' : 'expense'
        const changes: Record<string, unknown> = { amount: Math.abs(delta), type: newType, date: reconciliationDate }
        // Tipo trocou: a categoria de ajuste acompanha (entrada/saída).
        // Categoria escolhida pelo usuário, ou nula, fica como está.
        const { data: initialRow } = await supabaseClient
          .from('transactions').select('category_id').eq('id', accountRow.initial_balance_transaction_id).maybeSingle()
        const adjustIds = [await adjustCategoryId(supabaseClient, 'income'), await adjustCategoryId(supabaseClient, 'expense')]
        if (initialRow?.category_id && adjustIds.includes(initialRow.category_id)) {
          changes.category_id = await adjustCategoryId(supabaseClient, newType)
        }
        await supabaseClient.from('transactions').update(changes).eq('id', accountRow.initial_balance_transaction_id)
      }
    }

    return jsonResponse({
      success: true,
      itemId: pluggyItemId,
      connectorName,
      syncedAccounts,
      skippedCreditCardCredits
    })

  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : 'Erro interno' }, 500)
  }
})
