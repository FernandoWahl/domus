-- Open Finance v2: nada do banco vira lançamento sozinho.
--
-- Webhook (pluggy-webhook) e "Buscar agora" (pluggy-sync) só gravam em
-- bank_feed_entries — o registro intermediário. A pessoa decide em
-- Lançamentos › A conferir: importar como lançamento novo (conta, categoria,
-- tags), vincular a um lançamento que já existe, ou ignorar.
--
-- - pluggy_accounts: contas/cartões que o banco devolveu em cada conexão,
--   com o vínculo pra conta/cartão do Domus, "receber" (enabled) e
--   "importar a partir de" (import_from). Conta com enabled = false não
--   gera nada em A conferir.
-- - bank_feed_entries: uma linha por transação do banco. Sugestões
--   (categoria/tags por regra, possível duplicado) são calculadas aqui no
--   banco por refresh_bank_feed_suggestions. Se o banco muda/apaga algo já
--   decidido, o lançamento não muda sozinho: bank_change marca pra revisão.
-- - pluggy_webhook_events: log dos eventos recebidos; event_id único evita
--   processar o mesmo evento duas vezes (a Pluggy reenvia em falha).
-- - pluggy_credentials ganha o webhook registrado na Pluggy e o hash do
--   token secreto que a Pluggy manda de volta no header.
--
-- Nada automático nesta versão: toda entrada passa pela decisão.

-- ─── Contas do banco ─────────────────────────────────────────────────────────

create table public.pluggy_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  pluggy_item_id uuid not null references public.pluggy_items(id) on delete cascade,
  pluggy_account_id text not null unique,
  kind text not null check (kind in ('bank', 'credit')),
  name text,
  number text,
  subtype text,
  balance numeric(14,2),
  credit_limit numeric(14,2),
  available_credit_limit numeric(14,2),
  balance_close_date date,
  balance_due_date date,
  account_id uuid references public.accounts(id) on delete set null,
  credit_card_id uuid references public.credit_cards(id) on delete set null,
  enabled boolean not null default false,
  import_from date,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint pluggy_accounts_link_kind check (
    (kind = 'bank' and credit_card_id is null) or (kind = 'credit' and account_id is null)
  )
);
create index idx_pluggy_accounts_workspace on public.pluggy_accounts (workspace_id);
create index idx_pluggy_accounts_item on public.pluggy_accounts (pluggy_item_id);

-- Vínculo só com conta/cartão do mesmo espaço (a policy de update deixa o
-- membro mexer nas colunas de config; isto fecha o furo de apontar pra
-- conta de outro espaço).
create or replace function public.validate_pluggy_account_link()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if NEW.account_id is not null and not exists (
    select 1 from accounts a where a.id = NEW.account_id and a.workspace_id = NEW.workspace_id
  ) then
    raise exception 'Conta não encontrada neste espaço';
  end if;
  if NEW.credit_card_id is not null and not exists (
    select 1 from credit_cards c where c.id = NEW.credit_card_id and c.workspace_id = NEW.workspace_id
  ) then
    raise exception 'Cartão não encontrado neste espaço';
  end if;
  return NEW;
end;
$$;

create trigger trg_validate_pluggy_account_link
  before insert or update of account_id, credit_card_id, workspace_id on public.pluggy_accounts
  for each row execute function public.validate_pluggy_account_link();

alter table public.pluggy_accounts enable row level security;
create policy "pluggy_accounts_member_select" on public.pluggy_accounts for select
  using (public.is_workspace_member(workspace_id));
create policy "pluggy_accounts_member_update" on public.pluggy_accounts for update
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
revoke all on public.pluggy_accounts from public, anon, authenticated;
grant select on public.pluggy_accounts to authenticated;
grant update (account_id, credit_card_id, enabled, import_from) on public.pluggy_accounts to authenticated;
grant all on public.pluggy_accounts to service_role;

-- ─── Registro intermediário ──────────────────────────────────────────────────

create table public.bank_feed_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  pluggy_account_row_id uuid not null references public.pluggy_accounts(id) on delete cascade,
  pluggy_transaction_id text not null unique,
  date timestamptz not null,
  amount numeric(14,2) not null check (amount >= 0),
  direction text not null check (direction in ('in', 'out')),
  description text,
  merchant_name text,
  bank_category text,
  bank_status text check (bank_status in ('PENDING', 'POSTED')),
  installment_number integer,
  installment_total integer,
  pluggy_bill_id text,
  raw jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'imported', 'linked', 'ignored')),
  -- O banco mudou/apagou depois da decisão: fica marcado até a pessoa revisar.
  bank_change text check (bank_change in ('updated', 'deleted')),
  bank_change_at timestamptz,
  previous_raw jsonb,
  suggested_category_id uuid references public.categories(id) on delete set null,
  suggested_tag_ids uuid[] not null default '{}',
  suggested_rule_id uuid references public.categorization_rules(id) on delete set null,
  suggested_match_id uuid references public.transactions(id) on delete set null,
  transaction_id uuid references public.transactions(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_bank_feed_workspace_status on public.bank_feed_entries (workspace_id, status, date desc);
create index idx_bank_feed_account on public.bank_feed_entries (pluggy_account_row_id);
create index idx_bank_feed_changed on public.bank_feed_entries (workspace_id) where bank_change is not null;

-- Leitura pelos membros; toda escrita passa pelas funções abaixo (ou pelo
-- service_role das edge functions).
alter table public.bank_feed_entries enable row level security;
create policy "bank_feed_member_select" on public.bank_feed_entries for select
  using (public.is_workspace_member(workspace_id));
revoke all on public.bank_feed_entries from public, anon, authenticated;
grant select on public.bank_feed_entries to authenticated;
grant all on public.bank_feed_entries to service_role;

-- ─── Log do webhook ──────────────────────────────────────────────────────────

create table public.pluggy_webhook_events (
  event_id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  event text not null,
  pluggy_item_id text,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);
create index idx_pluggy_webhook_events_user on public.pluggy_webhook_events (user_id, received_at desc);

alter table public.pluggy_webhook_events enable row level security;
revoke all on public.pluggy_webhook_events from public, anon, authenticated;
grant all on public.pluggy_webhook_events to service_role;

-- ─── Credenciais: webhook ───────────────────────────────────────────────────

alter table public.pluggy_credentials
  add column webhook_id text,
  add column webhook_token_hash text,
  add column webhook_error text;
create unique index pluggy_credentials_webhook_token_hash_key
  on public.pluggy_credentials (webhook_token_hash) where webhook_token_hash is not null;

-- Status do webhook pra tela (último evento do próprio usuário), sem expor payload.
create or replace function public.get_pluggy_webhook_status()
returns table (webhook_registered boolean, webhook_error text, last_event text, last_event_at timestamptz, last_error text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select
    c.webhook_id is not null,
    c.webhook_error,
    e.event,
    e.received_at,
    e.error
  from pluggy_credentials c
  left join lateral (
    select ev.event, ev.received_at, ev.error from pluggy_webhook_events ev
    where ev.user_id = c.user_id order by ev.received_at desc limit 1
  ) e on true
  where c.user_id = auth.uid();
$$;
revoke all on function public.get_pluggy_webhook_status() from public, anon;
grant execute on function public.get_pluggy_webhook_status() to authenticated;

-- ─── Sugestões ───────────────────────────────────────────────────────────────

-- Recalcula categoria/tags (regras) e possível duplicado das entradas
-- pendentes informadas (ou de todas as pendentes do espaço, se p_ids nulo).
-- Duplicado: lançamento do Domus no conta/cartão vinculado, mesmo valor e
-- sentido, até 3 dias de diferença, ainda sem id do banco e que não esteja
-- sugerido pra outra entrada pendente.
create or replace function public.refresh_bank_feed_suggestions(p_workspace_id uuid, p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e record;
  m record;
  v_type text;
  v_match uuid;
  v_count integer := 0;
begin
  if auth.uid() is not null and not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;

  for e in
    select b.*, pa.account_id as link_account_id, pa.credit_card_id as link_card_id
    from bank_feed_entries b
    join pluggy_accounts pa on pa.id = b.pluggy_account_row_id
    where b.workspace_id = p_workspace_id
      and b.status = 'pending'
      and (p_ids is null or b.id = any(p_ids))
  loop
    v_type := case when e.direction = 'in' then 'income' else 'expense' end;

    select * into m from public.match_categorization_rule(
      p_workspace_id, coalesce(e.merchant_name, e.description), e.amount, v_type,
      e.link_account_id, e.link_card_id
    );

    v_match := null;
    if e.link_account_id is not null or e.link_card_id is not null then
      select t.id into v_match
      from transactions t
      where t.workspace_id = p_workspace_id
        -- Sem id do banco, ou com id de algo que o banco apagou (compra
        -- pendente que voltou como lançada com id novo).
        and (
          t.pluggy_transaction_id is null
          or exists (
            select 1 from bank_feed_entries d
            where d.pluggy_transaction_id = t.pluggy_transaction_id and d.bank_change = 'deleted'
          )
        )
        and t.type = v_type
        and t.amount = e.amount
        and (
          (e.link_account_id is not null and t.account_id = e.link_account_id)
          or (e.link_card_id is not null and t.credit_card_id = e.link_card_id)
        )
        and t.date between e.date - interval '3 days' and e.date + interval '3 days'
        and not exists (
          select 1 from bank_feed_entries o
          where o.suggested_match_id = t.id and o.status = 'pending' and o.id <> e.id
        )
      order by abs(extract(epoch from (t.date - e.date)))
      limit 1;
    end if;

    update bank_feed_entries set
      suggested_rule_id = m.rule_id,
      suggested_category_id = m.category_id,
      suggested_tag_ids = coalesce(m.tag_ids, '{}'),
      suggested_match_id = v_match,
      updated_at = now()
    where id = e.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke all on function public.refresh_bank_feed_suggestions(uuid, uuid[]) from public, anon;
grant execute on function public.refresh_bank_feed_suggestions(uuid, uuid[]) to authenticated, service_role;

-- ─── Decisão ─────────────────────────────────────────────────────────────────

-- Importa uma entrada como lançamento novo. p_data (todos opcionais, cai
-- pra sugestão/vínculo): type ('income'|'expense'), merchant_name, date,
-- amount, account_id | credit_card_id, category_id, tag_ids, notes.
create or replace function public.bank_feed_import(p_entry_id uuid, p_data jsonb default '{}'::jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e record;
  v_type text;
  v_account uuid;
  v_card uuid;
  v_category uuid;
  v_tags uuid[];
  v_amount numeric(14,2);
  v_date timestamptz;
  v_invoice uuid;
  v_tx uuid;
  v_category_source text;
begin
  select b.*, pa.account_id as link_account_id, pa.credit_card_id as link_card_id
    into e
  from bank_feed_entries b
  join pluggy_accounts pa on pa.id = b.pluggy_account_row_id
  where b.id = p_entry_id
  for update of b;

  if e.id is null or not public.is_workspace_member(e.workspace_id) then
    raise exception 'Lançamento do banco não encontrado';
  end if;
  if e.status <> 'pending' then
    raise exception 'Esse lançamento já foi decidido';
  end if;

  v_type := coalesce(p_data->>'type', case when e.direction = 'in' then 'income' else 'expense' end);
  if v_type not in ('income', 'expense') then
    raise exception 'Tipo inválido';
  end if;

  if p_data ? 'account_id' or p_data ? 'credit_card_id' then
    v_account := nullif(p_data->>'account_id', '')::uuid;
    v_card := nullif(p_data->>'credit_card_id', '')::uuid;
  else
    v_account := e.link_account_id;
    v_card := e.link_card_id;
  end if;
  if (v_account is null) = (v_card is null) then
    raise exception 'Escolha uma conta ou um cartão';
  end if;
  if v_account is not null and not exists (select 1 from accounts where id = v_account and workspace_id = e.workspace_id) then
    raise exception 'Conta não encontrada';
  end if;
  if v_card is not null and not exists (select 1 from credit_cards where id = v_card and workspace_id = e.workspace_id) then
    raise exception 'Cartão não encontrado';
  end if;

  v_category := case when p_data ? 'category_id' then nullif(p_data->>'category_id', '')::uuid else e.suggested_category_id end;
  if v_category is not null and not exists (
    select 1 from categories c where c.id = v_category and (c.workspace_id = e.workspace_id or c.workspace_id is null)
  ) then
    raise exception 'Categoria não encontrada';
  end if;
  v_category_source := case
    when v_category is null then null
    when v_category = e.suggested_category_id and e.suggested_rule_id is not null and not (p_data ? 'category_id') then 'rule'
    else 'manual'
  end;

  if p_data ? 'tag_ids' then
    select coalesce(array_agg(x::uuid), '{}') into v_tags from jsonb_array_elements_text(p_data->'tag_ids') x;
  else
    v_tags := e.suggested_tag_ids;
  end if;

  v_amount := coalesce(nullif(p_data->>'amount', '')::numeric, e.amount);
  if v_amount <= 0 then
    raise exception 'Valor precisa ser maior que zero';
  end if;
  v_date := coalesce(nullif(p_data->>'date', '')::timestamptz, e.date);

  if v_card is not null then
    v_invoice := public.get_or_create_invoice_for_card(v_card, (v_date at time zone 'America/Sao_Paulo')::date);
  end if;

  insert into transactions (
    workspace_id, type, amount, date, merchant_name, notes, original_description,
    account_id, credit_card_id, invoice_id, category_id, category_source, category_rule_id,
    done, created_by, source, pluggy_transaction_id, installment_number, installment_total
  ) values (
    e.workspace_id, v_type, v_amount, v_date,
    coalesce(nullif(btrim(p_data->>'merchant_name'), ''), e.merchant_name, e.description, 'Lançamento do banco'),
    nullif(btrim(p_data->>'notes'), ''), e.description,
    v_account, v_card, v_invoice, v_category, v_category_source,
    case when v_category_source = 'rule' then e.suggested_rule_id end,
    true, auth.uid(), 'open_finance', e.pluggy_transaction_id,
    e.installment_number, e.installment_total
  )
  returning id into v_tx;

  if coalesce(array_length(v_tags, 1), 0) > 0 then
    insert into transaction_tags (transaction_id, tag_id)
    select v_tx, t.id from tags t where t.id = any(v_tags) and t.workspace_id = e.workspace_id
    on conflict do nothing;
  end if;

  if v_invoice is not null then
    perform public.increment_invoice_total(v_invoice, case when v_type = 'expense' then v_amount else -v_amount end);
  end if;

  update bank_feed_entries set
    status = 'imported', transaction_id = v_tx, decided_by = auth.uid(), decided_at = now(),
    bank_change = null, bank_change_at = null, updated_at = now()
  where id = e.id;

  return v_tx;
end;
$$;

-- Vincula a um lançamento que já existe (não cria outro): grava o id do
-- banco no lançamento.
create or replace function public.bank_feed_link(p_entry_id uuid, p_transaction_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e record;
  v_tx record;
  v_old uuid;
begin
  select * into e from bank_feed_entries where id = p_entry_id for update;
  if e.id is null or not public.is_workspace_member(e.workspace_id) then
    raise exception 'Lançamento do banco não encontrado';
  end if;
  if e.status <> 'pending' then
    raise exception 'Esse lançamento já foi decidido';
  end if;

  select t.id, t.pluggy_transaction_id into v_tx from transactions t
  where t.id = p_transaction_id and t.workspace_id = e.workspace_id
  for update;
  if v_tx.id is null then
    raise exception 'Lançamento não encontrado';
  end if;
  if v_tx.pluggy_transaction_id is not null then
    -- Só troca o vínculo se o anterior sumiu do banco (pendente → lançado).
    select id into v_old from bank_feed_entries
    where pluggy_transaction_id = v_tx.pluggy_transaction_id and bank_change = 'deleted';
    if v_old is null then
      raise exception 'Esse lançamento já está vinculado a outro do banco';
    end if;
    delete from bank_feed_entries where id = v_old;
  end if;

  update transactions set pluggy_transaction_id = e.pluggy_transaction_id where id = p_transaction_id;

  update bank_feed_entries set
    status = 'linked', transaction_id = p_transaction_id, decided_by = auth.uid(), decided_at = now(),
    bank_change = null, bank_change_at = null, updated_at = now()
  where id = e.id;
end;
$$;

-- ignore / restore (ignorado → a conferir) / dismiss_change (mantém o
-- lançamento como está e limpa o aviso) / apply_change (banco alterou valor
-- ou data de algo já decidido: aplica no lançamento, ajustando a fatura).
create or replace function public.bank_feed_set_status(p_entry_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e record;
  t record;
  v_new_amount numeric(14,2);
begin
  select * into e from bank_feed_entries where id = p_entry_id for update;
  if e.id is null or not public.is_workspace_member(e.workspace_id) then
    raise exception 'Lançamento do banco não encontrado';
  end if;

  if p_action = 'ignore' then
    if e.status <> 'pending' then raise exception 'Só dá pra ignorar o que está a conferir'; end if;
    update bank_feed_entries set status = 'ignored', decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = e.id;

  elsif p_action = 'restore' then
    if e.status <> 'ignored' then raise exception 'Só dá pra voltar o que foi ignorado'; end if;
    if e.bank_change = 'deleted' then
      delete from bank_feed_entries where id = e.id;
      return;
    end if;
    update bank_feed_entries set status = 'pending', decided_by = null, decided_at = null, updated_at = now() where id = e.id;
    perform public.refresh_bank_feed_suggestions(e.workspace_id, array[e.id]);

  elsif p_action = 'dismiss_change' then
    update bank_feed_entries set bank_change = null, bank_change_at = null, updated_at = now() where id = e.id;

  elsif p_action = 'apply_change' then
    if e.bank_change <> 'updated' or e.transaction_id is null then
      raise exception 'Nada pra aplicar';
    end if;
    select * into t from transactions where id = e.transaction_id and workspace_id = e.workspace_id;
    if t.id is null then raise exception 'Lançamento não encontrado'; end if;
    v_new_amount := e.amount;
    update transactions set amount = v_new_amount, date = e.date where id = t.id;
    if t.invoice_id is not null and v_new_amount <> t.amount then
      perform public.increment_invoice_total(
        t.invoice_id,
        case when t.type = 'expense' then v_new_amount - t.amount else t.amount - v_new_amount end
      );
    end if;
    update bank_feed_entries set bank_change = null, bank_change_at = null, updated_at = now() where id = e.id;

  else
    raise exception 'Ação inválida';
  end if;
end;
$$;

-- Lote: importa com as sugestões (pula quem não tem conta vinculada, não
-- tem categoria sugerida ou tem possível duplicado) ou ignora.
create or replace function public.bank_feed_bulk(p_entry_ids uuid[], p_action text)
returns table (done integer, skipped integer)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e record;
  v_done integer := 0;
  v_skipped integer := 0;
begin
  if p_action not in ('import_suggested', 'ignore') then
    raise exception 'Ação inválida';
  end if;
  for e in
    select b.id, b.workspace_id, b.status, b.suggested_category_id, b.suggested_match_id,
           pa.account_id as link_account_id, pa.credit_card_id as link_card_id
    from bank_feed_entries b
    join pluggy_accounts pa on pa.id = b.pluggy_account_row_id
    where b.id = any(p_entry_ids)
  loop
    if not public.is_workspace_member(e.workspace_id) or e.status <> 'pending' then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if p_action = 'ignore' then
      perform public.bank_feed_set_status(e.id, 'ignore');
      v_done := v_done + 1;
    elsif e.suggested_category_id is null or e.suggested_match_id is not null
          or (e.link_account_id is null and e.link_card_id is null) then
      v_skipped := v_skipped + 1;
    else
      perform public.bank_feed_import(e.id, '{}'::jsonb);
      v_done := v_done + 1;
    end if;
  end loop;
  return query select v_done, v_skipped;
end;
$$;

revoke all on function public.bank_feed_import(uuid, jsonb) from public, anon;
revoke all on function public.bank_feed_link(uuid, uuid) from public, anon;
revoke all on function public.bank_feed_set_status(uuid, text) from public, anon;
revoke all on function public.bank_feed_bulk(uuid[], text) from public, anon;
grant execute on function public.bank_feed_import(uuid, jsonb) to authenticated;
grant execute on function public.bank_feed_link(uuid, uuid) to authenticated;
grant execute on function public.bank_feed_set_status(uuid, text) to authenticated;
grant execute on function public.bank_feed_bulk(uuid[], text) to authenticated;

-- Contagem pro menu (Lançamentos › A conferir) e pro Início.
create or replace function public.get_bank_feed_counts(p_workspace_id uuid)
returns table (pending integer, duplicates integer, changed integer)
language sql
stable
security invoker
set search_path to 'public'
as $$
  select
    count(*) filter (where status = 'pending')::int,
    count(*) filter (where status = 'pending' and suggested_match_id is not null)::int,
    count(*) filter (where bank_change is not null and status in ('imported', 'linked'))::int
  from bank_feed_entries
  where workspace_id = p_workspace_id;
$$;
revoke all on function public.get_bank_feed_counts(uuid) from public, anon;
grant execute on function public.get_bank_feed_counts(uuid) to authenticated;
