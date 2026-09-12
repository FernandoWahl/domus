import { buildToolExecutors } from './cato-core.ts'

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
  'Comandos disponíveis (não usam IA, respondem na hora):',
  '',
  '/saldo — saldo de cada conta + total',
  '/fatura [cartão] — fatura atual/próxima (de 1 cartão ou todos)',
  '/extrato [N] — últimas N transações (padrão 10)',
  '/orcamentos — status dos orçamentos ativos',
  '/assinaturas — assinaturas ativas e próximo vencimento',
  '/estoque <busca> — busca item de estoque por nome',
  '/vencendo [dias] — itens de estoque vencendo (padrão 7 dias)',
  '/faltando — itens de estoque abaixo do mínimo',
  '/categorias [tipo] — lista categorias (income/expense/estoque)',
  '/status — diagnóstico rápido dessa casa',
  '/ajuda — essa lista',
  '',
  'Qualquer outra coisa que você mandar vai direto pro Cato (IA).',
].join('\n')

export const COMMAND_HANDLERS: Record<string, (ctx: CommandContext) => Promise<string>> = {
  ajuda: async () => HELP_TEXT,
  help: async () => HELP_TEXT,

  saldo: async ({ supabase, workspaceId }) => {
    const executors = buildToolExecutors(supabase, workspaceId, '')
    const result = await executors.get_account_monthly_summary({})
    if (result.error) return `Erro ao buscar saldo: ${result.error}`
    if (!result.accounts?.length) return 'Nenhuma conta cadastrada ainda.'

    const lines = result.accounts.map((a: any) => `- ${a.account_name}: ${currency(a.saldo_atual)}`)
    const total = result.accounts.reduce((sum: number, a: any) => sum + Number(a.saldo_atual || 0), 0)
    return ['SALDO POR CONTA', ...lines, '', `Total: ${currency(total)}`].join('\n')
  },

  fatura: async ({ supabase, workspaceId, argsText }) => {
    const executors = buildToolExecutors(supabase, workspaceId, '')
    const result = await executors.get_credit_card_invoices({ card_name: argsText || undefined })
    if (result.error) return `Erro ao buscar fatura: ${result.error}`
    if (!result.invoices?.length) return argsText ? `Nenhum cartão parecido com "${argsText}".` : 'Nenhum cartão cadastrado ainda.'

    const lines = result.invoices.map((inv: any) => {
      const statusLabel = inv.status === 'open' ? 'aberta' : inv.status === 'closed' ? 'fechada' : inv.status === 'paid' ? 'paga' : inv.status
      return `- ${inv.card_name} ${inv.month}/${inv.year} (${statusLabel}): ${currency(inv.total_amount)} — vence ${dateBR(inv.due_date)}`
    })
    return ['FATURAS', ...lines].join('\n')
  },

  extrato: async ({ supabase, workspaceId, argsText }) => {
    const limit = Math.min(Math.max(parseInt(argsText, 10) || 10, 1), 20)
    const executors = buildToolExecutors(supabase, workspaceId, '')
    const result = await executors.query_transactions({ limit, order_by: 'date_desc' })
    if (result.error) return `Erro ao buscar extrato: ${result.error}`
    if (!result.transactions?.length) return 'Nenhuma transação encontrada.'

    const lines = result.transactions.map((t: any) => {
      const sign = t.type === 'income' ? '+' : '-'
      const where = t.account_name || t.credit_card_name || ''
      const cat = t.category_name ? ` (${t.category_name})` : ''
      return `- ${dateBR(t.date)} ${sign}${currency(Math.abs(t.amount))} ${t.merchant_name || 'sem descrição'}${cat}${where ? ` [${where}]` : ''}`
    })
    return [`ÚLTIMAS ${result.transactions.length} TRANSAÇÕES`, ...lines].join('\n')
  },

  orcamentos: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase.rpc('get_budget_status', { filter_workspace_id: workspaceId })
    if (error) return `Erro ao buscar orçamentos: ${error.message}`
    if (!data?.length) return 'Nenhum orçamento ativo cadastrado.'

    const lines = data.map((b: any) => {
      const usado = Number(b.current_spent) || 0
      const limite = Number(b.amount_limit) || 0
      const pct = limite > 0 ? Math.round((usado / limite) * 100) : 0
      const status = pct > 100 ? '🔴' : pct > 80 ? '🟡' : '🟢'
      return `- ${b.name}: ${currency(usado)} de ${currency(limite)} (${pct}%) ${status}`
    })
    return ['ORÇAMENTOS', ...lines].join('\n')
  },

  assinaturas: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase
      .from('subscriptions')
      .select('name, amount, frequency, next_due_date')
      .eq('workspace_id', workspaceId)
      .eq('active', true)
      .order('next_due_date')
    if (error) return `Erro ao buscar assinaturas: ${error.message}`
    if (!data?.length) return 'Nenhuma assinatura ativa.'

    const freqLabel: Record<string, string> = { monthly: 'mensal', yearly: 'anual', weekly: 'semanal' }
    const lines = data.map((s: any) => `- ${s.name}: ${currency(s.amount)} (${freqLabel[s.frequency] || s.frequency}), próximo vencimento ${dateBR(s.next_due_date)}`)
    return ['ASSINATURAS ATIVAS', ...lines].join('\n')
  },

  estoque: async ({ supabase, workspaceId, argsText }) => {
    if (!argsText) return 'Uso: /estoque <nome do item>. Ex: /estoque leite'

    const { data: items, error } = await supabase
      .from('estoque_items')
      .select('id, name, unit, min_quantity, estoque_brands(name)')
      .eq('workspace_id', workspaceId)
      .ilike('name', `%${argsText}%`)
      .limit(10)
    if (error) return `Erro ao buscar estoque: ${error.message}`
    if (!items?.length) return `Nenhum item de estoque parecido com "${argsText}".`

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
      const brand = item.estoque_brands?.name ? ` (${item.estoque_brands.name})` : ''
      const validade = nextExpirationById[item.id] ? `, validade mais próxima ${dateBR(nextExpirationById[item.id])}` : ''
      const minInfo = item.min_quantity > 0 ? `, mínimo ${item.min_quantity} ${item.unit}` : ''
      return `- ${item.name}${brand}: ${saldo} ${item.unit}${minInfo}${validade}`
    })
    return ['ESTOQUE', ...lines].join('\n')
  },

  vencendo: async ({ supabase, workspaceId, argsText }) => {
    const days = Math.max(parseInt(argsText, 10) || 7, 1)
    const { data, error } = await supabase.rpc('get_expiring_items', { p_workspace_id: workspaceId, p_days_ahead: days })
    if (error) return `Erro ao buscar itens vencendo: ${error.message}`
    if (!data?.length) return `Nenhum item vencendo nos próximos ${days} dia(s).`

    const lines = data.map((lote: any) => {
      const status = lote.days_until < 0 ? 'VENCIDO' : lote.days_until === 0 ? 'VENCE HOJE' : `vence em ${lote.days_until}d`
      const brand = lote.brand ? ` (${lote.brand})` : ''
      return `- ${lote.item_name}${brand}: ${lote.quantity} un — ${status}`
    })
    return [`VENCENDO EM ATÉ ${days} DIA(S)`, ...lines].join('\n')
  },

  faltando: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase.rpc('get_low_stock_items', { p_workspace_id: workspaceId })
    if (error) return `Erro ao buscar itens em falta: ${error.message}`
    if (!data?.length) return 'Nenhum item abaixo do estoque mínimo. 🎉'

    const lines = data.map((item: any) => {
      const brand = item.brand ? ` (${item.brand})` : ''
      return `- ${item.item_name}${brand}: ${item.current_quantity} de ${item.min_quantity} mínimo`
    })
    return ['ESTOQUE BAIXO', ...lines].join('\n')
  },

  categorias: async ({ supabase, workspaceId, argsText }) => {
    const executors = buildToolExecutors(supabase, workspaceId, '')
    const result = await executors.list_categories({})
    if (result.error) return `Erro ao buscar categorias: ${result.error}`
    let categories = result.categories || []
    const tipo = argsText.toLowerCase()
    if (tipo === 'income' || tipo === 'expense' || tipo === 'estoque') {
      categories = categories.filter((c: any) => c.type === tipo || c.type === 'both')
    }
    if (!categories.length) return 'Nenhuma categoria encontrada.'
    return ['CATEGORIAS', ...categories.map((c: any) => `- ${c.name} (${c.type})`)].join('\n')
  },

  status: async ({ supabase, workspaceId }) => {
    const { data: workspace } = await supabase.from('workspaces').select('name, cato_mode').eq('id', workspaceId).single()
    const { data: credentials } = await supabase.from('openrouter_credentials').select('workspace_id').eq('workspace_id', workspaceId).maybeSingle()
    return [
      'STATUS',
      `Casa: ${workspace?.name || '—'}`,
      `Chave de IA: ${credentials ? 'configurada ✅' : 'não configurada ❌ (Cato só responde comandos, não conversa livre)'}`,
    ].join('\n')
  },
}
