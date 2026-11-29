// deno-lint-ignore-file no-explicit-any
// Orçamentos no Cato e no MCP: listar (com gasto do período), criar, alterar
// e apagar — as mesmas regras da tela (src/views/Management/Budgets.vue).
//
// Regras do banco que a ferramenta precisa respeitar:
// - Orçamento é de UMA categoria OU UMA tag (budget_target_check), único por
//   categoria/tag + período (idx_unique_budget_category/_tag).
// - Gasto conta só a categoria EXATA (sem somar subcategorias —
//   budget_current_spent, migration 20260915030000).
// - Gasto no CARTÃO só conta se o cartão estiver em budget_credit_cards. Por
//   isso, por padrão, entram os cartões usados na categoria nos últimos 6
//   meses (mesma regra das sugestões de orçamento, useBudgetSuggestions.ts).
// - Limite em R$ (amount_limit) OU % de um orçamento de receita
//   (percentage_of_income + income_budget_id) — budget_limit_mode_check.
//
// Roda como service_role: todo acesso filtra por workspace_id e o commit
// confere de novo a posse de categoria, tag, cartões e orçamento.

export const BUDGETS_PROMPT = `
    ORÇAMENTOS: "quanto falta no orçamento de X", "como estão meus
    orçamentos" → list_budgets. Criar/ajustar/apagar → propose_create_budget,
    propose_update_budget, propose_delete_budget. Orçamento conta só a
    categoria exata (não soma subcategorias) e gasto no cartão só entra se o
    cartão estiver no orçamento — por padrão entram os cartões já usados na
    categoria. Categoria com nome repetido (ex.: "Outros"): use "Pai > Filha".
`

export const BUDGET_PERIODS = ['weekly', 'biweekly', 'monthly', 'semiannual', 'yearly'] as const
export type BudgetPeriod = typeof BUDGET_PERIODS[number]
export const PERIOD_LABELS: Record<BudgetPeriod, string> = {
  weekly: 'semanal', biweekly: 'quinzenal', monthly: 'mensal', semiannual: 'semestral', yearly: 'anual',
}

const brl = (value: number) => `R$ ${Number(value || 0).toFixed(2)}`

const targetProps = {
  category_name: { type: 'string', description: 'Categoria do orçamento (nome exato, como em list_categories). Nome repetido em várias categorias-mãe (ex.: "Outros"): use "Pai > Filha". Use isso OU tag_name.' },
  tag_name: { type: 'string', description: 'Tag do orçamento (nome exato). Use isso OU category_name.' },
}

const cardProps = {
  credit_card_names: { type: 'array', items: { type: 'string' }, description: 'Cartões cujo gasto entra no orçamento (substitui a lista). Gasto em conta sempre entra.' },
  include_cards: { type: 'string', enum: ['used', 'all', 'none'], description: 'Sem credit_card_names: "used" = cartões usados na categoria/tag nos últimos 6 meses (padrão na criação), "all" = todos os cartões ativos, "none" = só gasto em conta.' },
}

const limitProps = {
  amount_limit: { type: 'number', description: 'Limite em R$ por período.' },
  percentage_of_income: { type: 'number', description: 'Em vez de valor fixo: % (0-100) do realizado de um orçamento de RECEITA (income_budget_category).' },
  income_budget_category: { type: 'string', description: 'Categoria do orçamento de receita usado no percentage_of_income (ex.: "Salário").' },
}

export const BUDGET_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'list_budgets',
      description: 'Orçamentos do espaço com limite, gasto no período atual (ou no período de ref_date), quanto falta, % usado, aviso de alerta, período e cartões que entram. Só leitura.',
      parameters: {
        type: 'object',
        properties: {
          ref_date: { type: 'string', description: 'Data de referência YYYY-MM-DD pra calcular o período (padrão hoje).' },
          name: { type: 'string', description: 'Filtrar por nome (ou parte) da categoria/tag.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_create_budget',
      description: 'Propõe criar um orçamento pra uma categoria ou tag. O resumo mostra a média gasta nos últimos 3 meses e os cartões que entram. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...targetProps,
          ...limitProps,
          period: { type: 'string', enum: [...BUDGET_PERIODS], description: 'Padrão monthly.' },
          alert_threshold: { type: 'integer', description: '% do limite que dispara o alerta (1-100). Padrão 80.' },
          color: { type: 'string', description: 'Cor (#RRGGBB). Padrão: a da categoria/tag.' },
          ...cardProps,
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_budget',
      description: 'Propõe alterar um orçamento existente (achado pela categoria/tag e, se tiver mais de um, pelo período): limite, % da receita, período, alerta, cor e cartões. Campos omitidos não mudam. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...targetProps,
          current_period: { type: 'string', enum: [...BUDGET_PERIODS], description: 'Período do orçamento a alterar, se a categoria/tag tiver mais de um.' },
          ...limitProps,
          period: { type: 'string', enum: [...BUDGET_PERIODS], description: 'Novo período.' },
          alert_threshold: { type: 'integer', description: 'Novo % de alerta (1-100).' },
          color: { type: 'string', description: 'Nova cor (#RRGGBB).' },
          ...cardProps,
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_delete_budget',
      description: 'Propõe apagar um orçamento (achado pela categoria/tag e, se preciso, pelo período). Não mexe em lançamentos. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...targetProps,
          current_period: { type: 'string', enum: [...BUDGET_PERIODS], description: 'Período do orçamento, se a categoria/tag tiver mais de um.' },
        },
        required: [],
      },
    },
  },
]

// ─── Regras puras (testáveis) ───────────────────────────────────────────────

// "Saúde > Consultas" → { parent: 'Saúde', name: 'Consultas' }.
export function parseCategoryPath(raw: string): { parent: string | null; name: string } {
  const parts = String(raw || '').split(/\s*[>›/]\s*/).map((p) => p.trim()).filter(Boolean)
  if (parts.length >= 2) return { parent: parts[parts.length - 2], name: parts[parts.length - 1] }
  return { parent: null, name: parts[0] ?? '' }
}

export type LimitInput = { amount_limit?: unknown; percentage_of_income?: unknown; income_budget_category?: unknown }

// Valor fixo OU % da receita — nunca os dois, nunca nenhum (na criação).
export function validateLimit(args: LimitInput, required: boolean): { error: string } | { mode: 'amount' | 'percentage' | null } {
  const hasAmount = args.amount_limit !== undefined && args.amount_limit !== null
  const hasPct = args.percentage_of_income !== undefined && args.percentage_of_income !== null
  if (hasAmount && hasPct) return { error: 'Use amount_limit OU percentage_of_income, não os dois.' }
  if (hasAmount) {
    const v = Number(args.amount_limit)
    if (!Number.isFinite(v) || v <= 0) return { error: 'O limite precisa ser maior que zero.' }
    return { mode: 'amount' }
  }
  if (hasPct) {
    const v = Number(args.percentage_of_income)
    if (!Number.isFinite(v) || v <= 0 || v > 100) return { error: 'percentage_of_income precisa estar entre 0 e 100.' }
    if (!args.income_budget_category) return { error: 'Com percentage_of_income, informe income_budget_category (o orçamento de receita).' }
    return { mode: 'percentage' }
  }
  return required ? { error: 'Informe amount_limit (R$) ou percentage_of_income.' } : { mode: null }
}

export function validatePeriod(period: unknown): period is BudgetPeriod {
  return typeof period === 'string' && (BUDGET_PERIODS as readonly string[]).includes(period)
}

export function validateThreshold(value: unknown): boolean {
  const v = Number(value)
  return Number.isInteger(v) && v >= 1 && v <= 100
}

// Média mensal dos 3 meses fechados antes de `today` (YYYY-MM-DD).
export function lastFullMonths(today: string, count = 3): { start: string; end: string } {
  const [y, m] = today.split('-').map(Number)
  const startIndex = (y * 12 + (m - 1)) - count
  const sy = Math.floor(startIndex / 12)
  const sm = (startIndex % 12) + 1
  return { start: `${sy}-${String(sm).padStart(2, '0')}-01`, end: `${y}-${String(m).padStart(2, '0')}-01` }
}

// ─── Executores (leitura e propose_*) ──────────────────────────────────────

const todayBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

export function buildBudgetExecutors(supabase: any, workspaceId: string, today: () => string = todayBR): Record<string, (args: any) => Promise<any>> {
  // Categoria pelo nome exato (sem diferenciar maiúsculas); "Pai > Filha" desempata.
  const resolveCategory = async (raw: string): Promise<{ error: string } | { id: string; label: string; type: string; color: string | null }> => {
    // Nome com "/" ou ">" que existe inteiro (ex.: "Software/Apps") vale como
    // está; só se não existir é lido como "Pai > Filha".
    const whole = String(raw || '').trim()
    const { data: wholeMatch } = await supabase.from('categories_resolved')
      .select('id').eq('workspace_id', workspaceId).eq('is_hidden', false).ilike('name', whole).limit(1)
    const { parent, name } = wholeMatch?.length ? { parent: null, name: whole } : parseCategoryPath(raw)
    if (!name) return { error: 'Informe category_name.' }
    const { data: cats } = await supabase.from('categories_resolved')
      .select('id, name, type, parent_id, color').eq('workspace_id', workspaceId).eq('is_hidden', false).ilike('name', name)
    let matches = (cats || []).filter((c: any) => c.type === 'expense' || c.type === 'income')
    if (!matches.length) return { error: `Nenhuma categoria chamada "${name}". Veja os nomes em list_categories.` }
    const parentIds = [...new Set(matches.map((c: any) => c.parent_id).filter(Boolean))]
    const parentNames: Record<string, string> = {}
    if (parentIds.length) {
      const { data: parents } = await supabase.from('categories_resolved').select('id, name').eq('workspace_id', workspaceId).in('id', parentIds)
      for (const p of parents || []) parentNames[p.id] = p.name
    }
    const labelOf = (c: any) => (c.parent_id && parentNames[c.parent_id] ? `${parentNames[c.parent_id]} > ${c.name}` : c.name)
    if (parent) matches = matches.filter((c: any) => (parentNames[c.parent_id] || '').toLowerCase() === parent.toLowerCase())
    if (!matches.length) return { error: `Nenhuma categoria "${name}" dentro de "${parent}".` }
    if (matches.length > 1) return { error: `Mais de uma categoria "${name}": ${matches.map(labelOf).join(', ')}. Use "Pai > Filha".` }
    const c = matches[0]
    return { id: c.id, label: labelOf(c), type: c.type, color: c.color ?? null }
  }

  const resolveTag = async (raw: string): Promise<{ error: string } | { id: string; label: string; color: string | null }> => {
    const { data: tags } = await supabase.from('tags').select('id, name, color').eq('workspace_id', workspaceId).ilike('name', String(raw).trim())
    if (!tags?.length) return { error: `Nenhuma tag chamada "${raw}".` }
    return { id: tags[0].id, label: tags[0].name, color: tags[0].color ?? null }
  }

  const resolveTarget = async (args: any) => {
    if (args.category_name && args.tag_name) return { error: 'Use category_name OU tag_name, não os dois.' }
    if (args.category_name) {
      const c = await resolveCategory(args.category_name)
      if ('error' in c) return c
      return { kind: 'category' as const, category_id: c.id, tag_id: null, label: c.label, categoryType: c.type, color: c.color }
    }
    if (args.tag_name) {
      const t = await resolveTag(args.tag_name)
      if ('error' in t) return t
      return { kind: 'tag' as const, category_id: null, tag_id: t.id, label: `#${t.label}`, categoryType: 'expense', color: t.color }
    }
    return { error: 'Informe category_name ou tag_name.' }
  }

  // Cartões que entram: lista explícita, todos, nenhum ou os usados no alvo.
  const resolveCards = async (args: any, target: { category_id: string | null; tag_id: string | null; categoryType: string }, defaultMode: 'used' | null) => {
    const { data: allCards } = await supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId).eq('archived', false)
    const cards = allCards || []
    if (Array.isArray(args.credit_card_names)) {
      const ids: string[] = [], labels: string[] = []
      for (const wanted of args.credit_card_names) {
        const found = cards.filter((c: any) => c.name.toLowerCase().includes(String(wanted).toLowerCase()))
        if (!found.length) return { error: `Nenhum cartão parecido com "${wanted}".` }
        if (found.length > 1) return { error: `Mais de um cartão bate com "${wanted}": ${found.map((c: any) => c.name).join(', ')}.` }
        if (!ids.includes(found[0].id)) { ids.push(found[0].id); labels.push(found[0].name) }
      }
      return { ids, labels }
    }
    const mode = args.include_cards ?? defaultMode
    if (!mode) return null // não mexe
    if (!['used', 'all', 'none'].includes(mode)) return { error: 'include_cards deve ser used, all ou none.' }
    if (mode === 'none') return { ids: [], labels: [] }
    if (mode === 'all') return { ids: cards.map((c: any) => c.id), labels: cards.map((c: any) => c.name) }

    // used: cartões com lançamento no alvo nos últimos 6 meses.
    const since = new Date(Date.now() - 183 * 86_400_000).toISOString().slice(0, 10)
    const txType = target.categoryType === 'income' ? 'income' : 'expense'
    let used: string[] = []
    if (target.category_id) {
      const { data } = await supabase.from('transactions').select('credit_card_id')
        .eq('workspace_id', workspaceId).eq('category_id', target.category_id).eq('type', txType)
        .not('credit_card_id', 'is', null).gte('date', since).limit(2000)
      used = (data || []).map((t: any) => t.credit_card_id)
    } else if (target.tag_id) {
      const { data } = await supabase.from('transaction_tags').select('transactions!inner(credit_card_id, workspace_id, date, type)')
        .eq('tag_id', target.tag_id).eq('transactions.workspace_id', workspaceId).eq('transactions.type', 'expense')
        .not('transactions.credit_card_id', 'is', null).gte('transactions.date', since).limit(2000)
      used = (data || []).map((r: any) => r.transactions?.credit_card_id).filter(Boolean)
    }
    const set = new Set(used)
    const chosen = cards.filter((c: any) => set.has(c.id))
    return { ids: chosen.map((c: any) => c.id), labels: chosen.map((c: any) => c.name) }
  }

  // Média mensal gasta no alvo nos 3 meses fechados (conta + cartões escolhidos).
  const recentAverage = async (target: { category_id: string | null; tag_id: string | null; categoryType: string }, cardIds: string[]) => {
    const { start, end } = lastFullMonths(today())
    const txType = target.categoryType === 'income' ? 'income' : 'expense'
    let rows: any[] = []
    if (target.category_id) {
      const { data } = await supabase.from('transactions').select('amount, account_id, credit_card_id')
        .eq('workspace_id', workspaceId).eq('category_id', target.category_id).eq('type', txType)
        .gte('date', start).lt('date', end).limit(5000)
      rows = data || []
    } else if (target.tag_id) {
      const { data } = await supabase.from('transaction_tags').select('transactions!inner(amount, account_id, credit_card_id, workspace_id, date, type)')
        .eq('tag_id', target.tag_id).eq('transactions.workspace_id', workspaceId).eq('transactions.type', 'expense')
        .gte('transactions.date', start).lt('transactions.date', end).limit(5000)
      rows = (data || []).map((r: any) => r.transactions).filter(Boolean)
    }
    const cardSet = new Set(cardIds)
    const total = rows.filter((t) => t.account_id || cardSet.has(t.credit_card_id)).reduce((s, t) => s + Number(t.amount || 0), 0)
    return Math.round((total / 3) * 100) / 100
  }

  const findBudget = async (args: any) => {
    const target = await resolveTarget(args)
    if ('error' in target) return target
    let query = supabase.from('budgets').select('id, period, amount_limit, percentage_of_income, income_budget_id, alert_threshold, color')
      .eq('workspace_id', workspaceId)
    query = target.category_id ? query.eq('category_id', target.category_id) : query.eq('tag_id', target.tag_id)
    const { data: budgets } = await query
    let list = budgets || []
    if (args.current_period) list = list.filter((b: any) => b.period === args.current_period)
    if (!list.length) return { error: `Não há orçamento${args.current_period ? ` ${PERIOD_LABELS[args.current_period as BudgetPeriod] ?? args.current_period}` : ''} pra ${target.label}.` }
    if (list.length > 1) return { error: `${target.label} tem mais de um orçamento (${list.map((b: any) => PERIOD_LABELS[b.period as BudgetPeriod] ?? b.period).join(', ')}): informe current_period.` }
    return { target, budget: list[0] }
  }

  const resolveIncomeBudget = async (categoryName: string) => {
    const c = await resolveCategory(categoryName)
    if ('error' in c) return c
    if (c.type !== 'income') return { error: `"${c.label}" não é categoria de receita.` }
    const { data: b } = await supabase.from('budgets').select('id').eq('workspace_id', workspaceId).eq('category_id', c.id).limit(1).maybeSingle()
    if (!b) return { error: `Não existe orçamento de receita pra ${c.label}. Crie ele antes.` }
    return { id: b.id, label: c.label }
  }

  return {
    list_budgets: async (args: any) => {
      const ref = args.ref_date && /^\d{4}-\d{2}-\d{2}$/.test(args.ref_date) ? `${args.ref_date}T12:00:00-03:00` : new Date().toISOString()
      const { data: status, error } = await supabase.rpc('get_budget_status_for_date', { filter_workspace_id: workspaceId, p_ref: ref })
      if (error) return { error: error.message }
      const ids = (status || []).map((s: any) => s.budget_id)
      if (!ids.length) return { budgets: [], note: 'Nenhum orçamento cadastrado.' }
      const [{ data: raw }, { data: links }] = await Promise.all([
        supabase.from('budgets').select('id, alert_threshold').in('id', ids).eq('workspace_id', workspaceId),
        supabase.from('budget_credit_cards').select('budget_id, credit_cards(name)').in('budget_id', ids),
      ])
      const threshold = Object.fromEntries((raw || []).map((b: any) => [b.id, b.alert_threshold ?? 80]))
      const cardsOf: Record<string, string[]> = {}
      for (const l of links || []) (cardsOf[l.budget_id] ||= []).push(l.credit_cards?.name)
      const nameById = Object.fromEntries((status || []).map((s: any) => [s.budget_id, s.name]))
      const filter = args.name ? String(args.name).toLowerCase() : null

      const budgets = (status || [])
        .filter((s: any) => !filter || String(s.name || '').toLowerCase().includes(filter))
        .map((s: any) => {
          const limit = s.amount_limit === null ? null : Number(s.amount_limit)
          const spent = Number(s.current_spent) || 0
          const pct = limit ? Math.round((spent / limit) * 100) : null
          const alert = threshold[s.budget_id] ?? 80
          return {
            name: s.name,
            target: s.type,
            category_type: s.category_type,
            period: s.period,
            period_label: PERIOD_LABELS[s.period as BudgetPeriod] ?? s.period,
            period_start: String(s.period_start).slice(0, 10),
            period_end: String(s.period_end).slice(0, 10),
            limit,
            percentage_of_income: s.percentage_of_income === null ? null : Number(s.percentage_of_income),
            income_budget: s.income_budget_id ? nameById[s.income_budget_id] ?? null : null,
            spent,
            remaining: limit === null ? null : Math.round((limit - spent) * 100) / 100,
            used_percent: pct,
            alert_threshold: alert,
            status: pct === null ? 'sem limite' : pct > 100 ? 'estourado' : pct >= alert ? 'alerta' : 'ok',
            credit_cards: (cardsOf[s.budget_id] || []).filter(Boolean),
          }
        })
        .sort((a: any, b: any) => (b.used_percent ?? -1) - (a.used_percent ?? -1))
      return { budgets }
    },

    propose_create_budget: async (args: any) => {
      const target = await resolveTarget(args)
      if ('error' in target) return target
      const period = args.period ?? 'monthly'
      if (!validatePeriod(period)) return { error: `Período inválido: ${period}.` }
      const limit = validateLimit(args, true)
      if ('error' in limit) return limit
      if (args.alert_threshold !== undefined && !validateThreshold(args.alert_threshold)) return { error: 'alert_threshold deve ser um inteiro de 1 a 100.' }

      let dupQuery = supabase.from('budgets').select('id').eq('workspace_id', workspaceId).eq('period', period)
      dupQuery = target.category_id ? dupQuery.eq('category_id', target.category_id) : dupQuery.eq('tag_id', target.tag_id)
      const { data: dup } = await dupQuery.limit(1)
      if (dup?.length) return { error: `Já existe orçamento ${PERIOD_LABELS[period]} pra ${target.label}: use propose_update_budget.` }

      let income: { id: string; label: string } | null = null
      if (limit.mode === 'percentage') {
        const r = await resolveIncomeBudget(args.income_budget_category)
        if ('error' in r) return r
        income = r
      }

      const cards = await resolveCards(args, target, target.kind === 'category' && target.categoryType === 'income' ? null : 'used')
      if (cards && 'error' in cards) return cards
      const cardIds = cards?.ids ?? []
      const cardLabels = cards?.labels ?? []
      const average = period === 'monthly' ? await recentAverage(target, cardIds) : null

      const limitLabel = limit.mode === 'amount' ? `${brl(Number(args.amount_limit))} ${PERIOD_LABELS[period]}` : `${Number(args.percentage_of_income)}% do orçamento de ${income!.label}`
      const cardsLabel = cardLabels.length ? cardLabels.join(', ') : 'nenhum (só gasto em conta)'
      const summary = `Criar orçamento de ${target.label}: ${limitLabel}, alerta em ${args.alert_threshold ?? 80}%, cartões: ${cardsLabel}.`
        + (average !== null ? ` Média dos últimos 3 meses: ${brl(average)}.` : '')

      return {
        requires_confirmation: true,
        action: 'create_budget',
        summary,
        payload: {
          category_id: target.category_id, tag_id: target.tag_id, period,
          amount_limit: limit.mode === 'amount' ? Math.round(Number(args.amount_limit) * 100) / 100 : null,
          percentage_of_income: limit.mode === 'percentage' ? Number(args.percentage_of_income) : null,
          income_budget_id: income?.id ?? null,
          alert_threshold: args.alert_threshold ?? 80,
          color: args.color || null,
          credit_card_ids: cardIds,
          label: target.label,
        },
        card: {
          title: 'Novo orçamento',
          items: [
            { label: target.kind === 'category' ? 'Categoria' : 'Tag', value: target.label },
            { label: 'Limite', value: limitLabel },
            { label: 'Alerta', value: `${args.alert_threshold ?? 80}%` },
            { label: 'Cartões', value: cardsLabel },
            ...(average !== null ? [{ label: 'Média 3 meses', value: brl(average) }] : []),
          ],
        },
      }
    },

    propose_update_budget: async (args: any) => {
      const found = await findBudget(args)
      if ('error' in found) return found
      const { target, budget } = found

      const limit = validateLimit(args, false)
      if ('error' in limit) return limit
      if (args.period !== undefined && !validatePeriod(args.period)) return { error: `Período inválido: ${args.period}.` }
      if (args.alert_threshold !== undefined && !validateThreshold(args.alert_threshold)) return { error: 'alert_threshold deve ser um inteiro de 1 a 100.' }

      const changes: Record<string, unknown> = {}
      const lines: string[] = []
      if (limit.mode === 'amount') {
        changes.amount_limit = Math.round(Number(args.amount_limit) * 100) / 100
        changes.percentage_of_income = null
        changes.income_budget_id = null
        lines.push(`limite ${budget.amount_limit !== null ? `${brl(Number(budget.amount_limit))} → ` : ''}${brl(Number(changes.amount_limit))}`)
      } else if (limit.mode === 'percentage') {
        const r = await resolveIncomeBudget(args.income_budget_category)
        if ('error' in r) return r
        if (r.id === budget.id) return { error: 'O orçamento não pode usar ele mesmo como receita.' }
        changes.amount_limit = null
        changes.percentage_of_income = Number(args.percentage_of_income)
        changes.income_budget_id = r.id
        lines.push(`limite → ${Number(args.percentage_of_income)}% do orçamento de ${r.label}`)
      }
      if (args.period !== undefined && args.period !== budget.period) {
        let dupQuery = supabase.from('budgets').select('id').eq('workspace_id', workspaceId).eq('period', args.period).neq('id', budget.id)
        dupQuery = target.category_id ? dupQuery.eq('category_id', target.category_id) : dupQuery.eq('tag_id', target.tag_id)
        const { data: dup } = await dupQuery.limit(1)
        if (dup?.length) return { error: `Já existe orçamento ${PERIOD_LABELS[args.period as BudgetPeriod]} pra ${target.label}.` }
        changes.period = args.period
        lines.push(`período ${PERIOD_LABELS[budget.period as BudgetPeriod] ?? budget.period} → ${PERIOD_LABELS[args.period as BudgetPeriod]}`)
      }
      if (args.alert_threshold !== undefined) {
        changes.alert_threshold = Number(args.alert_threshold)
        lines.push(`alerta ${budget.alert_threshold ?? 80}% → ${args.alert_threshold}%`)
      }
      if (args.color) {
        changes.color = args.color
        lines.push(`cor ${args.color}`)
      }
      const cards = await resolveCards(args, target, null)
      if (cards && 'error' in cards) return cards
      if (cards) lines.push(`cartões → ${cards.labels.length ? cards.labels.join(', ') : 'nenhum (só conta)'}`)
      if (!lines.length) return { error: 'Nada pra alterar: informe amount_limit, percentage_of_income, period, alert_threshold, color ou cartões.' }

      const summary = `Alterar orçamento de ${target.label} (${PERIOD_LABELS[budget.period as BudgetPeriod] ?? budget.period}): ${lines.join('; ')}.`
      return {
        requires_confirmation: true,
        action: 'update_budget',
        summary,
        payload: { budget_id: budget.id, changes, credit_card_ids: cards ? cards.ids : null, label: target.label },
        card: { title: 'Alterar orçamento', items: [{ label: target.kind === 'category' ? 'Categoria' : 'Tag', value: target.label }, ...lines.map((l) => ({ label: 'Muda', value: l }))] },
      }
    },

    propose_delete_budget: async (args: any) => {
      const found = await findBudget(args)
      if ('error' in found) return found
      const { target, budget } = found
      const limitLabel = budget.amount_limit !== null ? brl(Number(budget.amount_limit)) : `${Number(budget.percentage_of_income)}% da receita`
      return {
        requires_confirmation: true,
        action: 'delete_budget',
        summary: `Apagar o orçamento ${PERIOD_LABELS[budget.period as BudgetPeriod] ?? budget.period} de ${target.label} (${limitLabel}). Lançamentos não mudam.`,
        payload: { budget_id: budget.id, label: target.label },
        card: { title: 'Apagar orçamento', items: [{ label: target.kind === 'category' ? 'Categoria' : 'Tag', value: target.label }, { label: 'Limite', value: limitLabel }] },
      }
    },
  }
}

// ─── Gravação ───────────────────────────────────────────────────────────────

export function buildBudgetCommitHandlers(supabase: any, workspaceId: string): Record<string, (payload: any) => Promise<string>> {
  const assertOwned = async (table: string, ids: string[]) => {
    if (!ids.length) return
    const { data } = await supabase.from(table).select('id').eq('workspace_id', workspaceId).in('id', ids)
    if ((data || []).length !== new Set(ids).size) throw new Error('Item não encontrado neste espaço.')
  }

  const replaceCards = async (budgetId: string, cardIds: string[]) => {
    await assertOwned('credit_cards', cardIds)
    const { error: delError } = await supabase.from('budget_credit_cards').delete().eq('budget_id', budgetId)
    if (delError) throw new Error(delError.message)
    if (cardIds.length) {
      const { error } = await supabase.from('budget_credit_cards').insert(cardIds.map((id) => ({ budget_id: budgetId, credit_card_id: id })))
      if (error) throw new Error(error.message)
    }
  }

  const link = (id: string) => `https://domus.fwahl.me/budgets/${id}`

  return {
    create_budget: async (payload: any) => {
      if (payload.category_id) {
        const { data: cat } = await supabase.from('categories_resolved').select('id').eq('workspace_id', workspaceId).eq('id', payload.category_id).maybeSingle()
        if (!cat) throw new Error('Categoria não encontrada.')
      }
      if (payload.tag_id) await assertOwned('tags', [payload.tag_id])
      if (payload.income_budget_id) await assertOwned('budgets', [payload.income_budget_id])
      const { data: inserted, error } = await supabase.from('budgets').insert({
        workspace_id: workspaceId,
        category_id: payload.category_id, tag_id: payload.tag_id, period: payload.period,
        amount_limit: payload.amount_limit, percentage_of_income: payload.percentage_of_income, income_budget_id: payload.income_budget_id,
        alert_threshold: payload.alert_threshold, color: payload.color,
      }).select('id').single()
      if (error) throw new Error(error.code === '23505' ? 'Já existe um orçamento pra essa categoria/tag nesse período.' : error.message)
      await replaceCards(inserted.id, payload.credit_card_ids || [])
      return `Orçamento de ${payload.label} criado. ${link(inserted.id)}`
    },

    update_budget: async (payload: any) => {
      await assertOwned('budgets', [payload.budget_id])
      if (payload.changes?.income_budget_id) await assertOwned('budgets', [payload.changes.income_budget_id])
      if (payload.changes && Object.keys(payload.changes).length) {
        const { error } = await supabase.from('budgets').update(payload.changes).eq('id', payload.budget_id).eq('workspace_id', workspaceId)
        if (error) throw new Error(error.code === '23505' ? 'Já existe um orçamento pra essa categoria/tag nesse período.' : error.message)
      }
      if (Array.isArray(payload.credit_card_ids)) await replaceCards(payload.budget_id, payload.credit_card_ids)
      return `Orçamento de ${payload.label} atualizado. ${link(payload.budget_id)}`
    },

    delete_budget: async (payload: any) => {
      await assertOwned('budgets', [payload.budget_id])
      const { error } = await supabase.from('budgets').delete().eq('id', payload.budget_id).eq('workspace_id', workspaceId)
      if (error) throw new Error(error.message)
      return `Orçamento de ${payload.label} apagado.`
    },
  }
}
