// Open Finance (Pluggy) — peças compartilhadas por pluggy-sync (botão
// "Buscar agora") e pluggy-webhook (eventos da Pluggy).
//
// Regra da v2: nada do banco vira lançamento sozinho. Tudo vai pra
// bank_feed_entries (registro intermediário) e a pessoa decide em
// Lançamentos › A conferir. Ver migration 20260928020000_open_finance_inbox.

// deno-lint-ignore-file no-explicit-any

export const PLUGGY_API = 'https://api.pluggy.ai';

export interface PluggyCredentials {
  client_id: string;
  client_secret: string;
}

export async function pluggyApiKey(creds: PluggyCredentials): Promise<string> {
  const res = await fetch(`${PLUGGY_API}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: creds.client_id, clientSecret: creds.client_secret }),
  });
  if (!res.ok) throw new PluggyError('Não foi possível autenticar na Pluggy', res.status);
  const { apiKey } = await res.json();
  return apiKey;
}

export class PluggyError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function pluggyGet(path: string, apiKey: string): Promise<any> {
  const res = await fetch(`${PLUGGY_API}${path}`, { headers: { 'X-API-KEY': apiKey } });
  if (!res.ok) throw new PluggyError(`Pluggy respondeu ${res.status} em ${path.split('?')[0]}`, res.status);
  return res.json();
}

export const fetchItem = (itemId: string, apiKey: string) =>
  pluggyGet(`/items/${encodeURIComponent(itemId)}`, apiKey);

// Pede à Pluggy que vá ao banco agora (PATCH /items/{id}). Assíncrono: o que
// vier de novo chega depois pelos eventos transactions/* do pluggy-webhook.
// A Pluggy recusa quando o item já está atualizando ou foi atualizado há
// pouco — isso não é erro pra quem clicou, só não pediu de novo.
export async function requestItemUpdate(itemId: string, apiKey: string): Promise<boolean> {
  try {
    const res = await fetch(`${PLUGGY_API}/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!res.ok) console.warn(`pluggy: atualização do item recusada (${res.status})`);
    return res.ok;
  } catch (err) {
    console.warn('pluggy: falha ao pedir atualização do item', err);
    return false;
  }
}

export async function fetchAccounts(itemId: string, apiKey: string): Promise<any[]> {
  const body = await pluggyGet(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey);
  return body.results ?? [];
}

// GET /v2/transactions, paginado por cursor: `next` já é a querystring
// completa da próxima página (não um token solto).
export async function fetchTransactions(
  apiKey: string,
  filter: { accountId: string; dateFrom?: string; createdAtFrom?: string; ids?: string[] },
): Promise<any[]> {
  const params = new URLSearchParams({ accountId: filter.accountId });
  if (filter.ids?.length) params.set('ids', filter.ids.join(','));
  else if (filter.createdAtFrom) params.set('createdAtFrom', filter.createdAtFrom);
  else if (filter.dateFrom) params.set('dateFrom', filter.dateFrom);

  const all: any[] = [];
  let query: string | null = `?${params.toString()}`;
  let pages = 0;
  while (query && pages < 50) {
    const body: { results?: any[]; next?: string | null } = await pluggyGet(`/v2/transactions${query}`, apiKey);
    all.push(...(body.results ?? []));
    query = body.next ?? null;
    pages++;
  }
  return all;
}

// ─── Mapeamento (puro, testável) ────────────────────────────────────────────

export type AccountKind = 'bank' | 'credit';

export const accountKindOf = (pluggyAccount: any): AccountKind =>
  pluggyAccount?.type === 'CREDIT' ? 'credit' : 'bank';

export function mapAccountSnapshot(pluggyAccount: any) {
  const credit = pluggyAccount.creditData ?? {};
  return {
    kind: accountKindOf(pluggyAccount),
    name: pluggyAccount.marketingName ?? pluggyAccount.name ?? null,
    number: pluggyAccount.number ? String(pluggyAccount.number) : null,
    subtype: pluggyAccount.subtype ?? null,
    balance: numOrNull(pluggyAccount.balance),
    credit_limit: numOrNull(credit.creditLimit),
    available_credit_limit: numOrNull(credit.availableCreditLimit),
    balance_close_date: dateOnly(credit.balanceCloseDate),
    balance_due_date: dateOnly(credit.balanceDueDate),
    last_seen_at: new Date().toISOString(),
  };
}

// Sentido do dinheiro. Conta bancária: DEBIT = saída, CREDIT = entrada
// (sem type, vale o sinal). Cartão: quem manda é o SINAL do amount — compra
// vem negativa (confirmado na API real; o `type` do cartão não segue a
// convenção de conta). amount >= 0 no cartão = pagamento/estorno (entrada).
export function directionOf(tx: any, kind: AccountKind): 'in' | 'out' {
  const amount = Number(tx.amount ?? 0);
  if (kind === 'credit') return amount < 0 ? 'out' : 'in';
  if (tx.type === 'CREDIT') return 'in';
  if (tx.type === 'DEBIT') return 'out';
  return amount >= 0 ? 'in' : 'out';
}

export function mapTransaction(tx: any, kind: AccountKind) {
  const meta = tx.creditCardMetadata ?? {};
  const merchant = tx.merchant?.name ?? tx.merchant?.businessName ?? null;
  return {
    pluggy_transaction_id: String(tx.id),
    date: tx.date,
    amount: Math.round(Math.abs(Number(tx.amount ?? 0)) * 100) / 100,
    direction: directionOf(tx, kind),
    description: tx.description ?? tx.descriptionRaw ?? null,
    merchant_name: merchant ? titleCase(merchant) : null,
    bank_category: tx.category ?? null,
    bank_status: tx.status === 'PENDING' ? 'PENDING' : 'POSTED',
    installment_number: intOrNull(meta.installmentNumber),
    installment_total: intOrNull(meta.totalInstallments),
    installment_total_amount: meta.totalAmount != null ? Math.round(Math.abs(Number(meta.totalAmount)) * 100) / 100 : null,
    purchase_date: dateOnly(meta.purchaseDate),
    pluggy_bill_id: meta.billId ?? null,
    raw: tx,
  };
}

// Mudou algo que importa num lançamento já decidido?
export function bankChanged(prev: { amount: number | string; date: string }, next: { amount: number; date: string }): boolean {
  return Number(prev.amount) !== Number(next.amount)
    || new Date(prev.date).getTime() !== new Date(next.date).getTime();
}

// Entrada a conferir/ignorada: algo do banco mudou desde a última gravação?
// Sem isso o "Buscar agora" reescrevia cada linha do histórico a cada clique.
const FEED_FIELDS = [
  'direction', 'description', 'merchant_name', 'bank_category', 'bank_status',
  'installment_number', 'installment_total', 'installment_total_amount', 'purchase_date', 'pluggy_bill_id',
] as const;
const sameValue = (a: unknown, b: unknown) => {
  if (a == null || b == null) return a == null && b == null;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  return a === b;
};
export function feedEntryDiffers(prev: any, next: ReturnType<typeof mapTransaction>): boolean {
  if (bankChanged(prev, next)) return true;
  if (FEED_FIELDS.some((f) => !sameValue(prev[f], next[f]))) return true;
  const prevUpdated = prev.raw?.updatedAt ?? null;
  const nextUpdated = next.raw?.updatedAt ?? null;
  return prevUpdated !== nextUpdated;
}

function numOrNull(v: unknown): number | null {
  const n = Number(v);
  return v === null || v === undefined || !Number.isFinite(n) ? null : n;
}
function intOrNull(v: unknown): number | null {
  const n = Number(v);
  return v === null || v === undefined || !Number.isInteger(n) ? null : n;
}
function dateOnly(v: unknown): string | null {
  return typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : null;
}
function titleCase(s: string): string {
  const t = s.trim();
  // Só mexe no que vem todo em maiúsculas ("PAO DE ACUCAR" → "Pao De Acucar").
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

// ─── Gravação ───────────────────────────────────────────────────────────────

// Busca entradas por pluggy_transaction_id em lotes: com centenas de ids o
// filtro `in.(...)` estourava o tamanho da URL (erro http2 "stream error"
// na primeira sincronização de uma conta com muito histórico).
const ID_CHUNK = 100;
export function chunk<T>(list: T[], size = ID_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function selectByPluggyIds(supabase: any, columns: string, ids: string[]): Promise<any[]> {
  const rows: any[] = [];
  for (const part of chunk(ids)) {
    const { data, error } = await supabase.from('bank_feed_entries').select(columns).in('pluggy_transaction_id', part);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
  }
  return rows;
}

export interface ItemRow {
  id: string;
  workspace_id: string;
  pluggy_item_id: string;
}

// Atualiza o snapshot das contas do item (saldo, limite) e devolve as linhas
// de pluggy_accounts por pluggy_account_id. Conta nova entra desligada
// (enabled = false): a pessoa escolhe o vínculo e liga em Open Finance.
export async function refreshItemAccounts(supabase: any, item: ItemRow, apiKey: string): Promise<Map<string, any>> {
  const accounts = await fetchAccounts(item.pluggy_item_id, apiKey);
  for (const acc of accounts) {
    const { error } = await supabase.from('pluggy_accounts').upsert({
      workspace_id: item.workspace_id,
      pluggy_item_id: item.id,
      pluggy_account_id: String(acc.id),
      ...mapAccountSnapshot(acc),
    }, { onConflict: 'pluggy_account_id' });
    if (error) throw new Error(`Falha ao salvar conta do banco: ${error.message}`);
  }
  const { data, error } = await supabase.from('pluggy_accounts').select('*').eq('pluggy_item_id', item.id);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((r: any) => [r.pluggy_account_id, r]));
}

export interface IngestResult {
  inserted: number;
  updated: number;
  changed: number;
  skipped: number;
}

// Grava transações do banco no registro intermediário.
// - nova: entra "a conferir" (se a data for >= import_from);
// - já existe e ainda a conferir/ignorada: atualiza os dados do banco;
// - já decidida (importada/vinculada) e o banco mudou valor/data: marca
//   bank_change = 'updated' pra revisão, sem mexer no lançamento.
export async function ingestTransactions(supabase: any, accountRow: any, txs: any[]): Promise<IngestResult> {
  const result: IngestResult = { inserted: 0, updated: 0, changed: 0, skipped: 0 };
  if (!accountRow.enabled || txs.length === 0) {
    result.skipped = txs.length;
    return result;
  }
  const importFrom = accountRow.import_from ? new Date(`${accountRow.import_from}T00:00:00-03:00`).getTime() : null;
  const mapped = txs
    .map((tx) => mapTransaction(tx, accountRow.kind))
    .filter((m) => {
      const keep = m.amount > 0 && (importFrom === null || new Date(m.date).getTime() >= importFrom);
      if (!keep) result.skipped++;
      return keep;
    });
  if (mapped.length === 0) return result;

  const ids = mapped.map((m) => m.pluggy_transaction_id);
  const existing = await selectByPluggyIds(
    supabase,
    `id, pluggy_transaction_id, status, amount, date, raw, ${FEED_FIELDS.join(', ')}`,
    ids,
  );
  const byId = new Map(existing.map((e: any) => [e.pluggy_transaction_id, e]));

  const touched: string[] = [];

  // Novas: em lote. ignoreDuplicates cobre a corrida com outro
  // processamento do mesmo evento (a linha já existe → não volta no select).
  const fresh = mapped
    .filter((m) => !byId.has(m.pluggy_transaction_id))
    .map((m) => ({ workspace_id: accountRow.workspace_id, pluggy_account_row_id: accountRow.id, ...m }));
  for (const part of chunk(fresh)) {
    const { data: rows, error: insErr } = await supabase
      .from('bank_feed_entries')
      .upsert(part, { onConflict: 'pluggy_transaction_id', ignoreDuplicates: true })
      .select('id');
    if (insErr) throw new Error(insErr.message);
    for (const r of rows ?? []) touched.push(r.id);
    result.inserted += rows?.length ?? 0;
  }

  // A conferir/ignoradas: só o que o banco mudou, gravado em lote (antes era
  // um UPDATE por linha do histórico inteiro a cada "Buscar agora" — passava
  // do limite de 150 s da função).
  const now = new Date().toISOString();
  const refreshed: any[] = [];
  for (const m of mapped) {
    const prev: any = byId.get(m.pluggy_transaction_id);
    if (!prev) continue;

    if (prev.status === 'pending' || prev.status === 'ignored') {
      if (!feedEntryDiffers(prev, m)) continue;
      refreshed.push({ workspace_id: accountRow.workspace_id, pluggy_account_row_id: accountRow.id, ...m, updated_at: now });
      if (prev.status === 'pending') touched.push(prev.id);
    } else if (bankChanged(prev, m)) {
      await supabase.from('bank_feed_entries').update({
        ...m,
        previous_raw: prev.raw,
        bank_change: 'updated',
        bank_change_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', prev.id);
      result.changed++;
    }
  }
  for (const part of chunk(refreshed)) {
    const { error: updErr } = await supabase
      .from('bank_feed_entries')
      .upsert(part, { onConflict: 'pluggy_transaction_id' });
    if (updErr) throw new Error(updErr.message);
    result.updated += part.length;
  }

  if (touched.length) {
    const { error: sugErr } = await supabase.rpc('refresh_bank_feed_suggestions', {
      p_workspace_id: accountRow.workspace_id,
      p_ids: touched,
    });
    if (sugErr) console.error('Falha ao sugerir categoria/duplicado:', sugErr.message);
  }
  return result;
}

// O banco apagou transações (ex.: compra pendente que virou lançada ganha
// id novo). A conferir/ignorada: some. Já decidida: marca pra revisão.
export async function markDeleted(supabase: any, pluggyTransactionIds: string[]): Promise<{ removed: number; flagged: number }> {
  if (!pluggyTransactionIds.length) return { removed: 0, flagged: 0 };
  const data = await selectByPluggyIds(supabase, 'id, status', pluggyTransactionIds);
  let removed = 0;
  let flagged = 0;
  for (const e of data) {
    if (e.status === 'pending' || e.status === 'ignored') {
      await supabase.from('bank_feed_entries').delete().eq('id', e.id);
      removed++;
    } else {
      await supabase.from('bank_feed_entries').update({
        bank_change: 'deleted',
        bank_change_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', e.id);
      flagged++;
    }
  }
  return { removed, flagged };
}

// Busca no banco e grava tudo das contas ligadas de um item. Usado por
// "Buscar agora" e pelo item/updated sem transações específicas.
export async function syncItemToFeed(supabase: any, item: ItemRow, apiKey: string): Promise<IngestResult & { accounts: number }> {
  const accounts = await refreshItemAccounts(supabase, item, apiKey);
  const total: IngestResult & { accounts: number } = { inserted: 0, updated: 0, changed: 0, skipped: 0, accounts: accounts.size };
  for (const acc of accounts.values()) {
    if (!acc.enabled) continue;
    const txs = await fetchTransactions(apiKey, { accountId: acc.pluggy_account_id, dateFrom: acc.import_from ?? undefined });
    const r = await ingestTransactions(supabase, acc, txs);
    total.inserted += r.inserted;
    total.updated += r.updated;
    total.changed += r.changed;
    total.skipped += r.skipped;
  }
  return total;
}
