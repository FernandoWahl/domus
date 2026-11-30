import { createRouter, createWebHistory } from 'vue-router'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { roleAllows, type RoleRequirement } from '@/composables/useWorkspaceRole'
import { useWorkspaceStore } from '@/stores/workspace'
import { saveAuthRedirect, takeAuthRedirect } from '@/utils/authRedirect'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    // Redirect root to dashboard
    {
      path: '/',
      redirect: '/dashboard'
    },
    // Domus Routes - VISÃO GERAL
    {
      path: '/dashboard',
      name: 'Dashboard',
      component: () => import('../views/Overview/Dashboard.vue'),
      meta: { title: 'Resumo', requiresAuth: true }
    },
    {
      path: '/timeline',
      name: 'Timeline',
      component: () => import('../views/Overview/Timeline.vue'),
      meta: { title: 'Timeline', requiresAuth: true }
    },
    {
      path: '/chat',
      name: 'Chat',
      component: () => import('../views/Overview/Chat.vue'),
      meta: { title: 'Chat', requiresAuth: true }
    },
    {
      path: '/calendar',
      name: 'Calendar',
      component: () => import('../views/Overview/Calendar.vue'),
      meta: { title: 'Calendário', requiresAuth: true }
    },
    {
      path: '/graphs',
      name: 'Graphs',
      component: () => import('../views/Overview/Graphs.vue'),
      meta: { title: 'Gráficos', requiresAuth: true }
    },
    // Domus Routes - FINANCEIRO
    {
      path: '/transactions/income',
      name: 'TransactionsIncome',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { title: 'Receitas', requiresAuth: true }
    },
    {
      path: '/transactions/income/:id',
      name: 'TransactionsIncomeDetail',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { title: 'Receitas', requiresAuth: true }
    },
    {
      path: '/transactions/income/:id/edit',
      name: 'TransactionsIncomeEdit',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { requires: 'finance', title: 'Editar Receita', requiresAuth: true }
    },
    {
      path: '/transactions/expense',
      name: 'TransactionsExpense',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { title: 'Despesas', requiresAuth: true }
    },
    {
      path: '/transactions/expense/:id',
      name: 'TransactionsExpenseDetail',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { title: 'Despesas', requiresAuth: true }
    },
    {
      path: '/transactions/expense/:id/edit',
      name: 'TransactionsExpenseEdit',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { requires: 'finance', title: 'Editar Despesa', requiresAuth: true }
    },
    {
      path: '/transactions/transfer',
      name: 'TransactionsTransfer',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { title: 'Transferências', requiresAuth: true }
    },
    {
      path: '/transactions/transfer/:id',
      name: 'TransactionsTransferDetail',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { title: 'Transferências', requiresAuth: true }
    },
    {
      path: '/transactions/transfer/:id/edit',
      name: 'TransactionsTransferEdit',
      component: () => import('../views/Financial/Transactions.vue'),
      meta: { requires: 'finance', title: 'Editar Transferência', requiresAuth: true }
    },
    {
      path: '/transactions/statement',
      name: 'TransactionsStatement',
      component: () => import('../views/Financial/Statement.vue'),
      meta: { title: 'Extrato', requiresAuth: true }
    },
    {
      path: '/transactions/statement/:txId',
      name: 'TransactionsStatementDetail',
      component: () => import('../views/Financial/Statement.vue'),
      meta: { title: 'Extrato', requiresAuth: true }
    },
    {
      path: '/transactions/statement/:txId/edit',
      name: 'TransactionsStatementEdit',
      component: () => import('../views/Financial/Statement.vue'),
      meta: { requires: 'finance', title: 'Editar Transação', requiresAuth: true }
    },
    {
      path: '/transactions/bank-feed',
      name: 'BankFeed',
      component: () => import('../views/Financial/BankFeed.vue'),
      meta: { title: 'A conferir', requiresAuth: true }
    },
    {
      path: '/transactions/receivables',
      name: 'Receivables',
      component: () => import('../views/Financial/ReceivablesOverview.vue'),
      meta: { title: 'A receber', requiresAuth: true }
    },
    {
      path: '/transactions/payables',
      name: 'Payables',
      component: () => import('../views/Financial/PayablesOverview.vue'),
      meta: { title: 'A pagar', requiresAuth: true }
    },
    {
      path: '/transactions/series/:id',
      name: 'RecurrenceSeries',
      component: () => import('../views/Financial/RecurrenceSeries.vue'),
      meta: { title: 'Série de transações', requiresAuth: true }
    },
    {
      path: '/transactions/import',
      name: 'TransactionsImport',
      component: () => import('../views/Financial/Import.vue'),
      meta: { requires: 'finance', title: 'Importar Transações', requiresAuth: true }
    },
    {
      path: '/subscriptions',
      name: 'Subscriptions',
      component: () => import('../views/Financial/Subscriptions.vue'),
      meta: { title: 'Assinaturas', requiresAuth: true }
    },
    {
      path: '/subscriptions/new',
      name: 'SubscriptionsNew',
      component: () => import('../views/Financial/Subscriptions.vue'),
      meta: { requires: 'finance', title: 'Nova Assinatura', requiresAuth: true }
    },
    {
      path: '/subscriptions/:id',
      name: 'SubscriptionsDetail',
      component: () => import('../views/Financial/Subscriptions.vue'),
      meta: { title: 'Assinaturas', requiresAuth: true }
    },
    {
      path: '/subscriptions/:id/edit',
      name: 'SubscriptionsEdit',
      component: () => import('../views/Financial/Subscriptions.vue'),
      meta: { requires: 'finance', title: 'Editar Assinatura', requiresAuth: true }
    },
    {
      path: '/inventory/items',
      name: 'Inventory',
      component: () => import('../views/Inventory/Items.vue'),
      meta: { title: 'Estoque', requiresAuth: true }
    },
    {
      path: '/kitchen/recipes',
      name: 'KitchenRecipes',
      component: () => import('../views/Kitchen/Recipes.vue'),
      meta: { title: 'Receitas', requiresAuth: true }
    },
    {
      path: '/kitchen/recipes/new',
      name: 'KitchenRecipeNew',
      component: () => import('../views/Kitchen/RecipeEditor.vue'),
      meta: { title: 'Nova receita', requiresAuth: true }
    },
    {
      path: '/kitchen/recipes/:id',
      name: 'KitchenRecipe',
      component: () => import('../views/Kitchen/RecipeDetail.vue'),
      meta: { title: 'Receita', requiresAuth: true }
    },
    {
      path: '/kitchen/recipes/:id/edit',
      name: 'KitchenRecipeEdit',
      component: () => import('../views/Kitchen/RecipeEditor.vue'),
      meta: { title: 'Editar receita', requiresAuth: true }
    },
    {
      path: '/shopping',
      name: 'ShoppingLists',
      component: () => import('../views/Shopping/ShoppingLists.vue'),
      meta: { title: 'Listas de compras', requiresAuth: true }
    },
    {
      path: '/shopping/:id',
      name: 'ShoppingList',
      component: () => import('../views/Shopping/ShoppingListDetail.vue'),
      meta: { title: 'Lista de compras', requiresAuth: true }
    },
    {
      path: '/streaming-codes',
      name: 'StreamingCodesHome',
      component: () => import('../views/Streaming/Codes.vue'),
      meta: { title: 'Streaming', requiresAuth: true }
    },
    {
      path: '/shopping/:id/market',
      name: 'ShoppingMarket',
      component: () => import('../views/Shopping/ShoppingMarket.vue'),
      meta: { title: 'Modo mercado', requiresAuth: true }
    },
    {
      path: '/shopping/:id/complete',
      name: 'ShoppingComplete',
      component: () => import('../views/Shopping/ShoppingComplete.vue'),
      meta: { title: 'Concluir compra', requiresAuth: true }
    },
    {
      path: '/inventory/items/new',
      name: 'InventoryNew',
      component: () => import('../views/Inventory/Items.vue'),
      meta: { title: 'Novo Item', requiresAuth: true }
    },
    {
      path: '/inventory/items/:id',
      name: 'InventoryDetail',
      component: () => import('../views/Inventory/Items.vue'),
      meta: { title: 'Estoque', requiresAuth: true }
    },
    {
      path: '/inventory/items/:id/edit',
      name: 'InventoryEdit',
      component: () => import('../views/Inventory/Items.vue'),
      meta: { title: 'Editar Item', requiresAuth: true }
    },
    {
      path: '/inventory/scan',
      name: 'InventoryScan',
      component: () => import('../views/Inventory/Items.vue'),
      meta: { title: 'Escanear', requiresAuth: true }
    },
    {
      path: '/inventory/catalogs',
      name: 'InventoryCatalogs',
      component: () => import('../views/Inventory/Catalogs.vue'),
      meta: { title: 'Cadastros de Estoque', requiresAuth: true }
    },
    {
      path: '/inventory/catalogs/new',
      name: 'InventoryCatalogsNew',
      component: () => import('../views/Inventory/Catalogs.vue'),
      meta: { title: 'Novo Cadastro', requiresAuth: true }
    },
    {
      path: '/inventory/catalogs/:id/edit',
      name: 'InventoryCatalogsEdit',
      component: () => import('../views/Inventory/Catalogs.vue'),
      meta: { title: 'Editar Cadastro', requiresAuth: true }
    },
    {
      path: '/accounts',
      name: 'Accounts',
      component: () => import('../views/Financial/Accounts.vue'),
      meta: { title: 'Contas', requiresAuth: true }
    },
    {
      path: '/accounts/new',
      name: 'AccountsNew',
      component: () => import('../views/Financial/Accounts.vue'),
      meta: { requires: 'finance', title: 'Nova Conta', requiresAuth: true }
    },
    {
      path: '/accounts/:id/edit',
      name: 'AccountEdit',
      component: () => import('../views/Financial/Accounts.vue'),
      meta: { requires: 'finance', title: 'Editar Conta', requiresAuth: true }
    },
    {
      path: '/credit-cards',
      name: 'CreditCards',
      component: () => import('../views/Financial/CreditCards.vue'),
      meta: { title: 'Cartões', requiresAuth: true }
    },
    {
      path: '/credit-cards/installments',
      name: 'CreditCardInstallments',
      component: () => import('../views/Financial/InstallmentsOverview.vue'),
      meta: { title: 'Parcelas', requiresAuth: true }
    },
    {
      path: '/credit-cards/new',
      name: 'CreditCardsNew',
      component: () => import('../views/Financial/CreditCards.vue'),
      meta: { requires: 'finance', title: 'Novo Cartão', requiresAuth: true }
    },
    {
      path: '/credit-cards/edit/:id',
      name: 'CreditCardsEdit',
      component: () => import('../views/Financial/CreditCards.vue'),
      meta: { requires: 'finance', title: 'Editar Cartão', requiresAuth: true }
    },
    {
      path: '/credit-cards/:id/view',
      name: 'CreditCardView',
      component: () => import('../views/Financial/CreditCards.vue'),
      meta: { title: 'Detalhes do Cartão', requiresAuth: true, parent: 'Cartões' }
    },
    {
      path: '/credit-cards/:id/invoices',
      name: 'CreditCardInvoices',
      component: () => import('../views/Financial/Invoices.vue'),
      meta: { title: 'Faturas do Cartão', requiresAuth: true, parent: 'Cartões' }
    },
    {
      path: '/credit-cards/:id/statement',
      name: 'CreditCardStatement',
      component: () => import('../views/Financial/Statement.vue'),
      meta: { title: 'Extrato do Cartão', requiresAuth: true, parent: 'Cartões' }
    },
    {
      path: '/credit-cards/:id/statement/:txId',
      name: 'CreditCardStatementDetail',
      component: () => import('../views/Financial/Statement.vue'),
      meta: { title: 'Extrato do Cartão', requiresAuth: true, parent: 'Cartões' }
    },
    {
      path: '/credit-cards/:id/statement/:txId/edit',
      name: 'CreditCardStatementEdit',
      component: () => import('../views/Financial/Statement.vue'),
      meta: { requires: 'finance', title: 'Editar Transação', requiresAuth: true, parent: 'Cartões' }
    },
    {
      path: '/accounts/:id/transactions/statement',
      name: 'AccountStatement',
      component: () => import('../views/Financial/Accounts.vue'),
      meta: { title: 'Extrato da Conta', requiresAuth: true, parent: 'Contas' }
    },
    {
      path: '/accounts/:id/view',
      name: 'AccountView',
      component: () => import('../views/Financial/Accounts.vue'),
      meta: { title: 'Visualizar Conta', requiresAuth: true, parent: 'Contas' }
    },
    {
      path: '/accounts/transactions/statement/income',
      name: 'AccountTransactionIncome',
      component: () => import('../views/Financial/Accounts.vue'),
      meta: { title: 'Nova Receita', requiresAuth: true, parent: 'Contas' }
    },
    {
      path: '/accounts/transactions/statement/expense',
      name: 'AccountTransactionExpense',
      component: () => import('../views/Financial/Accounts.vue'),
      meta: { title: 'Nova Despesa', requiresAuth: true, parent: 'Contas' }
    },
    {
      path: '/accounts/transactions/statement/transfer',
      name: 'AccountTransactionTransfer',
      component: () => import('../views/Financial/Accounts.vue'),
      meta: { title: 'Nova Transferência', requiresAuth: true, parent: 'Contas' }
    },

    {
      path: '/planning/fixed-expenses',
      name: 'FixedExpenses',
      component: () => import('../views/Financial/FixedExpenses.vue'),
      meta: { title: 'Gastos fixos', requiresAuth: true }
    },
    {
      path: '/planning',
      name: 'Planning',
      component: () => import('../views/Financial/Planning.vue'),
      meta: { title: 'Planejamento', requiresAuth: true }
    },
    // Domus Routes - GESTÃO
    {
      path: '/categories',
      name: 'Categories',
      component: () => import('../views/Management/Categories.vue'),
      meta: { title: 'Categorias', requiresAuth: true }
    },
    {
      path: '/categories/new',
      name: 'CategoriesNew',
      component: () => import('../views/Management/Categories.vue'),
      meta: { requires: 'finance', title: 'Nova Categoria', requiresAuth: true }
    },
    {
      path: '/categories/edit/:id',
      name: 'CategoriesEdit',
      component: () => import('../views/Management/Categories.vue'),
      meta: { requires: 'finance', title: 'Editar Categoria', requiresAuth: true }
    },
    {
      path: '/categories/:id',
      name: 'CategoriesDetail',
      component: () => import('../views/Management/Categories.vue'),
      meta: { title: 'Categorias', requiresAuth: true }
    },
    {
      path: '/rules',
      name: 'Rules',
      component: () => import('../views/Management/Rules.vue'),
      meta: { title: 'Regras', requiresAuth: true }
    },
    {
      path: '/tags',
      name: 'Tags',
      component: () => import('../views/Management/Tags.vue'),
      meta: { title: 'Tags', requiresAuth: true }
    },
    {
      path: '/tags/new',
      name: 'TagsNew',
      component: () => import('../views/Management/Tags.vue'),
      meta: { requires: 'finance', title: 'Nova Tag', requiresAuth: true }
    },
    {
      path: '/tags/edit/:id',
      name: 'TagsEdit',
      component: () => import('../views/Management/Tags.vue'),
      meta: { requires: 'finance', title: 'Editar Tag', requiresAuth: true }
    },
    {
      path: '/tags/:id',
      name: 'TagsDetail',
      component: () => import('../views/Management/Tags.vue'),
      meta: { title: 'Tags', requiresAuth: true }
    },
    {
      path: '/budgets',
      name: 'Budgets',
      component: () => import('../views/Management/Budgets.vue'),
      meta: { title: 'Orçamentos', requiresAuth: true }
    },
    {
      path: '/goals',
      name: 'Goals',
      component: () => import('../views/Management/Goals.vue'),
      meta: { title: 'Objetivos', requiresAuth: true }
    },
    {
      path: '/goals/new',
      name: 'GoalsNew',
      component: () => import('../views/Management/Goals.vue'),
      meta: { requires: 'finance', title: 'Novo Objetivo', requiresAuth: true }
    },
    {
      path: '/goals/:id',
      name: 'GoalsDetail',
      component: () => import('../views/Management/Goals.vue'),
      meta: { title: 'Objetivos', requiresAuth: true }
    },
    {
      path: '/goals/:id/edit',
      name: 'GoalsEdit',
      component: () => import('../views/Management/Goals.vue'),
      meta: { requires: 'finance', title: 'Editar Objetivo', requiresAuth: true }
    },
    {
      path: '/budgets/new',
      name: 'BudgetsNew',
      component: () => import('../views/Management/Budgets.vue'),
      meta: { requires: 'finance', title: 'Novo Orçamento', requiresAuth: true }
    },
    {
      path: '/budgets/edit/:id',
      name: 'BudgetsEdit',
      component: () => import('../views/Management/Budgets.vue'),
      meta: { requires: 'finance', title: 'Editar Orçamento', requiresAuth: true }
    },
    {
      path: '/budgets/:id',
      name: 'BudgetsDetail',
      component: () => import('../views/Management/Budgets.vue'),
      meta: { title: 'Orçamentos', requiresAuth: true }
    },
    // Configurações
    {
      path: '/settings',
      name: 'Settings',
      component: () => import('../views/Management/Settings.vue'),
      meta: { title: 'Configurações', requiresAuth: true }
    },
    {
      path: '/settings/user-profile',
      name: 'UserProfile',
      component: () => import('../views/Management/Settings/UserProfile.vue'),
      meta: { title: 'Perfil do Usuário', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/my-spaces',
      name: 'MySpaces',
      component: () => import('../views/Management/Settings/MySpaces.vue'),
      meta: { title: 'Meus Espaços', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/my-spaces/new',
      name: 'MySpacesNew',
      component: () => import('../views/Management/Settings/MySpaces.vue'),
      meta: { title: 'Novo Espaço', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/my-spaces/:id/edit',
      name: 'MySpacesEdit',
      component: () => import('../views/Management/Settings/MySpaces.vue'),
      meta: { requires: 'admin', title: 'Editar Espaço', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/preferences',
      name: 'Preferences',
      component: () => import('../views/Management/Settings/Preferences.vue'),
      meta: { title: 'Preferências', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/members',
      name: 'Members',
      component: () => import('../views/Management/Settings/Members.vue'),
      meta: { title: 'Membros', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/members/invite',
      name: 'MembersInvite',
      component: () => import('../views/Management/Settings/Members.vue'),
      meta: { title: 'Convidar Membro', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/members/:id/role',
      name: 'MembersRole',
      component: () => import('../views/Management/Settings/Members.vue'),
      meta: { title: 'Alterar Função', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/members/:id/ban',
      name: 'MembersBan',
      component: () => import('../views/Management/Settings/Members.vue'),
      meta: { title: 'Banir Usuário', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/institutions',
      name: 'Institutions',
      component: () => import('../views/Management/Settings/Institutions.vue'),
      meta: { title: 'Instituições', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/institutions/new',
      name: 'InstitutionsNew',
      component: () => import('../views/Management/Settings/Institutions.vue'),
      meta: { requires: 'finance', title: 'Nova Instituição', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/institutions/:id/view',
      name: 'InstitutionsView',
      component: () => import('../views/Management/Settings/Institutions.vue'),
      meta: { title: 'Detalhes da Instituição', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/institutions/:id/edit',
      name: 'InstitutionsEdit',
      component: () => import('../views/Management/Settings/Institutions.vue'),
      meta: { requires: 'finance', title: 'Editar Instituição', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/openrouter',
      name: 'SettingsOpenRouter',
      component: () => import('../views/Management/Settings/OpenRouterConfig.vue'),
      meta: { title: 'Inteligência Artificial', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/memory',
      name: 'SettingsMemory',
      component: () => import('../views/Management/Settings/MemoryConfig.vue'),
      meta: { title: 'Memória do Cato', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/mcp',
      name: 'SettingsMcp',
      component: () => import('../views/Management/Settings/McpConfig.vue'),
      meta: { title: 'Integrações (MCP)', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/telegram',
      name: 'SettingsTelegram',
      component: () => import('../views/Management/Settings/TelegramConfig.vue'),
      meta: { title: 'Telegram', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/notifications',
      name: 'SettingsNotifications',
      component: () => import('../views/Management/Settings/NotificationsConfig.vue'),
      meta: { title: 'Notificações', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/settings/streaming-share',
      name: 'SettingsStreamingShare',
      component: () => import('../views/Management/Settings/StreamingShare.vue'),
      meta: { title: 'Compartilhar streaming', requiresAuth: true, parent: 'Configurações' }
    },
    {
      path: '/notifications',
      name: 'Notifications',
      component: () => import('../views/Management/Notifications.vue'),
      meta: { title: 'Notificações', requiresAuth: true }
    },
    {
      path: '/signin',
      name: 'Signin',
      component: () => import('../views/Auth/Signin.vue'),
      meta: { title: 'Signin' }
    },
    {
      // Consentimento do OAuth 2.1 do Supabase Auth (conector MCP do claude.ai).
      // Exige login; sem sessão vai pro /signin e volta (utils/authRedirect.ts).
      path: '/oauth/consent',
      name: 'OAuthConsent',
      component: () => import('../views/Auth/OAuthConsent.vue'),
      meta: { title: 'Autorizar app' }
    },
    {
      path: '/invite',
      name: 'Invite',
      component: () => import('../views/Auth/Invite.vue'),
      meta: { title: 'Aceitar Convite' }
    },
    {
      path: '/signup',
      name: 'Signup',
      component: () => import('../views/Auth/Signup.vue'),
      meta: { title: 'Signup' }
    },
    {
      path: '/reset-password',
      name: 'ResetPassword',
      component: () => import('../views/Auth/ResetPassword.vue'),
      meta: { title: 'Reset Password' }
    },
    {
      path: '/update-password',
      name: 'UpdatePassword',
      component: () => import('../views/Auth/UpdatePassword.vue'),
      meta: { title: 'Update Password' }
    },
    {
      path: '/terms',
      name: 'Terms',
      component: () => import('../views/Legal/Terms.vue'),
      meta: { title: 'Termos de Uso' }
    },
    {
      path: '/privacy',
      name: 'Privacy',
      component: () => import('../views/Legal/Privacy.vue'),
      meta: { title: 'Política de Privacidade' }
    },
    {
      // Pública de propósito — amigo sem conta no Domus vê só o código atual
      // de streaming (token na URL é a autenticação). Sem AdminLayout, sem
      // sidebar, sem link pra mais nada do app (ver router.beforeEach).
      path: '/streaming/:token',
      name: 'StreamingCodesPublic',
      component: () => import('../views/Public/StreamingCodes.vue'),
      meta: { title: 'Códigos de streaming' }
    },
    {
      path: '/error-404',
      name: 'Error404',
      component: () => import('../views/Errors/FourZeroFour.vue'),
      meta: { title: 'Error 404' }
    },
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
