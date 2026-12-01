// Menu lateral (opção G do redesenho): todas as telas visíveis, em 5 grupos,
// com informação curta ao lado de algumas e um "+" para criar sem abrir a tela
// antes. A barra inferior do celular e as abas das telas continuam em
// sections.ts.
//
// - info: chave de useMenuSummary (valor calculado ao abrir o menu).
// - quick: ação do "+"; abre a tela com ?novo=<valor>, que a própria tela
//   trata (abre o formulário de criação e limpa o parâmetro).

export type MenuIconName =
  | 'home' | 'timeline' | 'calendar' | 'chart' | 'chat'
  | 'list' | 'inbox' | 'minus' | 'plus' | 'transfer' | 'bank' | 'card' | 'layers'
  | 'pie' | 'receipt' | 'repeat' | 'flag' | 'up' | 'down'
  | 'box' | 'chef' | 'cart' | 'tv'
  | 'folder' | 'tag' | 'sliders' | 'pin' | 'gear'

export type MenuInfoKey =
  | 'fixedExpenses' | 'payables' | 'receivables' | 'installments'
  | 'accounts' | 'cards' | 'budgets' | 'subscriptions'

export interface MenuQuickAction {
  /** Texto do botão (tooltip) e da ação na busca rápida. */
  label: string
  /** Para onde ir: a rota com ?novo=<value> (ou o path direto quando to é dado). */
  value?: string
  to?: string
}

export interface MenuItem {
  label: string
  path: string
  icon: MenuIconName
  info?: MenuInfoKey
  quick?: MenuQuickAction
}

export interface MenuGroup {
  id: string
  title: string
  items: MenuItem[]
}

export const MENU_GROUPS: MenuGroup[] = [
  {
    id: 'geral',
    title: 'Visão geral',
    items: [
      { label: 'Início', path: '/dashboard', icon: 'home' },
      { label: 'Timeline', path: '/timeline', icon: 'timeline' },
      { label: 'Calendário', path: '/calendar', icon: 'calendar', quick: { label: 'Novo evento', value: 'evento' } },
      { label: 'Gráficos', path: '/graphs', icon: 'chart' },
      { label: 'Cato', path: '/chat', icon: 'chat' },
    ],
  },
  {
    id: 'dinheiro',
    title: 'Dinheiro',
    items: [
      { label: 'Extrato', path: '/transactions/statement', icon: 'list', quick: { label: 'Novo lançamento', value: 'expense' } },
      { label: 'A conferir', path: '/transactions/bank-feed', icon: 'inbox' },
      { label: 'Despesas', path: '/transactions/expense', icon: 'minus', quick: { label: 'Nova despesa', value: '1' } },
      { label: 'Receitas', path: '/transactions/income', icon: 'plus', quick: { label: 'Nova receita', value: '1' } },
      { label: 'Transferências', path: '/transactions/transfer', icon: 'transfer', quick: { label: 'Nova transferência', value: '1' } },
      { label: 'Contas', path: '/accounts', icon: 'bank', info: 'accounts' },
      { label: 'Cartões', path: '/credit-cards', icon: 'card', info: 'cards' },
      { label: 'Parcelas', path: '/credit-cards/installments', icon: 'layers', info: 'installments' },
    ],
  },
  {
    id: 'planejar',
    title: 'Planejar',
    items: [
      { label: 'Orçamentos', path: '/budgets', icon: 'pie', info: 'budgets' },
      { label: 'Gastos fixos', path: '/planning/fixed-expenses', icon: 'receipt', info: 'fixedExpenses' },
      { label: 'Assinaturas', path: '/subscriptions', icon: 'repeat', info: 'subscriptions', quick: { label: 'Nova assinatura', value: '1' } },
      { label: 'Objetivos', path: '/goals', icon: 'flag' },
      { label: 'A pagar', path: '/transactions/payables', icon: 'up', info: 'payables' },
      { label: 'A receber', path: '/transactions/receivables', icon: 'down', info: 'receivables' },
    ],
  },
  {
    id: 'casa',
    title: 'Casa',
    items: [
      { label: 'Estoque', path: '/inventory/items', icon: 'box', quick: { label: 'Novo item no estoque', value: '1' } },
      { label: 'Cozinha', path: '/kitchen/recipes', icon: 'chef', quick: { label: 'Nova receita', to: '/kitchen/recipes/new?modo=manual' } },
      { label: 'Compras', path: '/shopping', icon: 'cart', quick: { label: 'Nova lista de compras', value: '1' } },
      { label: 'Streaming', path: '/streaming-codes', icon: 'tv' },
    ],
  },
  {
    id: 'ajustes',
    title: 'Ajustes',
    items: [
      { label: 'Categorias', path: '/categories', icon: 'folder' },
      { label: 'Tags', path: '/tags', icon: 'tag' },
      { label: 'Regras', path: '/rules', icon: 'sliders' },
      { label: 'Locais e marcas', path: '/inventory/catalogs', icon: 'pin' },
      { label: 'Configurações', path: '/settings', icon: 'gear' },
    ],
  },
]

// Rotas que pertencem a um item sem começar pelo path dele (telas de detalhe).
const EXTRA_PREFIXES: Record<string, string[]> = {
  '/transactions/statement': ['/transactions/series'],
  '/inventory/items': ['/inventory/scan'],
}

const matches = (routePath: string, path: string) =>
  routePath === path || (path !== '/' && routePath.startsWith(`${path}/`))

/** Path do item do menu que representa a rota (o prefixo mais longo vence). */
export function findActiveMenuPath(routePath: string): string | null {
  let best: string | null = null
  let bestLength = -1
  for (const item of MENU_GROUPS.flatMap((g) => g.items)) {
    for (const prefix of [item.path, ...(EXTRA_PREFIXES[item.path] ?? [])]) {
      if (matches(routePath, prefix) && prefix.length > bestLength) {
        best = item.path
        bestLength = prefix.length
      }
    }
  }
  return best
}

/** Com os valores escondidos (botão de ocultar saldos): "R$ 1.234" vira "R$ ••••". */
export const maskMoney = (text: string): string => text.replace(/R\$\s?-?[\d.,]+/g, 'R$ ••••')

/** Rota que o "+" abre. */
export function quickActionRoute(item: MenuItem): string | null {
  if (!item.quick) return null
  if (item.quick.to) return item.quick.to
  return `${item.path}?novo=${encodeURIComponent(item.quick.value ?? '1')}`
}

// ─── Busca rápida (⌘K) ──────────────────────────────────────────────────────

export const normalizeSearch = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

export interface SearchScreen { label: string; group: string; path: string; icon: MenuIconName }
export interface SearchAction { label: string; where: string; to: string }

const SUGGESTED = ['/dashboard', '/transactions/statement', '/planning/fixed-expenses', '/shopping']

/** Telas e ações que combinam com o texto (vazio: sugestões). */
export function searchMenu(query: string): { screens: SearchScreen[]; actions: SearchAction[] } {
  const q = normalizeSearch(query)
  const screens = MENU_GROUPS.flatMap((g) => g.items.map((i) => ({ label: i.label, group: g.title, path: i.path, icon: i.icon })))
  const actions = MENU_GROUPS.flatMap((g) => g.items
    .filter((i) => i.quick)
    .map((i) => ({ label: i.quick!.label, where: i.label, to: quickActionRoute(i)! })))
  if (!q) {
    return {
      screens: SUGGESTED.map((p) => screens.find((s) => s.path === p)!).filter(Boolean),
      actions: actions.slice(0, 4),
    }
  }
  return {
    screens: screens.filter((s) => normalizeSearch(s.label).includes(q) || normalizeSearch(s.group).includes(q)).slice(0, 6),
    actions: actions.filter((a) => normalizeSearch(a.label).includes(q) || normalizeSearch(a.where).includes(q)).slice(0, 6),
  }
}
