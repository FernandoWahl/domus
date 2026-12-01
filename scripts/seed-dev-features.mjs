// Seed local, parte 2: as funcionalidades que vieram depois do núcleo
// financeiro (contas, cartão, faturas, orçamentos, metas, estoque básico, que
// ficam em seed-dev.mjs). Cada passo usa o mesmo caminho do app: as funções
// do banco que as telas chamam (save_payable, save_calendar_event,
// upsert_recipe_complete, shopping_*...) ou insert direto quando a tela também
// faz assim. O que no app é gerado por job ou pelo servidor (notificações,
// insights, códigos de streaming, avisos do app Android) entra pelo
// adminClient (service_role).
//
// Fica de fora, de propósito, o que depende de chave ou conta externa: IA
// (OpenRouter/9Router), Telegram, Google Agenda, push, MCP e anexos no Storage.

import { spawnSync } from 'node:child_process';

const MEMBER_EMAIL = 'membro@domus.dev';

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function addMonths(d, n) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
}

function firstOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Erro do Supabase vira exceção com o nome do passo, para saber onde parou. */
function check(step, { data, error }) {
  if (error) throw new Error(`${step}: ${error.message}`);
  return data;
}

// ---------------------------------------------------------------------------
// Pessoas: segundo usuário (Visualizador) no mesmo espaço
// ---------------------------------------------------------------------------

async function createViewerMember(ctx, password) {
  const created = await ctx.adminClient.auth.admin.createUser({
    email: MEMBER_EMAIL,
    password,
    email_confirm: true,
    user_metadata: { full_name: 'Membro Visualizador', family_name: 'Casa do Membro' },
  });
  const memberId = check('membro', created).user.id;
  // Só o service_role grava em workspace_members (convite no app é pela edge function).
  check('membro no espaço', await ctx.adminClient.from('workspace_members').insert({
    workspace_id: ctx.workspaceId,
    user_id: memberId,
    role: 'viewer',
  }));
  ctx.counts.members += 1;
}

// ---------------------------------------------------------------------------
// Dinheiro: cartão benefício, orçamentos com cartão, dados bancários, regras,
// categorias personalizadas, recorrência fixa
// ---------------------------------------------------------------------------

async function createBenefitCard(ctx) {
  const card = check('cartão benefício', await ctx.userClient.rpc('create_benefit_credit_card', {
    p: {
      workspace_id: ctx.workspaceId,
      name: 'Vale Refeição',
      brand: 'outros',
      color: '#16a34a',
      benefit_amount: 900,
      benefit_day: 1,
      benefit_adjust_to_business_day: true,
      initial_balance: 320,
      is_main: false,
    },
  }));
  ctx.counts.creditCards += 1;
  return card?.id ?? null;
}

async function linkBudgetsToCard(ctx) {
  const budgets = check('orçamentos', await ctx.userClient
    .from('budgets').select('id').eq('workspace_id', ctx.workspaceId).not('category_id', 'is', null));
  if (!budgets.length) return;
  check('orçamento × cartão', await ctx.userClient
    .from('budget_credit_cards')
    .insert(budgets.map((b) => ({ budget_id: b.id, credit_card_id: ctx.cardId }))));
}

async function createBankDetails(ctx) {
  check('dados bancários', await ctx.userClient.from('account_bank_details').insert({
    account_id: ctx.accounts.checking,
    workspace_id: ctx.workspaceId,
    bank_code: '341',
    bank_name: 'Itaú Unibanco',
    branch: '1234',
    account_number: '56789-0',
    account_kind: 'checking',
    holder_name: 'Usuário Teste',
    // CPF de exemplo (válido, usado em documentação), não é de ninguém.
    holder_document: '52998224725',
  }));
  check('chaves Pix', await ctx.userClient.from('account_pix_keys').insert([
    { account_id: ctx.accounts.checking, workspace_id: ctx.workspaceId, key_type: 'email', key_value: 'teste@domus.dev', label: 'principal' },
    { account_id: ctx.accounts.checking, workspace_id: ctx.workspaceId, key_type: 'cpf', key_value: '52998224725', label: null },
    { account_id: ctx.accounts.checking, workspace_id: ctx.workspaceId, key_type: 'random', key_value: crypto.randomUUID(), label: 'aleatória' },
  ]));
  ctx.counts.pixKeys += 3;
}

async function createCategorizationRules(ctx) {
  const { expense } = ctx.categories;
  const rows = [
    { terms: ['uber', '99 pop', '99app'], category_id: expense.transporte, match_type: 'contains', tx_type: 'expense', position: 1 },
    { terms: ['ifood', 'rappi'], category_id: expense.alimentacao, match_type: 'contains', tx_type: 'expense', position: 2, tag_ids: [] },
    { terms: ['netflix', 'spotify', 'disney'], category_id: expense.streaming, match_type: 'contains', tx_type: 'expense', position: 3 },
  ].map((r) => ({ workspace_id: ctx.workspaceId, origin: 'manual', is_active: true, created_by: ctx.userId, ...r }));
  check('regras de categorização', await ctx.userClient.from('categorization_rules').insert(rows));
  ctx.counts.rules += rows.length;
}

async function createCategoryOverrides(ctx) {
  // Personaliza uma categoria global só neste espaço (nome, cor, instrução da IA).
  check('categoria personalizada', await ctx.userClient.from('category_overrides').insert({
    workspace_id: ctx.workspaceId,
    category_id: ctx.categories.expense.lazer,
    name: 'Lazer e passeios',
    color: '#f97316',
    ai_instructions: 'Cinema, parques, bares e passeios de fim de semana.',
  }));
}

async function createFixedRecurrence(ctx) {
  // Conta fixa mensal (aluguel): o tipo "fixed" das séries, além da parcelada.
  check('recorrência fixa', await ctx.userClient.rpc('create_recurrence', {
    p: {
      workspace_id: ctx.workspaceId,
      kind: 'fixed',
      type: 'expense',
      account_id: ctx.accounts.checking,
      category_id: ctx.categories.expense.moradia,
      merchant_name: 'Aluguel',
      notes: 'Contrato até 2028',
      amount: 1850,
      value_mode: 'each',
      period: 'monthly',
      start_number: 1,
      first_date: isoDate(new Date(new Date().getFullYear(), new Date().getMonth() - 3, 5)),
    },
  }));
  ctx.counts.recurrences += 1;
}

// ---------------------------------------------------------------------------
// A pagar e A receber
// ---------------------------------------------------------------------------

async function payableItems(ctx, payableId) {
  return check('itens do A pagar', await ctx.userClient
    .from('payable_items').select('id, amount, due_date').eq('payable_id', payableId).order('due_date'));
}

async function createPayables(ctx) {
  const today = new Date();
  const { expense } = ctx.categories;

  // 1. Imposto parcelado (IPTU), no fluxo de caixa; as 2 primeiras já pagas.
  const iptuItems = Array.from({ length: 10 }, (_, i) => ({
    description: `Parcela ${i + 1}/10`,
    amount: 186.4,
    due_date: isoDate(new Date(today.getFullYear(), today.getMonth() - 2 + i, 10)),
  }));
  const iptuId = check('IPTU', await ctx.userClient.rpc('save_payable', {
    p: {
      workspace_id: ctx.workspaceId,
      creditor: 'Prefeitura',
      description: `IPTU ${today.getFullYear()}`,
      kind: 'tax',
      category_id: expense.impostos,
      in_cashflow: true,
      payment_account_id: ctx.accounts.checking,
      fine_mode: 'fixed',
      fine_pct: 2,
      interest_monthly_pct: 1,
      items: iptuItems,
    },
  }));
  const iptu = await payableItems(ctx, iptuId);
  for (const item of iptu.slice(0, 2)) {
    check('pagamento IPTU', await ctx.userClient.rpc('register_payable_payment', {
      p_item_id: item.id,
      p_account_id: ctx.accounts.checking,
      p_amount: Number(item.amount),
      p_date: item.due_date,
      p_notes: null,
    }));
    ctx.counts.payablePayments += 1;
  }

  // 2. Financiamento imobiliário (SAC): as parcelas saem do saldo e da taxa.
  check('financiamento', await ctx.userClient.rpc('save_payable', {
    p: {
      workspace_id: ctx.workspaceId,
      creditor: 'Caixa Econômica Federal',
      description: 'Financiamento do apartamento',
      kind: 'financing',
      category_id: expense.moradia,
      in_cashflow: true,
      payment_account_id: ctx.accounts.checking,
      financing: {
        bank: 'Caixa',
        contract_number: '8.4444.0000001-0',
        system: 'sac',
        annual_rate: 9.5,
        indexer: 'none',
        reference_balance: 248000,
        reference_date: isoDate(firstOfMonth(today)),
        remaining_months: 300,
        due_day: 15,
        insurance_monthly: 48.9,
        admin_fee_monthly: 25,
      },
    },
  }));

  // 3. Consulta particular: dívida que vira pedido de reembolso ao plano.
  const consultaId = check('consulta', await ctx.userClient.rpc('save_payable', {
    p: {
      workspace_id: ctx.workspaceId,
      creditor: 'Clínica Bem-Estar',
      description: 'Consulta com dermatologista',
      kind: 'service',
      category_id: expense.saude,
      in_cashflow: false,
      items: [{ description: 'Consulta', amount: 450, due_date: isoDate(addDays(today, -20)) }],
    },
  }));
  const [consulta] = await payableItems(ctx, consultaId);
  check('pagamento consulta', await ctx.userClient.rpc('register_payable_payment', {
    p_item_id: consulta.id,
    p_account_id: ctx.accounts.checking,
    p_amount: 450,
    p_date: isoDate(addDays(today, -20)),
    p_notes: null,
  }));
  ctx.counts.payablePayments += 1;
  ctx.counts.payables += 3;

  const reimbursementId = check('reembolso', await ctx.userClient.rpc('create_reimbursement_request', {
    p_payable_id: consultaId,
    p_item_ids: [consulta.id],
    p_person: 'Plano de Saúde',
    p_total: 300,
    p_description: 'Reembolso da consulta',
    p_notes: 'Protocolo 2026-000123',
  }));
  // O plano pagou uma parte; o resto continua em aberto.
  check('reembolso recebido', await ctx.userClient.rpc('register_receivable_payment', {
    p_receivable_id: reimbursementId,
    p_account_id: ctx.accounts.checking,
    p_amount: 180,
    p_date: isoDate(addDays(today, -5)),
    p_notes: null,
    p_close_rest: false,
  }));

  // 4. A receber comum: dinheiro emprestado a alguém.
  const loan = check('A receber', await ctx.userClient.from('receivables').insert({
    workspace_id: ctx.workspaceId,
    person: 'João',
    description: 'Empréstimo para o conserto do carro',
    total_amount: 600,
    created_by: ctx.userId,
  }).select('id').single());
  check('A receber recebido', await ctx.userClient.rpc('register_receivable_payment', {
    p_receivable_id: loan.id,
    p_account_id: ctx.accounts.checking,
    p_amount: 200,
    p_date: isoDate(addDays(today, -12)),
    p_notes: 'Primeira parte',
    p_close_rest: false,
  }));
  ctx.counts.receivables += 2;
}

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

async function createCalendarEvents(ctx) {
  const today = new Date();
  const calendars = check('agendas', await ctx.userClient
    .from('calendars').select('id, name, is_default').eq('workspace_id', ctx.workspaceId));
  const main = calendars.find((c) => c.is_default) ?? calendars[0];
  const family = check('agenda Família', await ctx.userClient.from('calendars').insert({
    workspace_id: ctx.workspaceId,
    name: 'Família',
    color: '#ec4899',
    source: 'local',
    created_by: ctx.userId,
  }).select('id').single());
  ctx.counts.calendars += 1;

  const events = [
    // Com custo: cria a despesa pendente no dia do evento.
    { calendar_id: main.id, title: 'Dentista', starts_on: isoDate(addDays(today, 4)), start_time: '14:00', end_time: '15:00',
      location: 'Clínica Sorriso', reminder_minutes: 60,
      cost: { amount: 250, account_id: ctx.accounts.checking, category_id: ctx.categories.expense.saude } },
    { calendar_id: main.id, title: 'Revisão do carro', starts_on: isoDate(addDays(today, 12)), start_time: '09:00',
      cost: { amount: 680, credit_card_id: ctx.cardId, category_id: ctx.categories.expense.transporte } },
    // Repetições.
    { calendar_id: family.id, title: 'Aniversário da Ana', starts_on: isoDate(addDays(today, 18)), repeat: 'yearly', reminder_minutes: 1440 },
    { calendar_id: family.id, title: 'Aula de natação', starts_on: isoDate(addDays(today, -14)), start_time: '18:30', end_time: '19:30',
      repeat: 'weekly', repeat_until: isoDate(addMonths(today, 3)) },
    // Passado e dia inteiro.
    { calendar_id: main.id, title: 'Reunião de condomínio', starts_on: isoDate(addDays(today, -6)), start_time: '20:00', notes: 'Pauta: obras na garagem' },
    { calendar_id: family.id, title: 'Feriado em família', starts_on: isoDate(addDays(today, 25)) },
  ];
  for (const event of events) {
    check(`evento ${event.title}`, await ctx.userClient.rpc('save_calendar_event', {
      p: { workspace_id: ctx.workspaceId, repeat: 'none', ...event },
    }));
    ctx.counts.events += 1;
  }
}

// ---------------------------------------------------------------------------
// Casa: receitas, lista de compras, estoque
// ---------------------------------------------------------------------------

async function createRecipes(ctx) {
  const recipes = [
    {
      title: 'Bolo de cenoura com cobertura de chocolate',
      description: 'O clássico de fim de tarde, fofinho e com cobertura que endurece.',
      servings: 12, total_minutes: 60, difficulty: 'facil', meal_type: 'sobremesa', cuisine: 'brasileira',
      protein: 'vegetariano', main_ingredients: ['cenoura', 'farinha de trigo', 'chocolate'], tags: ['bolo', 'lanche da tarde'],
      equipment: ['liquidificador', 'forno'], rating: 5, source: 'manual',
      ingredients: [
        { qty: '3', unit: 'un', name: 'cenoura média', note: 'descascada' },
        { qty: '4', unit: 'un', name: 'ovo' },
        { qty: '1', unit: 'xícara', name: 'óleo' },
        { qty: '2', unit: 'xícara', name: 'açúcar' },
        { qty: '2', qty_max: '2.5', unit: 'xícara', name: 'farinha de trigo' },
        { qty: '1', unit: 'colher (sopa)', name: 'fermento em pó' },
        { qty: '200', unit: 'g', name: 'chocolate meio amargo', note: 'para a cobertura' },
      ],
      steps: [
        { instruction: 'Bata no liquidificador a cenoura, os ovos e o óleo.', minutes: 5 },
        { instruction: 'Misture o açúcar e a farinha, junte o creme e por último o fermento.' },
        { instruction: 'Asse em forno a 180 °C por cerca de 40 minutos.', minutes: 40 },
        { instruction: 'Derreta o chocolate e cubra o bolo ainda morno.' },
      ],
    },
    {
      title: 'Strogonoff de frango',
      servings: 4, total_minutes: 35, difficulty: 'facil', meal_type: 'prato_principal', cuisine: 'brasileira',
      protein: 'frango', main_ingredients: ['frango', 'creme de leite', 'champignon'], tags: ['rápido', 'dia de semana'],
      rating: 4, source: 'manual',
      ingredients: [
        { qty: '600', unit: 'g', name: 'peito de frango', note: 'em cubos' },
        { qty: '1', unit: 'un', name: 'cebola' },
        { qty: '1', unit: 'caixa', name: 'creme de leite' },
        { qty: '3', unit: 'colher (sopa)', name: 'ketchup' },
        { qty: '1', unit: 'colher (sopa)', name: 'mostarda' },
        { qty: '150', unit: 'g', name: 'champignon' },
        { name: 'sal e pimenta', note: 'a gosto' },
      ],
      steps: [
        { instruction: 'Doure o frango temperado em uma panela grande.', minutes: 10 },
        { instruction: 'Junte a cebola, o ketchup, a mostarda e o champignon.', minutes: 5 },
        { instruction: 'Desligue o fogo e misture o creme de leite. Sirva com arroz e batata palha.' },
      ],
    },
    {
      title: 'Salada de grão-de-bico',
      servings: 2, total_minutes: 15, difficulty: 'facil', meal_type: 'acompanhamento',
      protein: 'vegano', main_ingredients: ['grão-de-bico', 'tomate', 'pepino'], tags: ['leve', 'sem forno'],
      source: 'manual',
      ingredients: [
        { qty: '1', unit: 'lata', name: 'grão-de-bico cozido' },
        { qty: '1', unit: 'un', name: 'tomate' },
        { qty: '1', unit: 'un', name: 'pepino' },
        { name: 'azeite, limão e sal', note: 'a gosto' },
      ],
      steps: [{ instruction: 'Escorra o grão-de-bico, pique os legumes e tempere tudo.' }],
    },
  ];

  const ids = [];
  for (const recipe of recipes) {
    const saved = check(`receita ${recipe.title}`, await ctx.userClient.rpc('upsert_recipe_complete', {
      p_workspace_id: ctx.workspaceId,
      p_recipe: recipe,
    }));
    ids.push(saved?.id ?? saved?.recipe?.id);
    ctx.counts.recipes += 1;
  }
  // Histórico de "fiz esta receita".
  for (const [i, daysAgo] of [[0, 20], [0, 3], [1, 8]]) {
    if (!ids[i]) continue;
    check('receita feita', await ctx.userClient.rpc('log_recipe_cooked', {
      p_recipe_id: ids[i],
      p_rating: 5,
      p_cooked_at: addDays(new Date(), -daysAgo).toISOString(),
    }));
  }
  return ids;
}

async function estoqueItemsByName(ctx) {
  const items = check('itens de estoque', await ctx.userClient
    .from('estoque_items').select('id, name').eq('workspace_id', ctx.workspaceId));
  return Object.fromEntries(items.map((i) => [i.name, i.id]));
}

async function createShopping(ctx, recipeIds) {
  const estoque = await estoqueItemsByName(ctx);

  // 1. Compra já feita: itens marcados e concluída → entra no estoque e no
  //    histórico de preço.
  const doneId = check('lista concluída', await ctx.userClient.rpc('shopping_create_list', {
    p_workspace_id: ctx.workspaceId,
    p_name: 'Mercado do mês passado',
    p_store_name: 'Supermercado Bom Preço',
  }));
  const bought = [
    { name: 'Açúcar União Refinado', estoque: 'Açúcar União Refinado', quantity: 2, unit: 'kg', price: 5.49 },
    { name: 'Coca-Cola', estoque: 'Coca-Cola', quantity: 2, unit: 'un', price: 9.9 },
    { name: 'Detergente', estoque: 'Detergente', quantity: 3, unit: 'un', price: 2.79 },
  ];
  const entries = [];
  for (const b of bought) {
    const added = check(`item ${b.name}`, await ctx.userClient.rpc('shopping_add_item', {
      p_list_id: doneId,
      p_name: b.name,
      p_estoque_item_id: estoque[b.estoque] ?? null,
      p_quantity: b.quantity,
      p_unit: b.unit,
      p_note: null,
      p_category_id: null,
      p_source: 'manual',
      p_created_by: ctx.userId,
    }));
    const itemId = added?.id ?? added?.item?.id;
    check('marcar item', await ctx.userClient.from('shopping_list_items').update({
      checked: true, checked_by: ctx.userId, checked_at: new Date().toISOString(), unit_price: b.price, bought_quantity: b.quantity,
    }).eq('id', itemId));
    entries.push({ item_id: itemId, add_to_stock: true, quantity: b.quantity, unit_price: b.price });
  }
  check('concluir compra', await ctx.userClient.rpc('shopping_complete', {
    p_list_id: doneId,
    p_entries: entries,
    p_carry: 'discard',
  }));

  // 2. Lista em andamento: itens soltos, item ligado ao estoque, um já marcado
  //    e os ingredientes de uma receita.
  const activeId = check('lista ativa', await ctx.userClient.rpc('shopping_create_list', {
    p_workspace_id: ctx.workspaceId,
    p_name: 'Mercado da semana',
    p_store_name: 'Supermercado Bom Preço',
  }));
  const pending = [
    { name: 'Leite Condensado Moça', estoque: 'Leite Condensado Moça', quantity: 2, unit: 'un' },
    { name: 'Pão de forma', quantity: 1, unit: 'un' },
    { name: 'Banana', quantity: 1, unit: 'kg', note: 'bem madura' },
    { name: 'Café', quantity: 500, unit: 'g' },
  ];
  for (const p of pending) {
    check(`item ${p.name}`, await ctx.userClient.rpc('shopping_add_item', {
      p_list_id: activeId,
      p_name: p.name,
      p_estoque_item_id: p.estoque ? estoque[p.estoque] ?? null : null,
      p_quantity: p.quantity,
      p_unit: p.unit,
      p_note: p.note ?? null,
      p_category_id: null,
      p_source: 'manual',
      p_created_by: ctx.userId,
    }));
  }
  if (recipeIds[1]) {
    check('receita na lista', await ctx.userClient.rpc('add_recipe_to_shopping', {
      p_recipe_id: recipeIds[1],
      p_list_id: activeId,
      p_ingredient_ids: null,
      p_servings: 4,
      p_source: 'manual',
      p_created_by: ctx.userId,
    }));
  }

  // 3. Modelo de lista (lista que se repete).
  check('modelo de lista', await ctx.userClient.rpc('shopping_create_list', {
    p_workspace_id: ctx.workspaceId,
    p_name: 'Feira de sábado',
    p_is_template: true,
  }));
  ctx.counts.shoppingLists += 3;
}

async function tagEstoqueItems(ctx) {
  const estoque = await estoqueItemsByName(ctx);
  const casa = ctx.tags['Casa'];
  const rows = ['Detergente', 'Açúcar União Refinado'].filter((n) => estoque[n]).map((n) => ({ item_id: estoque[n], tag_id: casa }));
  if (rows.length) check('tags do estoque', await ctx.userClient.from('estoque_item_tags').insert(rows));
}

// ---------------------------------------------------------------------------
// Cato: memória e uma conversa de exemplo
// ---------------------------------------------------------------------------

async function createCatoData(ctx) {
  check('memórias', await ctx.userClient.from('memories').insert([
    { workspace_id: ctx.workspaceId, content: 'A família prefere pagar à vista em vez de parcelar.', importance: 4, source: 'manual', created_by: ctx.userId },
    { workspace_id: ctx.workspaceId, content: 'A Ana faz aniversário em março.', importance: 3, source: 'manual', created_by: ctx.userId },
    { workspace_id: ctx.workspaceId, content: 'Estão juntando dinheiro para trocar de carro em 2027.', importance: 5, source: 'manual', created_by: ctx.userId },
  ]));
  ctx.counts.memories += 3;

  const conversation = check('conversa', await ctx.userClient.from('chat_conversations').insert({
    workspace_id: ctx.workspaceId,
    title: 'Gastos com mercado',
  }).select('id').single());
  const base = Date.now() - 2 * 86_400_000;
  check('mensagens', await ctx.userClient.from('chat_messages').insert([
    { conversation_id: conversation.id, workspace_id: ctx.workspaceId, is_user: true,
      content: 'Quanto gastei com mercado este mês?', created_at: new Date(base).toISOString() },
    { conversation_id: conversation.id, workspace_id: ctx.workspaceId, is_user: false,
      content: 'Neste mês foram **R$ 642,30** em Alimentação, 54% do orçamento de R$ 1.200. Quer que eu mostre por loja?',
      created_at: new Date(base + 4000).toISOString() },
  ]));
}

// ---------------------------------------------------------------------------
// Gerado pelo servidor: gastos fixos, insights, notificações, streaming,
// avisos de banco do app Android
// ---------------------------------------------------------------------------

async function createFixedExpenses(ctx) {
  // Classificação inicial: confirma as assinaturas e descarta um candidato,
  // como o usuário faria na tela.
  const candidates = check('candidatos de gastos fixos', await ctx.userClient.rpc('get_fixed_expense_candidates', {
    p_workspace_id: ctx.workspaceId,
    p_ref_date: isoDate(new Date()),
  })) ?? [];
  const rows = candidates.slice(0, 6).map((c, i) => ({
    workspace_id: ctx.workspaceId,
    source: c.source,
    source_ref: String(c.source_ref),
    label: c.label,
    kind: c.kind,
    category_id: c.category_id ?? null,
    expected_amount: c.expected_amount ?? c.current_amount ?? null,
    ends_on: c.ends_on ?? null,
    status: i === 5 ? 'dismissed' : 'confirmed',
    decided_by: 'user',
  }));
  if (rows.length) {
    check('classificação de gastos fixos', await ctx.userClient
      .from('fixed_expense_items').upsert(rows, { onConflict: 'workspace_id,source,source_ref' }));
  }

  // O relatório sai da edge function (a mesma do botão "Gerar"). Se o edge
  // runtime do Supabase local estiver parado, roda o mesmo código pelo Deno.
  const { error } = await ctx.userClient.functions.invoke('fixed-expenses-report', {
    body: { workspaceId: ctx.workspaceId },
  });
  if (!error) {
    ctx.counts.fixedReports += 1;
    return;
  }
  const run = spawnSync('deno', ['run', '-A', 'scripts/seed-fixed-expenses-report.ts', ctx.workspaceId], {
    encoding: 'utf8',
    env: { ...process.env, SUPABASE_URL: ctx.supabaseUrl, SUPABASE_SERVICE_ROLE_KEY: ctx.serviceRoleKey },
  });
  if (run.status === 0) {
    ctx.counts.fixedReports += 2; // mês atual + prévia do próximo
  } else {
    const reason = run.error ? run.error.message : (run.stderr || '').trim().split('\n').pop();
    console.warn(`  (aviso) relatório de gastos fixos não gerado (${reason}). Use "Gerar" na tela.`);
  }
}

async function createInsights(ctx) {
  // Mesmo caminho da edge function dashboard-insights, sem a IA reescrever o texto.
  const candidates = check('insights', await ctx.userClient.rpc('detect_dashboard_insight_candidates', {
    p_workspace_id: ctx.workspaceId,
  })) ?? [];
  if (!candidates.length) return;
  check('gravar insights', await ctx.adminClient.from('insights').upsert(
    candidates.map((c) => ({
      workspace_id: ctx.workspaceId,
      fingerprint: c.fingerprint,
      kind: c.kind,
      text: c.insight_text_hint,
      metrics: c.metrics,
    })),
    { onConflict: 'workspace_id,fingerprint', ignoreDuplicates: true },
  ));
  ctx.counts.insights += candidates.length;
}

async function createNotifications(ctx) {
  // Os mesmos jobs do pg_cron: faturas, orçamentos, metas, lembretes de evento.
  check('notificações', await ctx.adminClient.rpc('generate_notifications'));
  check('lembretes', await ctx.adminClient.rpc('generate_event_reminders'));
  const { count } = await ctx.adminClient
    .from('notifications').select('id', { count: 'exact', head: true }).eq('workspace_id', ctx.workspaceId);
  ctx.counts.notifications += count ?? 0;
}

async function createStreaming(ctx) {
  check('compartilhamento de streaming', await ctx.userClient.rpc('create_streaming_share', {
    p_workspace_id: ctx.workspaceId,
  }));
  const now = Date.now();
  check('códigos de streaming', await ctx.adminClient.from('streaming_codes').insert([
    { workspace_id: ctx.workspaceId, service: 'netflix', code: '4821', code_type: 'code',
      raw_subject: 'Seu código de acesso temporário', received_at: new Date(now - 15 * 60_000).toISOString(), from_address: 'info@account.netflix.com' },
    { workspace_id: ctx.workspaceId, service: 'disney', code: 'https://www.disneyplus.com/', code_type: 'link',
      raw_subject: 'Confirme o acesso', received_at: new Date(now - 3 * 3_600_000).toISOString(), from_address: 'disneyplus@mail.disneyplus.com' },
  ]));
}

async function createBankNotifications(ctx) {
  // O que o app Android captura das notificações do banco, esperando revisão.
  const now = Date.now();
  const rows = [
    { package_name: 'com.nu.production', app_label: 'Nubank', raw_title: 'Compra aprovada',
      raw_text: 'Compra de R$ 37,90 APROVADA em PADARIA PAO QUENTE no cartão final 1234.',
      amount: 37.9, direction: 'out', kind: 'card_purchase', merchant: 'Padaria Pão Quente', card_last4: '1234',
      suggested_credit_card_id: ctx.cardId, minutesAgo: 40 },
    { package_name: 'com.itau', app_label: 'Itaú', raw_title: 'Pix recebido',
      raw_text: 'Você recebeu um Pix de R$ 150,00 de MARIA SILVA.',
      amount: 150, direction: 'in', kind: 'pix_in', merchant: 'Maria Silva',
      suggested_account_id: ctx.accounts.checking, minutesAgo: 180 },
  ].map(({ minutesAgo, ...r }) => ({
    workspace_id: ctx.workspaceId,
    user_id: ctx.userId,
    status: 'pending',
    parsed_by: 'rules',
    posted_at: new Date(now - minutesAgo * 60_000).toISOString(),
    dedupe_key: `seed-${r.package_name}-${minutesAgo}`,
    ...r,
  }));
  check('avisos de banco', await ctx.adminClient.from('bank_notifications').insert(rows));
  ctx.counts.bankNotifications += rows.length;
}

// ---------------------------------------------------------------------------

export const featureCounts = () => ({
  members: 0, pixKeys: 0, rules: 0, recurrences: 0, payables: 0, payablePayments: 0, receivables: 0,
  calendars: 0, events: 0, recipes: 0, shoppingLists: 0, memories: 0, fixedReports: 0, insights: 0,
  notifications: 0, bankNotifications: 0,
});

/** Roda todos os passos na ordem; ctx traz clientes, ids e contadores do seed principal. */
export async function seedFeatures(ctx, { memberPassword }) {
  const steps = [
    ['Segundo usuário (Visualizador)', () => createViewerMember(ctx, memberPassword)],
    ['Cartão benefício', () => createBenefitCard(ctx)],
    ['Orçamentos com o cartão', () => linkBudgetsToCard(ctx)],
    ['Dados bancários e Pix', () => createBankDetails(ctx)],
    ['Regras de categorização', () => createCategorizationRules(ctx)],
    ['Categoria personalizada', () => createCategoryOverrides(ctx)],
    ['Conta fixa mensal', () => createFixedRecurrence(ctx)],
    ['A pagar e A receber', () => createPayables(ctx)],
    ['Agenda', () => createCalendarEvents(ctx)],
    ['Receitas', async () => { ctx.recipeIds = await createRecipes(ctx); }],
    ['Lista de compras', () => createShopping(ctx, ctx.recipeIds ?? [])],
    ['Tags do estoque', () => tagEstoqueItems(ctx)],
    ['Cato (memória e conversa)', () => createCatoData(ctx)],
    ['Streaming', () => createStreaming(ctx)],
    ['Avisos de banco (Android)', () => createBankNotifications(ctx)],
    ['Gastos fixos', () => createFixedExpenses(ctx)],
    ['Insights do painel', () => createInsights(ctx)],
    ['Notificações', () => createNotifications(ctx)],
  ];
  for (const [label, run] of steps) {
    console.log(`${label}...`);
    await run();
  }
}

export { MEMBER_EMAIL };
