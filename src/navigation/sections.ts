// Estrutura do menu (opção 3 do replanejamento): destinos fixos + "Mais".
// Usada pela sidebar (desktop), pela barra inferior (PWA no celular) e pelas
// abas de seção que aparecem no topo das telas agrupadas.

export interface SectionTab {
  label: string
  icon: string
  path: string
  /** Mostra o contador de "A conferir" (notificações do celular pendentes) ao lado. */
  badge?: 'review'
}

export interface NavDestination {
  name: string
  /** Rótulo curto pra barra inferior do celular. */
  shortName?: string
  icon: string
  path: string
  badge?: 'review'
  /** Telas que viram abas dentro deste destino. */
  tabs?: SectionTab[]
}

export const PRIMARY_DESTINATIONS: NavDestination[] = [
  { name: 'Início', icon: 'md-home', path: '/dashboard' },
  { name: 'Timeline', icon: 'md-timeline', path: '/timeline' },
  {
    name: 'Lançamentos',
    icon: 'md-receiptlong',
    path: '/transactions/statement',
    tabs: [
      { label: 'Extrato', icon: 'fa-file-alt', path: '/transactions/statement' },
      { label: 'Receitas', icon: 'fa-plus-circle', path: '/transactions/income' },
      { label: 'Despesas', icon: 'fa-minus-circle', path: '/transactions/expense' },
      { label: 'Transferências', icon: 'fa-exchange-alt', path: '/transactions/transfer' },
      // Importar fica fora enquanto a tela está sem manutenção; a rota
      // /transactions/import continua acessível pela URL.
    ],
  },
  {
    name: 'Contas e cartões',
    shortName: 'Contas',
    icon: 'md-accountbalancewallet',
    path: '/accounts',
    tabs: [
      { label: 'Contas', icon: 'md-accountbalance', path: '/accounts' },
      { label: 'Cartões', icon: 'fa-credit-card', path: '/credit-cards' },
      { label: 'Parcelas', icon: 'md-payments', path: '/credit-cards/installments' },
    ],
  },
  {
    name: 'Planejar',
    icon: 'md-savings',
    path: '/budgets',
    badge: 'review',
    tabs: [
      { label: 'Orçamentos', icon: 'fa-chart-pie', path: '/budgets' },
      { label: 'Assinaturas', icon: 'fa-sync-alt', path: '/subscriptions' },
      { label: 'Gastos fixos', icon: 'fa-file-invoice-dollar', path: '/planning/fixed-expenses' },
      { label: 'Objetivos', icon: 'fa-flag', path: '/goals' },
      { label: 'A conferir', icon: 'md-assignment', path: '/transactions/bank-feed', badge: 'review' },
      { label: 'A receber', icon: 'md-handshake', path: '/transactions/receivables' },
      { label: 'A pagar', icon: 'md-requestquote', path: '/transactions/payables' },
    ],
  },
  {
    name: 'Casa',
    icon: 'md-kitchen',
    path: '/inventory/items',
    tabs: [
      { label: 'Estoque', icon: 'md-kitchen', path: '/inventory/items' },
      { label: 'Cozinha', icon: 'md-restaurant', path: '/kitchen/recipes' },
      { label: 'Compras', icon: 'md-shoppingcart', path: '/shopping' },
      { label: 'Streaming', icon: 'md-movie', path: '/streaming-codes' },
    ],
  },
]

export const MORE_DESTINATIONS: NavDestination[] = [
  { name: 'Cato', icon: 'fa-comments', path: '/chat' },
  { name: 'Calendário', icon: 'md-event', path: '/calendar' },
  { name: 'Gráficos', icon: 'fa-chart-line', path: '/graphs' },
  {
    name: 'Categorias, tags e regras',
    icon: 'md-category',
    path: '/categories',
    tabs: [
      { label: 'Categorias', icon: 'fa-folder', path: '/categories' },
      { label: 'Tags', icon: 'fa-tag', path: '/tags' },
      { label: 'Regras', icon: 'md-tune', path: '/rules' },
    ],
  },
  { name: 'Localizações e marcas', icon: 'md-locationon', path: '/inventory/catalogs' },
  { name: 'Configurações', icon: 'md-settings', path: '/settings' },
]

// Rotas que pertencem a um destino sem estar nas abas dele (telas de detalhe,
// séries recorrentes etc.).
const EXTRA_PREFIXES: Record<string, string[]> = {
  '/transactions/statement': ['/transactions'],
  '/inventory/items': ['/inventory/scan'],
}

/** `path` é a rota ou uma sub-rota dela (ex.: /credit-cards/:id/invoices). */
export function pathMatches(routePath: string, path: string): boolean {
  return routePath === path || (path !== '/' && routePath.startsWith(`${path}/`))
}

// Tamanho do caminho mais longo do destino que casa com a rota (-1 = nenhum).
function matchLength(dest: NavDestination, routePath: string): number {
  const prefixes = [dest.path, ...(dest.tabs ?? []).map((t) => t.path), ...(EXTRA_PREFIXES[dest.path] ?? [])]
  return Math.max(-1, ...prefixes.filter((p) => pathMatches(routePath, p)).map((p) => p.length))
}

/**
 * Destino (fixo ou do "Mais") que contém a rota atual. O caminho mais
 * específico vence: /transactions/payables é aba do Planejar, mesmo com
 * Lançamentos cobrindo todo /transactions.
 */
export function findDestination(routePath: string): NavDestination | undefined {
  let best: NavDestination | undefined
  let bestLength = -1
  for (const dest of [...PRIMARY_DESTINATIONS, ...MORE_DESTINATIONS]) {
    const length = matchLength(dest, routePath)
    if (length > bestLength) {
      best = dest
      bestLength = length
    }
  }
  return best
}

export function destinationMatches(dest: NavDestination, routePath: string): boolean {
  return findDestination(routePath) === dest
}

/** Aba ativa: a de caminho mais longo que casa com a rota (evita /transactions pegar tudo). */
export function findActiveTab(tabs: SectionTab[], routePath: string): SectionTab | undefined {
  return tabs
    .filter((t) => pathMatches(routePath, t.path))
    .sort((a, b) => b.path.length - a.path.length)[0]
}

// Telas de finanças (docs/13): o Visualizador só lê — some o "Novo" e
// aparece o aviso de só leitura.
const FINANCE_PREFIXES = [
  '/dashboard', '/transactions', '/accounts', '/credit-cards', '/budgets', '/subscriptions', '/goals',
  '/categories', '/tags', '/rules', '/settings/institutions',
]

export function isFinanceRoute(routePath: string): boolean {
  return FINANCE_PREFIXES.some((p) => pathMatches(routePath, p))
}
