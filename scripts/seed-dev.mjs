#!/usr/bin/env node
// Popula a base local (rodar depois de `supabase db reset`) com um usuário de
// teste já confirmado + dados realistas em todas as funcionalidades, pra
// permitir teste manual end-to-end sem trabalho manual a cada reset.
//
// Uso: supabase db reset && npm run db:seed
//
// Não é reentrante para os dados financeiros — se o usuário de teste já
// existir, o script para com uma mensagem clara em vez de duplicar dados
// (ver ensureTestUser()). Rodar `supabase db reset` de novo antes de repetir.

import { createClient } from '@supabase/supabase-js';
import { fakerPT_BR as faker } from '@faker-js/faker';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { featureCounts, MEMBER_EMAIL, seedFeatures } from './seed-dev-features.mjs';

const TEST_EMAIL = 'teste@domus.dev';
const TEST_PASSWORD = 'Teste@123';
const FAMILY_NAME = 'Casa de Teste';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function loadEnvLocal() {
  const envPath = resolve(process.cwd(), '.env.local');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvLocal();

// Chaves fixas do projeto demo local do Supabase CLI (mesmas usadas em
// tests/resources/supabase_admin.py) — só funcionam contra `supabase start`
// local, nunca contra produção. Servem de fallback pra rodar sem configurar
// nada extra além do .env.local que já existe pro frontend.
const LOCAL_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.' +
  'CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const LOCAL_SERVICE_ROLE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.' +
  'EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || LOCAL_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || LOCAL_SERVICE_ROLE_KEY;

// service_role: só pra provisionar/checar o usuário de teste via Admin API.
const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
// anon key + login: usado pra tudo mais. Várias RPCs (upsert_account,
// create_credit_card_complete) checam is_workspace_member() via auth.uid(),
// que é null sob service_role — só funcionam com sessão de usuário real.
const userClient = createClient(SUPABASE_URL, ANON_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const counts = {
  accounts: 0,
  creditCards: 0,
  tags: 0,
  budgets: 0,
  subscriptions: 0,
  transactions: 0,
  installments: 0,
  transfers: 0,
  invoicesTouched: new Set(),
  invoicesPaid: 0,
  invoicesAdvanced: 0,
  installmentPlans: 0,
  estoqueLocations: 0,
  estoqueBrands: 0,
  estoqueItems: 0,
  goals: 0,
  goalDeposits: 0,
  ...featureCounts(),
};

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomAmount(min, max) {
  return Number(faker.finance.amount({ min, max, dec: 2 }));
}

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

function nextMonthlyOccurrence(from, day) {
  const r = new Date(from.getFullYear(), from.getMonth(), day);
  if (r < from) r.setMonth(r.getMonth() + 1);
  return r;
}

async function insertTransaction(workspaceId, fields) {
  const payload = {
    workspace_id: workspaceId,
    notes: null,
    due_date: null,
    fees: 0,
    created_at: new Date().toISOString(),
    ...fields,
  };
  const { data, error } = await userClient.from('transactions').insert(payload).select('id').single();
  if (error) throw error;
  counts.transactions += 1;
  return data.id;
}

async function attachTag(transactionId, tagId) {
  const { error } = await userClient.from('transaction_tags').insert({ transaction_id: transactionId, tag_id: tagId });
  if (error) throw error;
}

// invoices.total_amount não tem trigger — todo insert/edição de transação
// linkada a fatura precisa ajustar manualmente (mesmo padrão de
// CardTransactionModal.vue/RegisterInvoicePaymentModal.vue). delta positivo
// soma (despesa), negativo desconta (pagamento/estorno).
async function adjustInvoiceTotal(invoiceId, delta) {
  const { data: invoiceRow, error: readErr } = await userClient
    .from('invoices')
    .select('total_amount')
    .eq('id', invoiceId)
    .single();
  if (readErr) throw readErr;

  const { error: updErr } = await userClient
    .from('invoices')
    .update({ total_amount: Number(invoiceRow.total_amount) + delta })
    .eq('id', invoiceId);
  if (updErr) throw updErr;
}

// ---------------------------------------------------------------------------
// Passo A — usuário + workspace
// ---------------------------------------------------------------------------

async function ensureTestUser() {
  // supabase-js's listUsers() só pagina (sem filtro por e-mail no client) —
  // GET direto no endpoint admin do GoTrue, mesmo padrão de
  // tests/resources/supabase_admin.py, filtra por e-mail de verdade.
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(TEST_EMAIL)}`, {
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}` },
  });
  if (!res.ok) throw new Error(`Falha ao checar usuário existente: ${res.status} ${await res.text()}`);
  const existing = await res.json();
  const existingUsers = existing?.users ?? [];
  if (existingUsers.some((u) => u.email === TEST_EMAIL)) {
    fail(
      `Usuário de teste (${TEST_EMAIL}) já existe. Este script não é reentrante para dados financeiros ` +
        `(duplicaria contas/transações). Rode "supabase db reset && npm run db:seed" para recriar do zero.`,
    );
  }

  const { data, error } = await adminClient.auth.admin.createUser({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: 'Usuário Teste', family_name: FAMILY_NAME },
  });
  if (error) throw error;
  const userId = data.user.id;

  const { error: signInError } = await userClient.auth.signInWithPassword({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
  });
  if (signInError) throw signInError;

  const { data: workspace, error: wsError } = await userClient
    .from('workspaces')
    .select('id, name')
    .eq('owner_id', userId)
    .single();
  if (wsError) throw wsError;

  return { userId, workspace };
}

// ---------------------------------------------------------------------------
// Dados de referência globais (seed.sql)
// ---------------------------------------------------------------------------

async function fetchCategories() {
  const { data, error } = await userClient.from('categories').select('id, name, type').is('workspace_id', null);
  if (error) throw error;
  const byKey = new Map(data.map((c) => [`${c.name}:${c.type}`, c.id]));

  return {
    expense: {
      alimentacao: byKey.get('Alimentação:expense'),
      transporte: byKey.get('Transporte:expense'),
      moradia: byKey.get('Moradia:expense'),
      saude: byKey.get('Saúde:expense'),
      educacao: byKey.get('Educação:expense'),
      lazer: byKey.get('Lazer:expense'),
      vestuario: byKey.get('Vestuário:expense'),
      tecnologia: byKey.get('Tecnologia:expense'),
      servicos: byKey.get('Serviços:expense'),
      impostos: byKey.get('Impostos:expense'),
      streaming: byKey.get('Streaming:expense'),
      contasFixas: byKey.get('Contas Fixas:expense'),
      outros: byKey.get('Outros:expense'),
      pagamentoCartao: byKey.get('Pagamento Cartão:expense'),
    },
    income: {
      salario: byKey.get('Salário:income'),
      freelance: byKey.get('Freelance:income'),
      investimentos: byKey.get('Investimentos:income'),
      vendas: byKey.get('Vendas:income'),
      outros: byKey.get('Outros:income'),
      pagamentoAntecipado: byKey.get('Pagamento Antecipado:income'),
      estorno: byKey.get('Estorno:income'),
    },
  };
}

async function fetchInstitutions() {
  const { data, error } = await userClient.from('institutions').select('id, slug').in('slug', ['itau', 'nu', 'inter']);
  if (error) throw error;
  return Object.fromEntries(data.map((i) => [i.slug, i.id]));
}

// ---------------------------------------------------------------------------
// Passo B1-B5 — contas, cartão, tags, orçamentos, assinaturas
// ---------------------------------------------------------------------------

async function createAccounts(workspaceId, institutions, categories) {
  const specs = [
    { key: 'checking', name: 'Conta Corrente', type: 'checking', institution_id: institutions.itau, initial: randomAmount(3000, 6000), isDefault: true, overdraft: 500 },
    { key: 'investment', name: 'Reserva de Emergência', type: 'investment', institution_id: institutions.inter, initial: randomAmount(10000, 20000), isDefault: false, overdraft: 0 },
    { key: 'cash', name: 'Carteira', type: 'cash', institution_id: null, initial: randomAmount(400, 700), isDefault: false, overdraft: 0 },
  ];

  const accounts = {};
  for (const spec of specs) {
    const { data, error } = await userClient.rpc('upsert_account', {
      p_id: null,
      p_name: spec.name,
      p_type: spec.type,
      p_initial_balance: spec.initial,
      p_overdraft_limit: spec.overdraft,
      p_is_default: spec.isDefault,
      p_exclude_from_totals: false,
      p_institution_id: spec.institution_id,
      p_additional_info: null,
      p_workspace_id: workspaceId,
    });
    if (error) throw error;
    accounts[spec.key] = data;
    counts.accounts += 1;

    // upsert_account cria a transação "Saldo Inicial" com category_id null
    // (RPC não tem esse parâmetro) — mas categoria é obrigatória pra
    // receita/despesa na regra de negócio do app (TransactionModal bloqueia
    // salvar sem categoria). Backfill aqui pra a transação nascer consistente.
    const initialCategoryId = spec.initial >= 0 ? categories.income.outros : categories.expense.outros;
    if (initialCategoryId) {
      const { data: accRow, error: accErr } = await userClient
        .from('accounts')
        .select('initial_balance_transaction_id')
        .eq('id', data)
        .single();
      if (accErr) throw accErr;
      if (accRow.initial_balance_transaction_id) {
        const { error: txErr } = await userClient
          .from('transactions')
          .update({ category_id: initialCategoryId })
          .eq('id', accRow.initial_balance_transaction_id);
        if (txErr) throw txErr;
      }
    }
  }
  return accounts;
}

async function createCreditCard(workspaceId, institutions, checkingAccountId) {
  const { data, error } = await userClient.rpc('create_credit_card_complete', {
    p_name: 'Cartão Principal',
    p_workspace_id: workspaceId,
    p_institution_id: institutions.nu,
    p_limit_amount: 5000,
    p_closing_day: 20,
    p_due_day: 27,
    p_default_payment_account_id: checkingAccountId,
    p_color: '#8b5cf6',
    p_brand: 'mastercard',
    p_initial_balance: 0,
    p_adjust_due_date_to_business_day: true,
    p_is_closing_date_dynamic: false,
    p_closing_days_buffer: null,
    p_is_main: true,
    p_last_4_digits: '1234',
  });
  if (error) throw error;
  counts.creditCards += 1;
  return data.id;
}

async function createTags(workspaceId) {
  const specs = [
    { name: 'Trabalho', color: '#3b82f6' },
    { name: 'Casa', color: '#10b981' },
    { name: 'Viagem', color: '#f59e0b' },
    { name: 'Presente', color: '#ec4899' },
    { name: 'Urgente', color: '#ef4444' },
  ];
  const { data, error } = await userClient
    .from('tags')
    .insert(specs.map((s) => ({ workspace_id: workspaceId, name: s.name, color: s.color })))
    .select('id, name');
  if (error) throw error;
  counts.tags += data.length;
  return Object.fromEntries(data.map((t) => [t.name, t.id]));
}

async function createBudgets(workspaceId, categories, tags) {
  const rows = [
    { workspace_id: workspaceId, category_id: categories.expense.alimentacao, tag_id: null, amount_limit: 1200, period: 'monthly', alert_threshold: 80 },
    { workspace_id: workspaceId, category_id: categories.expense.transporte, tag_id: null, amount_limit: 500, period: 'monthly', alert_threshold: 80 },
    { workspace_id: workspaceId, category_id: categories.expense.lazer, tag_id: null, amount_limit: 400, period: 'monthly', alert_threshold: 80 },
    { workspace_id: workspaceId, category_id: null, tag_id: tags['Viagem'], amount_limit: 6000, period: 'yearly', alert_threshold: 80 },
    // weekly/biweekly (20260907070000) sem cobertura nenhuma até então —
    // budget_status calcula a janela de gasto diferente por period, vale
    // exercitar os dois.
    { workspace_id: workspaceId, category_id: categories.expense.vestuario, tag_id: null, amount_limit: 300, period: 'biweekly', alert_threshold: 80 },
    { workspace_id: workspaceId, category_id: null, tag_id: tags['Casa'], amount_limit: 150, period: 'weekly', alert_threshold: 80 },
  ];
  const { error } = await userClient.from('budgets').insert(rows);
  if (error) throw error;
  counts.budgets += rows.length;
}

async function createSubscriptions(workspaceId, categories, accounts, cardId) {
  const today = new Date();
  const rows = [
    {
      workspace_id: workspaceId,
      name: 'Netflix',
      amount: 39.9,
      account_id: null,
      credit_card_id: cardId,
      category_id: categories.expense.streaming,
      frequency: 'monthly',
      day_of_month: 10,
      start_date: isoDate(addMonths(today, -3)),
      next_due_date: isoDate(nextMonthlyOccurrence(today, 10)),
      active: true,
    },
    {
      workspace_id: workspaceId,
      name: 'Academia',
      amount: 129.9,
      account_id: accounts.checking,
      credit_card_id: null,
      category_id: categories.expense.saude,
      frequency: 'monthly',
      day_of_month: 5,
      start_date: isoDate(addMonths(today, -4)),
      next_due_date: isoDate(nextMonthlyOccurrence(today, 5)),
      active: true,
    },
    {
      workspace_id: workspaceId,
      name: 'Seguro Anual',
      amount: 850,
      account_id: accounts.checking,
      credit_card_id: null,
      category_id: categories.expense.contasFixas,
      frequency: 'yearly',
      day_of_month: null,
      start_date: isoDate(addMonths(today, -6)),
      next_due_date: isoDate(addMonths(today, 6)),
      active: true,
    },
    {
      workspace_id: workspaceId,
      name: 'Feira',
      amount: 80,
      account_id: accounts.cash,
      credit_card_id: null,
      category_id: categories.expense.alimentacao,
      frequency: 'weekly',
      day_of_month: null,
      start_date: isoDate(addMonths(today, -2)),
      next_due_date: isoDate(addDays(today, 3)),
      active: true,
    },
  ];
  const { error } = await userClient.from('subscriptions').insert(rows);
  if (error) throw error;
  counts.subscriptions += rows.length;
}

// ---------------------------------------------------------------------------
// Passo B6 — transações dos últimos meses (conta + cartão/faturas)
// ---------------------------------------------------------------------------

async function createTransactionsOverMonths(workspaceId, accounts, cardId, categories, tags) {
  const today = new Date();
  const expenseCategoryPool = [
    categories.expense.alimentacao,
    categories.expense.transporte,
    categories.expense.moradia,
    categories.expense.saude,
    categories.expense.educacao,
    categories.expense.lazer,
    categories.expense.vestuario,
    categories.expense.tecnologia,
    categories.expense.servicos,
    categories.expense.outros,
  ].filter(Boolean);
  const tagIds = Object.values(tags);

  for (let monthsAgo = 3; monthsAgo >= 0; monthsAgo--) {
    const monthDate = addMonths(today, -monthsAgo);
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();

    await insertTransaction(workspaceId, {
      amount: randomAmount(4500, 7000),
      merchant_name: 'Salário',
      date: isoDate(new Date(year, month, 5)),
      category_id: categories.income.salario,
      type: 'income',
      done: true,
      account_id: accounts.checking,
      credit_card_id: null,
    });

    if (Math.random() < 0.5) {
      const isFreelance = Math.random() < 0.5;
      await insertTransaction(workspaceId, {
        amount: randomAmount(300, 1800),
        merchant_name: isFreelance ? 'Projeto Freelance' : 'Venda Marketplace',
        date: isoDate(new Date(year, month, 15 + Math.floor(Math.random() * 10))),
        category_id: isFreelance ? categories.income.freelance : categories.income.vendas,
        type: 'income',
        done: true,
        account_id: accounts.checking,
        credit_card_id: null,
      });
    }

    // Despesas via conta bancária/carteira
    const bankExpenseCount = 8 + Math.floor(Math.random() * 5); // 8-12
    for (let i = 0; i < bankExpenseCount; i++) {
      const day = 1 + Math.floor(Math.random() * 28);
      const txDate = new Date(year, month, day);
      const isFuture = txDate > today;
      // Carteira é pra gasto miúdo do dia a dia — valores bem menores que
      // conta corrente, senão o saldo fica negativo de forma irreal.
      const useCash = Math.random() < 0.15;
      const txId = await insertTransaction(workspaceId, {
        amount: useCash ? randomAmount(15, 80) : randomAmount(30, 400),
        merchant_name: faker.company.name(),
        date: isoDate(txDate),
        category_id: pick(expenseCategoryPool),
        type: 'expense',
        done: !isFuture,
        account_id: useCash ? accounts.cash : accounts.checking,
        credit_card_id: null,
        fees: Math.random() < 0.1 ? randomAmount(1, 15) : 0,
      });
      if (tagIds.length && Math.random() < 0.3) {
        await attachTag(txId, pick(tagIds));
      }
    }

    // Despesas de cartão — linkadas a fatura de verdade
    // (get_or_create_invoice_for_card, mesma RPC que a self-heal de status
    // roda). userClient basta: a policy de insert em invoices (migration
    // 20260906030000) fechou o gap que antes obrigava service_role aqui.
    const cardExpenseCount = 5 + Math.floor(Math.random() * 4); // 5-8
    for (let i = 0; i < cardExpenseCount; i++) {
      const day = 1 + Math.floor(Math.random() * 28);
      const txDate = new Date(year, month, day);
      const amount = randomAmount(30, 600);

      const { data: invoiceId, error: invErr } = await userClient.rpc('get_or_create_invoice_for_card', {
        p_card_id: cardId,
        p_date: isoDate(txDate),
      });
      if (invErr) throw invErr;

      const txId = await insertTransaction(workspaceId, {
        amount,
        merchant_name: faker.company.name(),
        date: isoDate(txDate),
        category_id: pick(expenseCategoryPool),
        type: 'expense',
        done: txDate <= today,
        account_id: null,
        credit_card_id: cardId,
        invoice_id: invoiceId,
      });

      await adjustInvoiceTotal(invoiceId, amount);
      counts.invoicesTouched.add(invoiceId);

      if (tagIds.length && Math.random() < 0.3) {
        await attachTag(txId, pick(tagIds));
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Passo B7-B8 — parcelamento e transferência
// ---------------------------------------------------------------------------

async function createInstallmentPurchase(workspaceId, accounts, categories) {
  const firstDueDate = addMonths(new Date(), -2);
  // Série parcelada (recurrences) — mesmo caminho do formulário de transação.
  const { error } = await userClient.rpc('create_recurrence', {
    p: {
      workspace_id: workspaceId,
      kind: 'installment',
      type: 'expense',
      account_id: accounts.checking,
      category_id: categories.expense.tecnologia,
      merchant_name: 'Loja de Eletrônicos',
      notes: 'Notebook novo',
      amount: 2400,
      value_mode: 'total',
      period: 'monthly',
      start_number: 1,
      total_count: 6,
      first_date: isoDate(firstDueDate),
    },
  });
  if (error) throw error;
  counts.installments += 6;
}

// goals (20260908000000) tinha ZERO cobertura no seed até então. Cobre os 2
// modos (account/deposits), um objetivo já batido (exercita a notificação
// goal_achieved) e outro em andamento com target_date (exercita
// goal_deadline, desligada por padrão mas configurável).
async function createGoals(workspaceId, accounts) {
  const today = new Date();

  const { error: accGoalErr } = await userClient
    .from('goals')
    .insert({
      workspace_id: workspaceId,
      name: 'Reserva de Emergência',
      description: 'Cobrir uns 6 meses de despesas essenciais',
      color: '#059669',
      icon_slug: 'fa-piggy-bank',
      mode: 'account',
      account_id: accounts.investment,
      target_amount: 30000,
      motivation: 'Segurança pra imprevistos',
    })
    .select('id')
    .single();
  if (accGoalErr) throw accGoalErr;

  const { data: travelGoal, error: travelErr } = await userClient
    .from('goals')
    .insert({
      workspace_id: workspaceId,
      name: 'Viagem para a Praia',
      description: 'Férias em família no fim do ano',
      color: '#0ea5e9',
      icon_slug: 'fa-umbrella-beach',
      mode: 'deposits',
      target_amount: 5000,
      motivation: 'Descanso merecido',
      target_date: isoDate(addMonths(today, 4)),
    })
    .select('id')
    .single();
  if (travelErr) throw travelErr;

  const { data: giftGoal, error: giftErr } = await userClient
    .from('goals')
    .insert({
      workspace_id: workspaceId,
      name: 'Presente de Aniversário',
      description: 'Presente pro cônjuge',
      color: '#ec4899',
      icon_slug: 'fa-gift',
      mode: 'deposits',
      target_amount: 400,
    })
    .select('id')
    .single();
  if (giftErr) throw giftErr;

  counts.goals += 3;

  // Viagem: 3 depósitos + 1 saque, fecha em 62% do alvo (em andamento).
  // Presente: 2 depósitos somam acima do alvo (objetivo já batido).
  const depositRows = [
    { goal_id: travelGoal.id, workspace_id: workspaceId, amount: 1500, is_withdrawal: false, date: isoDate(addDays(today, -60)), notes: 'Economia do mês' },
    { goal_id: travelGoal.id, workspace_id: workspaceId, amount: 1200, is_withdrawal: false, date: isoDate(addDays(today, -30)), notes: 'Economia do mês' },
    { goal_id: travelGoal.id, workspace_id: workspaceId, amount: 600, is_withdrawal: false, date: isoDate(addDays(today, -10)), notes: 'Bônus do trabalho' },
    { goal_id: travelGoal.id, workspace_id: workspaceId, amount: 200, is_withdrawal: true, date: isoDate(addDays(today, -5)), notes: 'Precisei tirar um pouco pra uma emergência' },
    { goal_id: giftGoal.id, workspace_id: workspaceId, amount: 250, is_withdrawal: false, date: isoDate(addDays(today, -20)), notes: null },
    { goal_id: giftGoal.id, workspace_id: workspaceId, amount: 200, is_withdrawal: false, date: isoDate(addDays(today, -5)), notes: null },
  ];
  const { error: depErr } = await userClient.from('goal_deposits').insert(depositRows);
  if (depErr) throw depErr;
  counts.goalDeposits += depositRows.length;
}

async function createTransfer(workspaceId, accounts) {
  const date = addMonths(new Date(), -1);
  const { error } = await userClient.rpc('create_transfer', {
    p_workspace_id: workspaceId,
    p_origin_account_id: accounts.checking,
    p_destination_account_id: accounts.investment,
    p_amount: randomAmount(500, 1000),
    p_date: isoDate(date),
    p_description: 'Transferência para reserva',
  });
  if (error) throw error;
  counts.transfers += 1;
}

// ---------------------------------------------------------------------------
// Passo B9 — pagar/parcelar faturas (mesma lógica de "Registrar Pagamento" e
// "Parcelar Fatura" da UI — RegisterInvoicePaymentModal.vue e
// create_invoice_installment_plan)
// ---------------------------------------------------------------------------

// Regra de negócio confirmada: pagamento NUNCA muda o status da fatura — só
// total_amount. Status open/closed é 100% self-heal por data
// (get_or_create_invoice_for_card, já disparado pra cada compra em
// createTransactionsOverMonths). 'paid' não é setado por nenhum fluxo real do
// app, então o seed também não seta.
//
// Varia os cenários pra cobrir a tela de Faturas / os modais de pagamento:
// - fatura fechada mais antiga: paga parcial + parcela o restante
//   (create_invoice_installment_plan, com um "juros" leve pra aparecer na
//   revisão do parcelamento).
// - fatura fechada intermediária: quitada 100% (Pagamento de Fatura).
// - fatura fechada mais recente: paga só uma parte, sobra "Restante da
//   fatura" sem parcelar (cenário de "rolar restante" pro usuário testar).
// - fatura aberta (mês atual): recebe um adiantamento parcial
//   (Adiantamento de Fatura) sem fechar.
async function settleInvoices(workspaceId, accounts, categories, cardId) {
  const { data: card, error: cardErr } = await userClient
    .from('credit_cards')
    .select('id, default_payment_account_id')
    .eq('id', cardId)
    .single();
  if (cardErr) throw cardErr;
  const payingAccountId = card.default_payment_account_id || accounts.checking;

  const { data: invoices, error: invErr } = await userClient
    .from('invoices')
    .select('id, month, year, total_amount, due_date, status')
    .eq('credit_card_id', cardId)
    .order('year', { ascending: true })
    .order('month', { ascending: true });
  if (invErr) throw invErr;

  const closed = (invoices ?? []).filter((inv) => inv.status === 'closed' && Number(inv.total_amount) > 0);
  const open = (invoices ?? []).find((inv) => inv.status === 'open' && Number(inv.total_amount) > 0);

  // Duas pernas ligadas (mesmo padrão de RegisterInvoicePaymentModal.vue):
  // dinheiro sai da conta (expense) e credita a fatura no cartão (income,
  // credit_card_id+invoice_id) — link via transfers, não type='transfer'.
  const payInvoice = async (invoice, amount, merchantName) => {
    const date = invoice.due_date || isoDate(new Date());
    const originId = await insertTransaction(workspaceId, {
      amount,
      merchant_name: merchantName,
      date,
      category_id: categories.expense.pagamentoCartao,
      type: 'expense',
      done: true,
      account_id: payingAccountId,
      credit_card_id: null,
    });
    const cardTxId = await insertTransaction(workspaceId, {
      amount,
      merchant_name: merchantName,
      date,
      category_id: categories.income.pagamentoAntecipado,
      type: 'income',
      done: true,
      account_id: null,
      credit_card_id: cardId,
      invoice_id: invoice.id,
    });
    const { error: linkErr } = await userClient.from('transfers').insert({
      workspace_id: workspaceId,
      origin_transaction_id: originId,
      destination_transaction_id: cardTxId,
      description: merchantName,
    });
    if (linkErr) throw linkErr;
    await adjustInvoiceTotal(invoice.id, -amount);
  };

  for (let i = 0; i < closed.length; i++) {
    const invoice = closed[i];
    const total = Number(invoice.total_amount);

    if (i === 0) {
      // Mais antiga — paga 40% e parcela o restante em 3x com juros leve.
      const paidNow = Math.round(total * 0.4 * 100) / 100;
      await payInvoice(invoice, paidNow, 'Pagamento de Fatura');
      counts.invoicesAdvanced += 1;

      const remaining = Math.round((total - paidNow) * 100) / 100;
      if (remaining > 0.01) {
        const installmentAmount = Math.round(((remaining / 3) * 1.05) * 100) / 100; // ~5% de juros
        const { error: planErr } = await userClient.rpc('create_invoice_installment_plan', {
          p_workspace_id: workspaceId,
          p_credit_card_id: cardId,
          p_invoice_id: invoice.id,
          p_down_payment_account_id: null,
          p_down_payment_amount: 0,
          p_installment_amount: installmentAmount,
          p_installments_count: 3,
          p_first_installment_date: isoDate(new Date()),
          p_notes: null,
        });
        if (planErr) throw planErr;
        counts.installmentPlans += 1;
      }
    } else if (i === closed.length - 1 && closed.length > 1) {
      // Mais recente fechada — paga só uma parte, deixa restante em aberto.
      const paidNow = Math.round(total * 0.6 * 100) / 100;
      await payInvoice(invoice, paidNow, 'Pagamento de Fatura');
      counts.invoicesAdvanced += 1;
    } else {
      // Intermediárias — quitadas 100%.
      await payInvoice(invoice, total, 'Pagamento de Fatura');
      counts.invoicesPaid += 1;
    }
  }

  if (open) {
    const advance = Math.round(Number(open.total_amount) * 0.3 * 100) / 100;
    if (advance > 0.01) {
      await payInvoice(open, advance, 'Adiantamento de Fatura');
      counts.invoicesAdvanced += 1;
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Passo — Estoque (despensa/casa). EANs reais do OpenFoodFacts (produtos que
// existem de verdade na API), pra dar pra testar "Buscar EAN" no ItemModal
// com um valor conhecido depois do reset.
// ---------------------------------------------------------------------------

async function createEstoqueLocations(workspaceId) {
  const names = ['Geladeira', 'Despensa'];
  const { data, error } = await userClient
    .from('estoque_locations')
    .insert(names.map((name) => ({ workspace_id: workspaceId, name })))
    .select('id, name');
  if (error) throw error;
  counts.estoqueLocations += data.length;
  return Object.fromEntries(data.map((l) => [l.name, l.id]));
}

async function fetchEstoqueCategories() {
  const { data, error } = await userClient.from('categories').select('id, name').eq('type', 'estoque').is('workspace_id', null);
  if (error) throw error;
  return Object.fromEntries(data.map((c) => [c.name, c.id]));
}

async function createEstoqueBrands(workspaceId) {
  const names = ['Ferrero', 'Nestlé', 'União', 'Coca-Cola', 'Ypê'];
  const { data, error } = await userClient
    .from('estoque_brands')
    .insert(names.map((name) => ({ workspace_id: workspaceId, name })))
    .select('id, name');
  if (error) throw error;
  counts.estoqueBrands += data.length;
  return Object.fromEntries(data.map((b) => [b.name, b.id]));
}

async function createEstoqueItems(workspaceId, locations, estoqueCategories, estoqueBrands) {
  const inDays = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };

  // Cobre os cenários visuais do módulo: normal, estoque baixo (Leite
  // Condensado, min_quantity 2 > saldo 1), vencendo em breve (Coca-Cola, 5
  // dias), vencido (Leite Condensado, -10 dias) e sem validade (Detergente —
  // mesmo exemplo já citado no comentário da migration de estoque_lotes).
  const specs = [
    {
      name: 'Nutella', brand: 'Ferrero', ean: '3017620422003', unit: 'g',
      category: 'Alimentos', location: 'Despensa',
      min_quantity: 0, initial_quantity: 400, expiration_date: inDays(120),
    },
    {
      name: 'Leite Condensado Moça', brand: 'Nestlé', ean: '7891000100103', unit: 'un',
      category: 'Alimentos', location: 'Despensa',
      min_quantity: 2, initial_quantity: 1, expiration_date: inDays(-10),
    },
    {
      name: 'Açúcar União Refinado', brand: 'União', ean: '7891910000197', unit: 'kg',
      category: 'Alimentos', location: 'Despensa',
      min_quantity: 1, initial_quantity: 2, expiration_date: inDays(200),
    },
    {
      name: 'Coca-Cola', brand: 'Coca-Cola', ean: '5449000000996', unit: 'ml',
      category: 'Bebidas', location: 'Geladeira',
      min_quantity: 0, initial_quantity: 330, expiration_date: inDays(5),
    },
    {
      name: 'Detergente', brand: 'Ypê', ean: null, unit: 'un',
      category: 'Limpeza', location: null,
      min_quantity: 1, initial_quantity: 3, expiration_date: null,
    },
  ];

  for (const spec of specs) {
    const { error } = await userClient.rpc('upsert_estoque_item_with_lote', {
      p_item_id: null,
      p_workspace_id: workspaceId,
      p_name: spec.name,
      p_brand_id: spec.brand ? estoqueBrands[spec.brand] : null,
      p_ean: spec.ean,
      p_unit: spec.unit,
      p_category_id: estoqueCategories[spec.category] || null,
      p_product_catalog_id: null,
      p_source: 'manual',
      p_min_quantity: spec.min_quantity,
      p_notes: null,
      p_image_path: null,
      p_initial_quantity: spec.initial_quantity,
      p_expiration_date: spec.expiration_date,
      p_location_id: spec.location ? locations[spec.location] : null,
    });
    if (error) throw error;
    counts.estoqueItems += 1;
  }
}

async function main() {
  console.log('Verificando/criando usuário de teste...');
  const { userId, workspace } = await ensureTestUser();
  console.log(`Workspace: ${workspace.name} (${workspace.id})`);

  const categories = await fetchCategories();
  const institutions = await fetchInstitutions();

  console.log('Criando contas...');
  const accounts = await createAccounts(workspace.id, institutions, categories);

  console.log('Criando cartão de crédito...');
  const cardId = await createCreditCard(workspace.id, institutions, accounts.checking);

  console.log('Criando tags...');
  const tags = await createTags(workspace.id);

  console.log('Criando orçamentos...');
  await createBudgets(workspace.id, categories, tags);

  console.log('Criando assinaturas...');
  await createSubscriptions(workspace.id, categories, accounts, cardId);

  console.log('Gerando transações dos últimos meses...');
  await createTransactionsOverMonths(workspace.id, accounts, cardId, categories, tags);

  console.log('Criando compra parcelada...');
  await createInstallmentPurchase(workspace.id, accounts, categories);

  console.log('Criando objetivos...');
  await createGoals(workspace.id, accounts);

  console.log('Criando transferência...');
  await createTransfer(workspace.id, accounts);

  console.log('Pagando/parcelando faturas...');
  await settleInvoices(workspace.id, accounts, categories, cardId);

  console.log('Criando itens de estoque...');
  const estoqueLocations = await createEstoqueLocations(workspace.id);
  const estoqueCategories = await fetchEstoqueCategories();
  const estoqueBrands = await createEstoqueBrands(workspace.id);
  await createEstoqueItems(workspace.id, estoqueLocations, estoqueCategories, estoqueBrands);

  await seedFeatures(
    {
      userClient, adminClient, counts, userId, workspaceId: workspace.id, accounts, cardId, categories, tags,
      supabaseUrl: SUPABASE_URL, serviceRoleKey: SERVICE_ROLE_KEY,
    },
    { memberPassword: TEST_PASSWORD },
  );

  console.log('\n✔ Seed concluído!\n');
  console.log(`Login:     ${TEST_EMAIL}`);
  console.log(`Senha:     ${TEST_PASSWORD}`);
  console.log(`Membro:    ${MEMBER_EMAIL} (Visualizador, mesma senha)`);
  console.log(`Workspace: ${workspace.name} (${workspace.id})`);
  console.log('Dados criados:');
  console.log(`  Contas: ${counts.accounts}`);
  console.log(`  Cartões: ${counts.creditCards}`);
  console.log(`  Tags: ${counts.tags}`);
  console.log(`  Orçamentos: ${counts.budgets}`);
  console.log(`  Assinaturas: ${counts.subscriptions}`);
  console.log(`  Transações: ${counts.transactions}`);
  console.log(`  Parcelas (compra parcelada): ${counts.installments}`);
  console.log(`  Transferências: ${counts.transfers}`);
  console.log(`  Faturas com dado: ${counts.invoicesTouched.size}`);
  console.log(`  Faturas quitadas: ${counts.invoicesPaid}`);
  console.log(`  Faturas com pagamento parcial/adiantamento: ${counts.invoicesAdvanced}`);
  console.log(`  Parcelamentos de fatura: ${counts.installmentPlans}`);
  console.log(`  Localizações de estoque: ${counts.estoqueLocations}`);
  console.log(`  Marcas de estoque: ${counts.estoqueBrands}`);
  console.log(`  Itens de estoque: ${counts.estoqueItems}`);
  console.log(`  Objetivos: ${counts.goals}`);
  console.log(`  Depósitos/saques de objetivo: ${counts.goalDeposits}`);
  console.log(`  Membros extras: ${counts.members}`);
  console.log(`  Chaves Pix: ${counts.pixKeys}`);
  console.log(`  Regras de categorização: ${counts.rules}`);
  console.log(`  Séries fixas: ${counts.recurrences}`);
  console.log(`  A pagar: ${counts.payables} (pagamentos: ${counts.payablePayments})`);
  console.log(`  A receber: ${counts.receivables}`);
  console.log(`  Agendas extras: ${counts.calendars} / eventos: ${counts.events}`);
  console.log(`  Receitas: ${counts.recipes}`);
  console.log(`  Listas de compras: ${counts.shoppingLists}`);
  console.log(`  Memórias do Cato: ${counts.memories}`);
  console.log(`  Relatórios de gastos fixos: ${counts.fixedReports}`);
  console.log(`  Insights: ${counts.insights}`);
  console.log(`  Notificações: ${counts.notifications}`);
  console.log(`  Avisos de banco: ${counts.bankNotifications}`);
}

main().catch((err) => {
  console.error('\n✖ Erro ao popular dados de teste:', err.message || err);
  process.exit(1);
});
