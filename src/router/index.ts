import { createRouter, createWebHistory } from 'vue-router'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { roleAllows, type RoleRequirement } from '@/composables/useWorkspaceRole'
import { useWorkspaceStore } from '@/stores/workspace'
import { saveAuthRedirect, takeAuthRedirect } from '@/utils/authRedirect'

import type { RouteMeta, RouteRecordRaw, RouteRecordSingleView } from 'vue-router'

// Tela que exige login: uma linha por rota, com requiresAuth implícito.
const page = (
  path: string,
  name: string,
  component: RouteRecordSingleView['component'],
  meta: RouteMeta = {},
): RouteRecordRaw => ({ path, name, component, meta: { ...meta, requiresAuth: true } })

// Rota pública (sem login): login, cadastro, convite, páginas legais etc.
const publicPage = (
  path: string,
  name: string,
  component: RouteRecordSingleView['component'],
  title: string,
): RouteRecordRaw => ({ path, name, component, meta: { title } })

// Lista + detalhe (/:id) + edição (/:id/edit) da mesma tela: o modal abre
// pela rota. Editar exige permissão de finanças.
const listWithDetail = (
  base: string,
  name: string,
  component: RouteRecordSingleView['component'],
  title: string,
  editTitle: string,
  param = 'id',
): RouteRecordRaw[] => [
  page(base, name, component, { title }),
  page(`${base}/:${param}`, `${name}Detail`, component, { title }),
  page(`${base}/:${param}/edit`, `${name}Edit`, component, { requires: 'finance', title: editTitle }),
]

const transactionsView = () => import('../views/Financial/Transactions.vue')
const statementView = () => import('../views/Financial/Statement.vue')

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    // Redirect root to dashboard
    {
      path: '/',
      redirect: '/dashboard'
    },
    // Domus Routes - VISÃO GERAL
    page('/dashboard', 'Dashboard', () => import('../views/Overview/Dashboard.vue'), { title: 'Resumo' }),
    page('/timeline', 'Timeline', () => import('../views/Overview/Timeline.vue'), { title: 'Timeline' }),
    page('/chat', 'Chat', () => import('../views/Overview/Chat.vue'), { title: 'Chat' }),
    page('/calendar', 'Calendar', () => import('../views/Overview/Calendar.vue'), { title: 'Calendário' }),
    page('/graphs', 'Graphs', () => import('../views/Overview/Graphs.vue'), { title: 'Gráficos' }),
    // Domus Routes - FINANCEIRO
    ...listWithDetail('/transactions/income', 'TransactionsIncome', transactionsView, 'Receitas', 'Editar Receita'),
    ...listWithDetail('/transactions/expense', 'TransactionsExpense', transactionsView, 'Despesas', 'Editar Despesa'),
    ...listWithDetail('/transactions/transfer', 'TransactionsTransfer', transactionsView, 'Transferências', 'Editar Transferência'),
    ...listWithDetail('/transactions/statement', 'TransactionsStatement', statementView, 'Extrato', 'Editar Transação', 'txId'),
    page('/transactions/bank-feed', 'BankFeed', () => import('../views/Financial/BankFeed.vue'), { title: 'A conferir' }),
    page('/transactions/receivables', 'Receivables', () => import('../views/Financial/ReceivablesOverview.vue'), { title: 'A receber' }),
    page('/transactions/payables', 'Payables', () => import('../views/Financial/PayablesOverview.vue'), { title: 'A pagar' }),
    page('/transactions/series/:id', 'RecurrenceSeries', () => import('../views/Financial/RecurrenceSeries.vue'), { title: 'Série de transações' }),
    page('/transactions/import', 'TransactionsImport', () => import('../views/Financial/Import.vue'), { requires: 'finance', title: 'Importar Transações' }),
    page('/subscriptions', 'Subscriptions', () => import('../views/Financial/Subscriptions.vue'), { title: 'Assinaturas' }),
    page('/subscriptions/new', 'SubscriptionsNew', () => import('../views/Financial/Subscriptions.vue'), { requires: 'finance', title: 'Nova Assinatura' }),
    page('/subscriptions/:id', 'SubscriptionsDetail', () => import('../views/Financial/Subscriptions.vue'), { title: 'Assinaturas' }),
    page('/subscriptions/:id/edit', 'SubscriptionsEdit', () => import('../views/Financial/Subscriptions.vue'), { requires: 'finance', title: 'Editar Assinatura' }),
    page('/inventory/items', 'Inventory', () => import('../views/Inventory/Items.vue'), { title: 'Estoque' }),
    page('/kitchen/recipes', 'KitchenRecipes', () => import('../views/Kitchen/Recipes.vue'), { title: 'Receitas' }),
    page('/kitchen/recipes/new', 'KitchenRecipeNew', () => import('../views/Kitchen/RecipeEditor.vue'), { title: 'Nova receita' }),
    page('/kitchen/recipes/:id', 'KitchenRecipe', () => import('../views/Kitchen/RecipeDetail.vue'), { title: 'Receita' }),
    page('/kitchen/recipes/:id/edit', 'KitchenRecipeEdit', () => import('../views/Kitchen/RecipeEditor.vue'), { title: 'Editar receita' }),
    page('/shopping', 'ShoppingLists', () => import('../views/Shopping/ShoppingLists.vue'), { title: 'Listas de compras' }),
    page('/shopping/:id', 'ShoppingList', () => import('../views/Shopping/ShoppingListDetail.vue'), { title: 'Lista de compras' }),
    page('/streaming-codes', 'StreamingCodesHome', () => import('../views/Streaming/Codes.vue'), { title: 'Streaming' }),
    page('/shopping/:id/market', 'ShoppingMarket', () => import('../views/Shopping/ShoppingMarket.vue'), { title: 'Modo mercado' }),
    page('/shopping/:id/complete', 'ShoppingComplete', () => import('../views/Shopping/ShoppingComplete.vue'), { title: 'Concluir compra' }),
    page('/inventory/items/new', 'InventoryNew', () => import('../views/Inventory/Items.vue'), { title: 'Novo Item' }),
    page('/inventory/items/:id', 'InventoryDetail', () => import('../views/Inventory/Items.vue'), { title: 'Estoque' }),
    page('/inventory/items/:id/edit', 'InventoryEdit', () => import('../views/Inventory/Items.vue'), { title: 'Editar Item' }),
    page('/inventory/scan', 'InventoryScan', () => import('../views/Inventory/Items.vue'), { title: 'Escanear' }),
    page('/inventory/catalogs', 'InventoryCatalogs', () => import('../views/Inventory/Catalogs.vue'), { title: 'Cadastros de Estoque' }),
    page('/inventory/catalogs/new', 'InventoryCatalogsNew', () => import('../views/Inventory/Catalogs.vue'), { title: 'Novo Cadastro' }),
    page('/inventory/catalogs/:id/edit', 'InventoryCatalogsEdit', () => import('../views/Inventory/Catalogs.vue'), { title: 'Editar Cadastro' }),
    page('/accounts', 'Accounts', () => import('../views/Financial/Accounts.vue'), { title: 'Contas' }),
    page('/accounts/new', 'AccountsNew', () => import('../views/Financial/Accounts.vue'), { requires: 'finance', title: 'Nova Conta' }),
    page('/accounts/:id/edit', 'AccountEdit', () => import('../views/Financial/Accounts.vue'), { requires: 'finance', title: 'Editar Conta' }),
    page('/credit-cards', 'CreditCards', () => import('../views/Financial/CreditCards.vue'), { title: 'Cartões' }),
    page('/credit-cards/installments', 'CreditCardInstallments', () => import('../views/Financial/InstallmentsOverview.vue'), { title: 'Parcelas' }),
    page('/credit-cards/new', 'CreditCardsNew', () => import('../views/Financial/CreditCards.vue'), { requires: 'finance', title: 'Novo Cartão' }),
    page('/credit-cards/edit/:id', 'CreditCardsEdit', () => import('../views/Financial/CreditCards.vue'), { requires: 'finance', title: 'Editar Cartão' }),
    page('/credit-cards/:id/view', 'CreditCardView', () => import('../views/Financial/CreditCards.vue'), { title: 'Detalhes do Cartão', parent: 'Cartões' }),
    page('/credit-cards/:id/invoices', 'CreditCardInvoices', () => import('../views/Financial/Invoices.vue'), { title: 'Faturas do Cartão', parent: 'Cartões' }),
    page('/credit-cards/:id/statement', 'CreditCardStatement', () => import('../views/Financial/Statement.vue'), { title: 'Extrato do Cartão', parent: 'Cartões' }),
    page('/credit-cards/:id/statement/:txId', 'CreditCardStatementDetail', () => import('../views/Financial/Statement.vue'), { title: 'Extrato do Cartão', parent: 'Cartões' }),
    page('/credit-cards/:id/statement/:txId/edit', 'CreditCardStatementEdit', () => import('../views/Financial/Statement.vue'), { requires: 'finance', title: 'Editar Transação', parent: 'Cartões' }),
    page('/accounts/:id/transactions/statement', 'AccountStatement', () => import('../views/Financial/Accounts.vue'), { title: 'Extrato da Conta', parent: 'Contas' }),
    page('/accounts/:id/view', 'AccountView', () => import('../views/Financial/Accounts.vue'), { title: 'Visualizar Conta', parent: 'Contas' }),
    page('/accounts/transactions/statement/income', 'AccountTransactionIncome', () => import('../views/Financial/Accounts.vue'), { title: 'Nova Receita', parent: 'Contas' }),
    page('/accounts/transactions/statement/expense', 'AccountTransactionExpense', () => import('../views/Financial/Accounts.vue'), { title: 'Nova Despesa', parent: 'Contas' }),
    page('/accounts/transactions/statement/transfer', 'AccountTransactionTransfer', () => import('../views/Financial/Accounts.vue'), { title: 'Nova Transferência', parent: 'Contas' }),

    page('/planning/fixed-expenses', 'FixedExpenses', () => import('../views/Financial/FixedExpenses.vue'), { title: 'Gastos fixos' }),
    page('/planning', 'Planning', () => import('../views/Financial/Planning.vue'), { title: 'Planejamento' }),
    // Domus Routes - GESTÃO
    page('/categories', 'Categories', () => import('../views/Management/Categories.vue'), { title: 'Categorias' }),
    page('/categories/new', 'CategoriesNew', () => import('../views/Management/Categories.vue'), { requires: 'finance', title: 'Nova Categoria' }),
    page('/categories/edit/:id', 'CategoriesEdit', () => import('../views/Management/Categories.vue'), { requires: 'finance', title: 'Editar Categoria' }),
    page('/categories/:id', 'CategoriesDetail', () => import('../views/Management/Categories.vue'), { title: 'Categorias' }),
    page('/rules', 'Rules', () => import('../views/Management/Rules.vue'), { title: 'Regras' }),
    page('/tags', 'Tags', () => import('../views/Management/Tags.vue'), { title: 'Tags' }),
    page('/tags/new', 'TagsNew', () => import('../views/Management/Tags.vue'), { requires: 'finance', title: 'Nova Tag' }),
    page('/tags/edit/:id', 'TagsEdit', () => import('../views/Management/Tags.vue'), { requires: 'finance', title: 'Editar Tag' }),
    page('/tags/:id', 'TagsDetail', () => import('../views/Management/Tags.vue'), { title: 'Tags' }),
    page('/budgets', 'Budgets', () => import('../views/Management/Budgets.vue'), { title: 'Orçamentos' }),
    page('/goals', 'Goals', () => import('../views/Management/Goals.vue'), { title: 'Objetivos' }),
    page('/goals/new', 'GoalsNew', () => import('../views/Management/Goals.vue'), { requires: 'finance', title: 'Novo Objetivo' }),
    page('/goals/:id', 'GoalsDetail', () => import('../views/Management/Goals.vue'), { title: 'Objetivos' }),
    page('/goals/:id/edit', 'GoalsEdit', () => import('../views/Management/Goals.vue'), { requires: 'finance', title: 'Editar Objetivo' }),
    page('/budgets/new', 'BudgetsNew', () => import('../views/Management/Budgets.vue'), { requires: 'finance', title: 'Novo Orçamento' }),
    page('/budgets/edit/:id', 'BudgetsEdit', () => import('../views/Management/Budgets.vue'), { requires: 'finance', title: 'Editar Orçamento' }),
    page('/budgets/:id', 'BudgetsDetail', () => import('../views/Management/Budgets.vue'), { title: 'Orçamentos' }),
    // Configurações
    page('/settings', 'Settings', () => import('../views/Management/Settings.vue'), { title: 'Configurações' }),
    page('/settings/user-profile', 'UserProfile', () => import('../views/Management/Settings/UserProfile.vue'), { title: 'Perfil do Usuário', parent: 'Configurações' }),
    page('/settings/my-spaces', 'MySpaces', () => import('../views/Management/Settings/MySpaces.vue'), { title: 'Meus Espaços', parent: 'Configurações' }),
    page('/settings/my-spaces/new', 'MySpacesNew', () => import('../views/Management/Settings/MySpaces.vue'), { title: 'Novo Espaço', parent: 'Configurações' }),
    page('/settings/my-spaces/:id/edit', 'MySpacesEdit', () => import('../views/Management/Settings/MySpaces.vue'), { requires: 'admin', title: 'Editar Espaço', parent: 'Configurações' }),
    page('/settings/preferences', 'Preferences', () => import('../views/Management/Settings/Preferences.vue'), { title: 'Preferências', parent: 'Configurações' }),
    page('/settings/members', 'Members', () => import('../views/Management/Settings/Members.vue'), { title: 'Membros', parent: 'Configurações' }),
    page('/settings/members/invite', 'MembersInvite', () => import('../views/Management/Settings/Members.vue'), { title: 'Convidar Membro', parent: 'Configurações' }),
    page('/settings/members/:id/role', 'MembersRole', () => import('../views/Management/Settings/Members.vue'), { title: 'Alterar Função', parent: 'Configurações' }),
    page('/settings/members/:id/ban', 'MembersBan', () => import('../views/Management/Settings/Members.vue'), { title: 'Banir Usuário', parent: 'Configurações' }),
    page('/settings/institutions', 'Institutions', () => import('../views/Management/Settings/Institutions.vue'), { title: 'Instituições', parent: 'Configurações' }),
    page('/settings/institutions/new', 'InstitutionsNew', () => import('../views/Management/Settings/Institutions.vue'), { requires: 'finance', title: 'Nova Instituição', parent: 'Configurações' }),
    page('/settings/institutions/:id/view', 'InstitutionsView', () => import('../views/Management/Settings/Institutions.vue'), { title: 'Detalhes da Instituição', parent: 'Configurações' }),
    page('/settings/institutions/:id/edit', 'InstitutionsEdit', () => import('../views/Management/Settings/Institutions.vue'), { requires: 'finance', title: 'Editar Instituição', parent: 'Configurações' }),
    page('/settings/openrouter', 'SettingsOpenRouter', () => import('../views/Management/Settings/OpenRouterConfig.vue'), { title: 'Inteligência Artificial', parent: 'Configurações' }),
    page('/settings/memory', 'SettingsMemory', () => import('../views/Management/Settings/MemoryConfig.vue'), { title: 'Memória do Cato', parent: 'Configurações' }),
    page('/settings/mcp', 'SettingsMcp', () => import('../views/Management/Settings/McpConfig.vue'), { title: 'Integrações (MCP)', parent: 'Configurações' }),
    page('/settings/telegram', 'SettingsTelegram', () => import('../views/Management/Settings/TelegramConfig.vue'), { title: 'Telegram', parent: 'Configurações' }),
    page('/settings/notifications', 'SettingsNotifications', () => import('../views/Management/Settings/NotificationsConfig.vue'), { title: 'Notificações', parent: 'Configurações' }),
    page('/settings/streaming-share', 'SettingsStreamingShare', () => import('../views/Management/Settings/StreamingShare.vue'), { title: 'Compartilhar streaming', parent: 'Configurações' }),
    page('/notifications', 'Notifications', () => import('../views/Management/Notifications.vue'), { title: 'Notificações' }),
    publicPage('/signin', 'Signin', () => import('../views/Auth/Signin.vue'), 'Signin'),
    // Consentimento do OAuth 2.1 do Supabase Auth (conector MCP do claude.ai).
    // Exige login; sem sessão vai pro /signin e volta (utils/authRedirect.ts).
    publicPage('/oauth/consent', 'OAuthConsent', () => import('../views/Auth/OAuthConsent.vue'), 'Autorizar app'),
    publicPage('/invite', 'Invite', () => import('../views/Auth/Invite.vue'), 'Aceitar Convite'),
    publicPage('/signup', 'Signup', () => import('../views/Auth/Signup.vue'), 'Signup'),
    publicPage('/reset-password', 'ResetPassword', () => import('../views/Auth/ResetPassword.vue'), 'Reset Password'),
    publicPage('/update-password', 'UpdatePassword', () => import('../views/Auth/UpdatePassword.vue'), 'Update Password'),
    publicPage('/terms', 'Terms', () => import('../views/Legal/Terms.vue'), 'Termos de Uso'),
    publicPage('/privacy', 'Privacy', () => import('../views/Legal/Privacy.vue'), 'Política de Privacidade'),
    // Pública de propósito — amigo sem conta no Domus vê só o código atual
    // de streaming (token na URL é a autenticação). Sem AdminLayout, sem
    // sidebar, sem link pra mais nada do app (ver router.beforeEach).
    publicPage('/streaming/:token', 'StreamingCodesPublic', () => import('../views/Public/StreamingCodes.vue'), 'Códigos de streaming'),
    publicPage('/error-404', 'Error404', () => import('../views/Errors/FourZeroFour.vue'), 'Error 404'),
    {
      path: '/:pathMatch(.*)*',
      redirect: '/error-404'
    }
  ]
})

router.beforeEach(async (to) => {
  const { isAuthenticated, loading } = useAuth()
  
  // Skip auth check for UpdatePassword (handles its own auth)
  if (to.name === 'UpdatePassword') {
    document.title = `${to.meta.title} | Domus - O seu lar, organizado`
    return true
  }
  
  // Wait for auth to initialize
  while (loading.value) {
    await new Promise(resolve => setTimeout(resolve, 50))
  }

  // Update document title
  document.title = `${to.meta.title} | Domus - O seu lar, organizado`

  // Termos/Privacidade são públicos por natureza (precisam de URL acessível
  // sem login — ex: BotFather > setprivacypolicyurl exige isso). Idem pra
  // página de código de streaming — é FEITA pra gente sem conta no Domus
  // acessar (o token na URL é a própria autenticação).
  if (to.name === 'Terms' || to.name === 'Privacy' || to.name === 'StreamingCodesPublic') {
    return true
  }

  // Redirect to login if not authenticated (except for auth pages)
  if (!isAuthenticated.value && to.name !== 'Signin' && to.name !== 'Signup' && to.name !== 'ResetPassword' && to.name !== 'Invite') {
    // Lembra a página pedida (ex.: consentimento OAuth) pra voltar depois do login.
    if (to.fullPath !== '/') saveAuthRedirect(to.fullPath)
    return '/signin'
  }

  // Check if user has access to workspaces (except for auth pages and my-spaces)
  if (isAuthenticated.value && to.name !== 'MySpaces' && to.name !== 'MySpacesNew' && to.name !== 'MySpacesEdit' && to.name !== 'UserProfile' && to.name !== 'Signin' && to.name !== 'Signup' && to.name !== 'ResetPassword' && to.name !== 'Invite') {
    const { useAuth } = await import('@/composables/useAuth')
    const { supabase } = await import('@/lib/supabase')
    const { user } = useAuth()
    
    if (user.value) {
      try {
        const { data } = await supabase
          .from('workspace_members')
          .select('id')
          .eq('user_id', user.value.id)
          .limit(1)
        
        // Se não tem nenhum workspace, redirecionar direto pro modal de criação
        if (!data || data.length === 0) {
          return '/settings/my-spaces/new'
        }
      } catch (err) {
        console.error('Erro ao verificar workspaces:', err)
      }
    }
  }

  // Redirect to dashboard if authenticated and trying to access auth pages
  if (isAuthenticated.value && (to.name === 'Signin' || to.name === 'Signup' || to.name === 'ResetPassword')) {
    return takeAuthRedirect() ?? '/'
  }

  // Papel no espaço (docs/13): telas de criar/editar finanças são Membro+,
  // configurar o espaço é Admin+, algumas telas são só do proprietário.
  const requires = to.meta.requires as RoleRequirement | undefined
  if (requires && isAuthenticated.value) {
    const store = useWorkspaceStore()
    const role = await store.ensureRole()
    if (role && !roleAllows(role, requires)) {
      useToast().warning(
        requires === 'finance'
          ? 'Você está como Visualizador neste espaço: dá pra ver as finanças, mas não alterar.'
          : requires === 'admin' ? 'Só administradores podem fazer isso.' : 'Só o proprietário do espaço pode fazer isso.',
      )
      const back = to.path.replace(/\/(new|edit\/[^/]+|[^/]+\/edit)$/, '')
      if (back && back !== to.path) return back
      return to.path.startsWith('/settings') ? '/settings' : '/'
    }
  }
})

export default router
