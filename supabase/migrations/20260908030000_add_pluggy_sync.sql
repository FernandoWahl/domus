-- Fase 2 do Open Finance (Pluggy): estrutura pra sincronizar contas, cartões
-- de crédito e transações de bancos conectados via Pluggy Connect. Conexão é
-- só leitura/visualização — nenhuma escrita de volta no banco do usuário
-- (sem Payments API). Ver plano em docs/ (Fase 2 — Integração Open Finance).
--
-- pluggy_items = uma linha por conexão bancária (Item da Pluggy). Escopado
-- por workspace (não por usuário, diferente de pluggy_credentials) porque é
-- o workspace ativo no momento do connect que recebe as contas sincronizadas.
--
-- accounts/credit_cards/transactions ganham colunas nullable de sync — nada
-- é obrigatório, então contas/cartões/transações criados manualmente
-- continuam funcionando exatamente como hoje. Os índices únicos em
-- pluggy_account_id/pluggy_transaction_id são o mecanismo de idempotência:
-- toda sincronização faz upsert com "on conflict" nessas colunas, então
-- rodar "Sincronizar agora" várias vezes nunca duplica dado.
--
-- Saldo de conta continua 100% derivado de transactions via
-- get_balances_for_month — não alteramos essa função. pluggy_synced_balance
-- é só um snapshot de referência visual (decisão de produto: mostrar saldo
-- reportado pela Pluggy ao lado do saldo calculado, não substituir o cálculo).
-- Mesma lógica pra cartão: pluggy_available_credit_limit/balance_close_date/
-- balance_due_date são snapshot da Pluggy pra exibição; a fatura
-- (invoices.total_amount) continua calculada a partir das transações
-- importadas, sem mudar get_or_create_invoice_for_card.

create table "public"."pluggy_items" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null references public.workspaces(id) on delete cascade,
    "user_id" uuid not null references auth.users(id) on delete cascade,
    "pluggy_item_id" text not null,
    "connector_name" text,
    "connector_image_url" text,
    "status" text default 'UPDATING',
    "last_synced_at" timestamptz,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "pluggy_items_pluggy_item_id_key" unique ("pluggy_item_id")
);

alter table "public"."pluggy_items" enable row level security;

create policy "Users can view pluggy items in their workspace" on "public"."pluggy_items" for select using (
  public.is_workspace_member(workspace_id)
);
create policy "Users can insert pluggy items in their workspace" on "public"."pluggy_items" for insert with check (
  public.is_workspace_member(workspace_id)
);
create policy "Users can update pluggy items in their workspace" on "public"."pluggy_items" for update using (
  public.is_workspace_member(workspace_id)
);
create policy "Users can delete pluggy items in their workspace" on "public"."pluggy_items" for delete using (
  public.is_workspace_member(workspace_id)
);

-- accounts: vínculo com a conexão + snapshot de saldo da Pluggy
alter table "public"."accounts"
  add column "pluggy_item_id" uuid references public.pluggy_items(id) on delete set null,
  add column "pluggy_account_id" text,
  add column "pluggy_synced_balance" numeric,
  add column "pluggy_last_synced_at" timestamptz,
  add constraint "accounts_pluggy_account_id_key" unique ("pluggy_account_id");

-- credit_cards: vínculo com a conexão + snapshot de saldo/limite/fatura da Pluggy
alter table "public"."credit_cards"
  add column "pluggy_item_id" uuid references public.pluggy_items(id) on delete set null,
  add column "pluggy_account_id" text,
  add column "pluggy_synced_balance" numeric,
  add column "pluggy_available_credit_limit" numeric,
  add column "pluggy_balance_close_date" date,
  add column "pluggy_balance_due_date" date,
  add column "pluggy_last_synced_at" timestamptz,
  add constraint "credit_cards_pluggy_account_id_key" unique ("pluggy_account_id");

-- transactions: chave de idempotência pro upsert de sync
alter table "public"."transactions"
  add column "pluggy_transaction_id" text,
  add constraint "transactions_pluggy_transaction_id_key" unique ("pluggy_transaction_id");
