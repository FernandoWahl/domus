// Papéis do espaço no Cato, no Telegram e no MCP (docs/13-papeis-e-permissoes.md).
// O Visualizador consulta as finanças e mexe só na casa (compras, estoque,
// agenda sem custo) e nas próprias memórias. É uma LISTA DE PERMITIDOS:
// ferramenta nova nasce bloqueada pro Visualizador até ser classificada aqui.

export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer'

export const canWriteFinance = (role: string | null | undefined) => role === 'owner' || role === 'admin' || role === 'member'
export const isAdminRole = (role: string | null | undefined) => role === 'owner' || role === 'admin'
export const isOwnerRole = (role: string | null | undefined) => role === 'owner'

export const VIEWER_DENIED =
  'Você está como Visualizador neste espaço: dá pra consultar as finanças e mexer na casa (lista de compras, estoque, agenda), ' +
  'mas não lançar nem alterar dados financeiros. Peça pra um membro ou administrador.'

// Consultas, casa e memória.
export const VIEWER_TOOLS = new Set([
  // consultas
  'list_categories', 'list_tags', 'query_transactions', 'get_spending_total', 'get_category_spending_summary',
  'get_account_monthly_summary', 'get_credit_card_invoices', 'query_events', 'get_day_agenda', 'list_shopping_lists',
  'get_cashflow_projection', 'get_payables', 'get_receivables', 'list_finance_attachments', 'get_account_bank_details', 'list_budgets',
  'get_fixed_expenses',
  // blocos visuais
  'render_card', 'render_choices', 'render_links', 'render_chart',
  // casa
  'propose_estoque_consumption', 'propose_estoque_entry',
  'propose_create_event', 'propose_update_event', 'propose_delete_event',
  'add_shopping_items', 'check_shopping_items', 'propose_create_shopping_list',
  // receitas (Casa › Cozinha)
  'search_recipes', 'get_recipe', 'propose_save_recipe', 'propose_update_recipe', 'propose_log_cooked',
  'propose_add_recipe_to_shopping', 'propose_delete_recipe',
  // memória
  'save_memory', 'forget_memory',
])

// Ações confirmadas (commit handlers) permitidas ao Visualizador.
export const VIEWER_ACTIONS = new Set([
  'estoque_consumption', 'estoque_entry', 'create_event', 'update_event', 'delete_event', 'create_shopping_list',
  'save_recipe', 'update_recipe', 'log_recipe_cooked', 'add_recipe_to_shopping', 'delete_recipe',
])

export const VIEWER_PROMPT = `
    PAPEL DE QUEM ESTÁ FALANDO: VISUALIZADOR. Pode consultar tudo (saldos,
    gastos, faturas, agenda) e mexer na casa: lista de compras, estoque,
    receitas e eventos da agenda SEM custo. NÃO pode lançar, editar ou apagar
    lançamentos, nem mexer em categorias, tags, regras ou assinaturas, nem
    pôr custo em evento. Se pedir algo assim, explique em uma frase que o
    papel dele é Visualizador e que um membro ou administrador pode fazer.
`

// deno-lint-ignore no-explicit-any
type ToolDefinition = { function: { name: string } } & Record<string, any>

export function toolsForRole<T extends ToolDefinition>(definitions: T[], role: string | null | undefined): T[] {
  if (canWriteFinance(role)) return definitions
  return definitions.filter((d) => VIEWER_TOOLS.has(d.function.name))
}

// deno-lint-ignore no-explicit-any
type Executor = (args: any) => Promise<any>

// Defesa em profundidade: mesmo que o modelo chame uma ferramenta que não
// estava na lista (tool_call cru no texto), o Visualizador recebe o aviso.
export function executorsForRole(executors: Record<string, Executor>, role: string | null | undefined): Record<string, Executor> {
  if (canWriteFinance(role)) return executors
  const guarded: Record<string, Executor> = {}
  for (const [name, fn] of Object.entries(executors)) {
    guarded[name] = VIEWER_TOOLS.has(name) ? fn : async () => ({ error: VIEWER_DENIED })
  }
  return guarded
}

// deno-lint-ignore no-explicit-any
type CommitHandler = (payload: any) => Promise<string>

export function commitHandlersForRole(handlers: Record<string, CommitHandler>, role: string | null | undefined): Record<string, CommitHandler> {
  if (canWriteFinance(role)) return handlers
  const guarded: Record<string, CommitHandler> = {}
  for (const [action, fn] of Object.entries(handlers)) {
    if (!VIEWER_ACTIONS.has(action)) {
      guarded[action] = () => Promise.reject(new Error(VIEWER_DENIED))
    } else if (action === 'create_event' || action === 'update_event') {
      // Custo de evento vira despesa: finanças.
      guarded[action] = (payload) => (payload?.cost ? Promise.reject(new Error(VIEWER_DENIED)) : fn(payload))
    } else if (action === 'delete_event') {
      // Apaga só o evento; a despesa ligada (se houver) fica pra quem pode.
      guarded[action] = (payload) => fn({ ...payload, delete_cost: false })
    } else {
      guarded[action] = fn
    }
  }
  return guarded
}

// deno-lint-ignore no-explicit-any
export async function memberRole(supabase: any, workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
  const { data } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .maybeSingle()
  return (data?.role as WorkspaceRole | undefined) ?? null
}
