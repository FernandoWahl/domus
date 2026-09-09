// Resolve nome→id (categoria/tag/conta/cartão) pra filtros extraídos de uma
// pergunta em linguagem natural — usado só por search-transactions-nl.
// Não reusa chat/index.ts de propósito: lá a resolução está misturada com a
// montagem da query Postgrest (early-return de "vazio"), comportamento
// diferente do que essa function precisa (só devolver ids resolvidos pro
// frontend aplicar nos filtros já existentes da tela).

export interface NlFilterArgs {
  start_date?: string
  end_date?: string
  type?: 'income' | 'expense' | 'transfer'
  category_name?: string
  tag_name?: string
  account_name?: string
  credit_card_name?: string
  merchant_search?: string
  done?: boolean
}

export interface ResolvedNlFilters {
  startDate?: string
  endDate?: string
  type?: string
  categoryIds: string[]
  tagIds: string[]
  accountId?: string
  creditCardId?: string
  merchantSearch?: string
  done?: boolean
  note?: string
}

export async function resolveNlFilters(
  supabase: any,
  workspaceId: string,
  args: NlFilterArgs,
): Promise<ResolvedNlFilters> {
  const result: ResolvedNlFilters = { categoryIds: [], tagIds: [] }
  const notes: string[] = []

  if (args.start_date) result.startDate = args.start_date
  if (args.end_date) result.endDate = args.end_date
  if (args.type) result.type = args.type
  if (typeof args.done === 'boolean') result.done = args.done
  if (args.merchant_search) result.merchantSearch = args.merchant_search

  if (args.category_name) {
    const { data } = await supabase
      .from('categories')
      .select('id')
      .or(`workspace_id.eq.${workspaceId},workspace_id.is.null`)
      .ilike('name', `%${args.category_name}%`)
    const ids = (data || []).map((c: any) => c.id)
    if (!ids.length) notes.push(`Nenhuma categoria parecida com "${args.category_name}" encontrada.`)
    result.categoryIds = ids
  }

  if (args.tag_name) {
    const { data } = await supabase
      .from('tags')
      .select('id')
      .eq('workspace_id', workspaceId)
      .ilike('name', `%${args.tag_name}%`)
    const ids = (data || []).map((t: any) => t.id)
    if (!ids.length) notes.push(`Nenhuma tag parecida com "${args.tag_name}" encontrada.`)
    result.tagIds = ids
  }

  if (args.account_name) {
    const { data } = await supabase
      .from('accounts')
      .select('id')
      .eq('workspace_id', workspaceId)
      .ilike('name', `%${args.account_name}%`)
    const ids = (data || []).map((a: any) => a.id)
    if (!ids.length) notes.push(`Nenhuma conta parecida com "${args.account_name}" encontrada.`)
    else result.accountId = ids[0]
  }

  if (args.credit_card_name) {
    const { data } = await supabase
      .from('credit_cards')
      .select('id')
      .eq('workspace_id', workspaceId)
      .ilike('name', `%${args.credit_card_name}%`)
    const ids = (data || []).map((c: any) => c.id)
    if (!ids.length) notes.push(`Nenhum cartão parecido com "${args.credit_card_name}" encontrado.`)
    else result.creditCardId = ids[0]
  }

  if (notes.length) result.note = notes.join(' ')
  return result
}
