import { buildToolExecutors } from './cato-core.ts'
import { unitLabel } from './units.ts'

// Comandos fixos do Telegram — respondem na hora, sem passar pelo Cato/IA
// (nenhuma chamada à OpenRouter, funciona mesmo sem chave configurada).
// Cada handler já devolve o texto pronto em pt-BR — different de cato-core.ts
// (cujos tools devolvem JSON cru pro modelo frasear), aqui quem formata é o
// próprio handler. Fica em _shared/ (não dentro de telegram-webhook/) porque
// não é genérico o bastante pra entrar em cato-core.ts (usa argsText de
// comando de texto, não faz sentido pro fluxo web) mas ainda é canal-comum
// caso um dia WhatsApp reuse o mesmo parser.

const currency = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0)
const dateBR = (v: string | null) => (v ? new Date(v).toLocaleDateString('pt-BR') : '—')

// Mensagens saem com parse_mode HTML (ver sendTelegramMessage) — todo texto
// vindo do banco (nome de item, conta, categoria etc) precisa passar por
// aqui antes de entrar numa string com tag, senão um "&"/"<" solto quebra o
// parser do Telegram (a API rejeita a mensagem inteira, silenciosamente
// engolido pelo catch do sendTelegramMessage).
export const escapeHtml = (s: unknown): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const DIVIDER = '──────────'
const card = (emoji: string, title: string, lines: string[]) =>
  `${emoji} <b>${title}</b>\n${DIVIDER}\n${lines.join('\n')}`

export interface CommandContext {
  supabase: any
  workspaceId: string
  argsText: string
}

export const parseCommand = (text: string): { command: string; argsText: string } | null => {
  const match = text.trim().match(/^\/(\w+)(?:@\w+)?(?:\s+([\s\S]*))?$/)
  if (!match) return null
  return { command: match[1].toLowerCase(), argsText: (match[2] || '').trim() }
}

export const HELP_TEXT = [
  '📋 <b>Comandos disponíveis</b>',
  '<i>Não usam IA — respondem na hora</i>',
  DIVIDER,
  '💰 <code>/saldo</code> — saldo de cada conta + total',
  '💳 <code>/fatura [cartão]</code> — fatura atual/próxima',
  '🧾 <code>/extrato [N]</code> — últimas N transações (padrão 10)',
  '🎯 <code>/orcamentos</code> — status dos orçamentos ativos',
  '🔁 <code>/assinaturas</code> — assinaturas e próximo vencimento',
  '📦 <code>/estoque &lt;busca&gt;</code> — busca item de estoque',
  '⏳ <code>/vencendo [dias]</code> — itens vencendo (padrão 7 dias)',
  '📉 <code>/faltando</code> — itens abaixo do estoque mínimo',
  '🏷️ <code>/categorias [tipo]</code> — lista categorias',
  '⚙️ <code>/status</code> — diagnóstico rápido dessa casa',
  '❓ <code>/ajuda</code> — essa lista',
  DIVIDER,
  '💬 Qualquer outra coisa que você mandar vai direto pro Cato (IA).',
].join('\n')

export const COMMAND_HANDLERS: Record<string, (ctx: CommandContext) => Promise<string>> = {
  ajuda: async () => HELP_TEXT,
  help: async () => HELP_TEXT,

  saldo: async ({ supabase, workspaceId }) => {
    const executors = buildToolExecutors(supabase, workspaceId, null)
    const result = await executors.get_account_monthly_summary({})
    if (result.error) return `⚠️ Erro ao buscar saldo: ${escapeHtml(result.error)}`
    if (!result.accounts?.length) return '💰 Nenhuma conta cadastrada ainda.'

    const lines = result.accounts.map((a: any) => `🏦 <b>${escapeHtml(a.account_name)}</b>: ${currency(a.saldo_atual)}`)
    const total = result.accounts.reduce((sum: number, a: any) => sum + Number(a.saldo_atual || 0), 0)
    return card('💰', 'Saldo por conta', [...lines, DIVIDER, `<b>Total: ${currency(total)}</b>`])
  },

  fatura: async ({ supabase, workspaceId, argsText }) => {
    const executors = buildToolExecutors(supabase, workspaceId, null)
    const result = await executors.get_credit_card_invoices({ card_name: argsText || undefined })
    if (result.error) return `⚠️ Erro ao buscar fatura: ${escapeHtml(result.error)}`
    if (!result.invoices?.length) return argsText ? `💳 Nenhum cartão parecido com "${escapeHtml(argsText)}".` : '💳 Nenhum cartão cadastrado ainda.'

    const lines = result.invoices.map((inv: any) => {
      const statusLabel = inv.status === 'open' ? 'aberta' : inv.status === 'closed' ? 'fechada' : inv.status === 'paid' ? 'paga' : inv.status
      const statusIcon = inv.status === 'paid' ? '✅' : inv.status === 'closed' ? '🔒' : '🟢'
      return `${statusIcon} <b>${escapeHtml(inv.card_name)}</b> ${inv.month}/${inv.year} (${statusLabel}): ${currency(inv.total_amount)} — vence ${dateBR(inv.due_date)}`
    })
    return card('💳', 'Faturas', lines)
  },

  extrato: async ({ supabase, workspaceId, argsText }) => {
    const limit = Math.min(Math.max(parseInt(argsText, 10) || 10, 1), 20)
    const executors = buildToolExecutors(supabase, workspaceId, null)
    const result = await executors.query_transactions({ limit, order_by: 'date_desc' })
    if (result.error) return `⚠️ Erro ao buscar extrato: ${escapeHtml(result.error)}`
    if (!result.transactions?.length) return '🧾 Nenhuma transação encontrada.'

    const lines = result.transactions.map((t: any) => {
      const icon = t.type === 'income' ? '🟢' : '🔴'
      const sign = t.type === 'income' ? '+' : '-'
      const where = t.account_name || t.credit_card_name || ''
      const cat = t.category_name ? ` (${escapeHtml(t.category_name)})` : ''
      return `${icon} ${dateBR(t.date)} <b>${sign}${currency(Math.abs(t.amount))}</b> — ${escapeHtml(t.merchant_name || 'sem descrição')}${cat}${where ? ` [${escapeHtml(where)}]` : ''}`
    })
    return card('🧾', `Últimas ${result.transactions.length} transações`, lines)
  },

  orcamentos: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase.rpc('get_budget_status', { filter_workspace_id: workspaceId })
    if (error) return `⚠️ Erro ao buscar orçamentos: ${escapeHtml(error.message)}`
    if (!data?.length) return '🎯 Nenhum orçamento ativo cadastrado.'

    const lines = data.map((b: any) => {
      const usado = Number(b.current_spent) || 0
      const limite = Number(b.amount_limit) || 0
      const pct = limite > 0 ? Math.round((usado / limite) * 100) : 0
      const status = pct > 100 ? '🔴' : pct > 80 ? '🟡' : '🟢'
      return `${status} <b>${escapeHtml(b.name)}</b>: ${currency(usado)} de ${currency(limite)} (${pct}%)`
    })
    return card('🎯', 'Orçamentos', lines)
  },

  assinaturas: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase
      .from('subscriptions')
      .select('name, amount, frequency, next_due_date')
      .eq('workspace_id', workspaceId)
      .eq('active', true)
      .order('next_due_date')
    if (error) return `⚠️ Erro ao buscar assinaturas: ${escapeHtml(error.message)}`
    if (!data?.length) return '🔁 Nenhuma assinatura ativa.'

    const freqLabel: Record<string, string> = { monthly: 'mensal', yearly: 'anual', weekly: 'semanal' }
    const lines = data.map((s: any) => `🔁 <b>${escapeHtml(s.name)}</b>: ${currency(s.amount)} (${freqLabel[s.frequency] || s.frequency}) — próximo vencimento ${dateBR(s.next_due_date)}`)
    return card('🔁', 'Assinaturas ativas', lines)
  },

  estoque: async ({ supabase, workspaceId, argsText }) => {
    if (!argsText) return '📦 Uso: <code>/estoque nome do item</code>. Ex: <code>/estoque leite</code>'

    const { data: items, error } = await supabase
      .from('estoque_items')
      .select('id, name, unit, min_quantity, estoque_brands(name)')
      .eq('workspace_id', workspaceId)
      .ilike('name', `%${argsText}%`)
      .limit(10)
    if (error) return `⚠️ Erro ao buscar estoque: ${escapeHtml(error.message)}`
    if (!items?.length) return `📦 Nenhum item de estoque parecido com "${escapeHtml(argsText)}".`

    const itemIds = items.map((i: any) => i.id)
    const { data: lotes } = await supabase.from('estoque_lotes').select('item_id, quantity, expiration_date').in('item_id', itemIds)
    const balanceById: Record<string, number> = {}
    const nextExpirationById: Record<string, string | null> = {}
    for (const lote of lotes || []) {
      balanceById[lote.item_id] = (balanceById[lote.item_id] || 0) + Number(lote.quantity)
      if (lote.expiration_date) {
        const current = nextExpirationById[lote.item_id]
        if (!current || lote.expiration_date < current) nextExpirationById[lote.item_id] = lote.expiration_date
      }
    }

    const lines = items.map((item: any) => {
      const saldo = balanceById[item.id] || 0
      const low = item.min_quantity > 0 && saldo < item.min_quantity
      const brand = item.estoque_brands?.name ? ` (${escapeHtml(item.estoque_brands.name)})` : ''
      const validade = nextExpirationById[item.id] ? `, validade ${dateBR(nextExpirationById[item.id])}` : ''
      const minInfo = item.min_quantity > 0 ? `, mínimo ${item.min_quantity} ${escapeHtml(unitLabel(item.unit))}` : ''
      return `${low ? '🔻' : '📦'} <b>${escapeHtml(item.name)}</b>${brand}: ${saldo} ${escapeHtml(unitLabel(item.unit))}${minInfo}${validade}`
    })
    return card('📦', 'Estoque', lines)
  },

  vencendo: async ({ supabase, workspaceId, argsText }) => {
    const days = Math.max(parseInt(argsText, 10) || 7, 1)
    const { data, error } = await supabase.rpc('get_expiring_items', { p_workspace_id: workspaceId, p_days_ahead: days })
    if (error) return `⚠️ Erro ao buscar itens vencendo: ${escapeHtml(error.message)}`
    if (!data?.length) return `⏳ Nenhum item vencendo nos próximos ${days} dia(s). 🎉`

    const lines = data.map((lote: any) => {
      const vencido = lote.days_until < 0
      const status = vencido ? 'VENCIDO' : lote.days_until === 0 ? 'VENCE HOJE' : `vence em ${lote.days_until}d`
      const brand = lote.brand ? ` (${escapeHtml(lote.brand)})` : ''
      return `${vencido ? '🔴' : '⏳'} <b>${escapeHtml(lote.item_name)}</b>${brand}: ${lote.quantity} un — ${status}`
    })
    return card('⏳', `Vencendo em até ${days} dia(s)`, lines)
  },

  faltando: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase.rpc('get_low_stock_items', { p_workspace_id: workspaceId })
    if (error) return `⚠️ Erro ao buscar itens em falta: ${escapeHtml(error.message)}`
    if (!data?.length) return '📉 Nenhum item abaixo do estoque mínimo. 🎉'

    const lines = data.map((item: any) => {
      const brand = item.brand ? ` (${escapeHtml(item.brand)})` : ''
      return `🔻 <b>${escapeHtml(item.item_name)}</b>${brand}: ${item.current_quantity} de ${item.min_quantity} mínimo`
    })
    return card('📉', 'Estoque baixo', lines)
  },

  categorias: async ({ supabase, workspaceId, argsText }) => {
    const executors = buildToolExecutors(supabase, workspaceId, null)
    const result = await executors.list_categories({})
    if (result.error) return `⚠️ Erro ao buscar categorias: ${escapeHtml(result.error)}`
    let categories = result.categories || []
    const tipo = argsText.toLowerCase()
    if (tipo === 'income' || tipo === 'expense' || tipo === 'estoque') {
      categories = categories.filter((c: any) => c.type === tipo || c.type === 'both')
    }
    if (!categories.length) return '🏷️ Nenhuma categoria encontrada.'
    const typeIcon: Record<string, string> = { income: '🟢', expense: '🔴', estoque: '📦', both: '🔁' }
    return card('🏷️', 'Categorias', categories.map((c: any) => `${typeIcon[c.type] || '🏷️'} ${escapeHtml(c.name)} <i>(${c.type})</i>`))
  },

  status: async ({ supabase, workspaceId }) => {
    const { data: workspace } = await supabase.from('workspaces').select('name, cato_mode').eq('id', workspaceId).single()
    const { data: credentials } = await supabase.from('openrouter_credentials').select('workspace_id').eq('workspace_id', workspaceId).maybeSingle()
    return card('⚙️', 'Status', [
      `🏠 Casa: <b>${escapeHtml(workspace?.name || '—')}</b>`,
      credentials ? '🔑 Chave de IA: configurada ✅' : '🔑 Chave de IA: não configurada ❌ (Cato só responde comandos, não conversa livre)',
    ])
  },
}
