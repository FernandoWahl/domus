-- Domus — schema completo reconstruído do zero (fiel ao domus antigo, sem migrations legadas).
--
-- Excluído de propósito (funções mortas / bugs do schema antigo, confirmados via:
-- grep de uso real no frontend + edge functions + pg_dump --schema=public):
--   - create_card_account_with_balance / get_or_create_invoice_by_account / get_next_due_date
--     -> inseriam em accounts.closing_day/due_day/credit_limit/linked_account_id, colunas que
--        não existem na tabela accounts final (design abandonado, substituído por credit_cards).
--   - trg_transactions_view_* / search_transactions apontando pra "transactions_view"
--     -> essa view nunca foi criada no dump; search_transactions original quebraria em runtime.
--        Reescrita aqui pra consultar "transactions" direto (mesma assinatura/retorno).
--   - triggers embed-memories / embed-transactions (supabase_functions.http_request)
--     -> tinham um JWT de produção hardcoded na definição do trigger, commitado no dump.
-- Adicionado (não existia no dump, mas é chamado pela edge function "chat" e faltava):
--   - get_budget_status(filter_workspace_id uuid) — RPC wrapper da view budget_status.
--
-- Restaurado (existia em migrations antigas mas se perdeu ao longo do histórico do
-- domus antigo — não aparece no dump final porque é bucket/policy de storage ou
-- job de cron, fora do schema "public" que o dump cobre; achado varrendo as 64
-- migrations originais):
--   - bucket de storage "receipts" (privado) + policies de upload/leitura.
--   - pg_cron: job "cleanup-chat" rodando cleanup_old_chat_messages() a cada 6h.
--   - seed de categorias/instituições padrão (ver supabase/seed.sql).

-- ============================================================================
-- EXTENSIONS
-- ============================================================================

create extension if not exists "vector" with schema "extensions";
create extension if not exists "pg_cron" with schema "extensions";

-- ============================================================================
-- TABLES
-- ============================================================================

create table "public"."profiles" (
    "id" uuid not null,
    "full_name" text,
    "email" text,
    "avatar_url" text,
    "created_at" timestamptz default now(),
    primary key ("id")
);

create table "public"."workspaces" (
    "id" uuid default gen_random_uuid() not null,
    "name" text not null,
    "owner_id" uuid default auth.uid(),
    "cato_mode" text default 'standard',
    "financial_goals" text,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "workspaces_cato_mode_check" check (cato_mode = any (array['standard', 'sarcastic', 'mentor']))
);

create table "public"."workspace_members" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "user_id" uuid not null,
    "role" text default 'member',
    "joined_at" timestamptz default now(),
    primary key ("id"),
    unique ("workspace_id", "user_id"),
    constraint "workspace_members_role_check" check (role = any (array['owner', 'admin', 'member', 'viewer']))
);

create table "public"."institutions" (
    "id" uuid default gen_random_uuid() not null,
    "slug" text not null,
    "name" text not null,
    "logo_base64" text not null,
    "created_at" timestamptz default now(),
    primary key ("id"),
    unique ("slug")
);

create table "public"."accounts" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "created_by" uuid,
    "name" text not null,
    "type" text not null,
    "balance" numeric default 0,
    "created_at" timestamptz default now(),
    "institution_id" uuid,
    "additional_info" text,
    "exclude_from_totals" boolean default false,
    "overdraft_limit" numeric default 0,
    "is_default" boolean default false,
    "initial_balance_transaction_id" uuid,
    primary key ("id"),
    constraint "accounts_type_check" check (type = any (array['checking', 'investment', 'cash']))
);

create table "public"."credit_cards" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "name" text not null,
    "last_4_digits" text,
    "brand" text,
    "institution_id" uuid,
    "limit_amount" numeric default 0 not null,
    "closing_day" integer not null,
    "due_day" integer not null,
    "default_payment_account_id" uuid,
    "created_at" timestamptz default now(),
    "color" text default '#000000',
    "is_main" boolean default false,
    "adjust_due_date_to_business_day" boolean default true,
    "is_closing_date_dynamic" boolean default false,
    "closing_days_buffer" integer,
    primary key ("id"),
    constraint "credit_cards_closing_day_check" check (closing_day >= 1 and closing_day <= 31),
    constraint "credit_cards_due_day_check" check (due_day >= 1 and due_day <= 31),
    constraint "credit_cards_closing_days_buffer_check" check (closing_days_buffer > 0)
);

comment on column "public"."credit_cards"."closing_days_buffer" is 'Quantidade de dias que a fatura fecha ANTES do vencimento (usado apenas se is_closing_date_dynamic = true)';

create table "public"."invoices" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "credit_card_id" uuid not null,
    "month" integer not null,
    "year" integer not null,
    "status" text default 'open',
    "due_date" date not null,
    "total_amount" numeric default 0,
    "created_at" timestamptz default now(),
    primary key ("id"),
    unique ("credit_card_id", "month", "year"),
    constraint "invoices_month_check" check (month >= 1 and month <= 12),
    constraint "invoices_status_check" check (status = any (array['open', 'closed', 'paid']))
);

create table "public"."categories" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid,
    "name" text not null,
    "description" text,
    "is_essential" boolean default false,
    "parent_id" uuid,
    "type" text default 'expense',
    "icon_slug" text,
    "color" text,
    primary key ("id"),
    constraint "categories_type_check" check (type = any (array['income', 'expense', 'both']))
);

create table "public"."tags" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "name" text not null,
    "color" text default '#64748b',
    "created_at" timestamptz default now(),
    primary key ("id"),
    unique ("workspace_id", "name")
);

create table "public"."transactions" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "account_id" uuid,
    "category_id" uuid,
    "amount" numeric not null,
    "type" text,
    "date" timestamptz default now(),
    "merchant_name" text,
    "receipt_url" text,
    "ocr_raw_data" jsonb,
    "cato_comment" text,
    "ai_tags" text[],
    "search_text" text,
    "embedding" extensions.vector(1536),
    "created_at" timestamptz default now(),
    "installment_group_id" uuid,
    "installment_number" integer,
    "installment_total" integer,
    "invoice_id" uuid,
    "credit_card_id" uuid,
    "due_date" date,
    "done" boolean default false,
    "fees" numeric default 0,
    "notes" text,
    "subscription_id" uuid,
    primary key ("id"),
    constraint "transaction_source_check" check (
        (account_id is not null and credit_card_id is null)
        or (account_id is null and credit_card_id is not null)
        or (type = 'transfer')
    ),
    constraint "transactions_type_check" check (type = any (array['income', 'expense', 'transfer']))
);

comment on column "public"."transactions"."date" is 'Effective Date (Data de Efetivação)';

create table "public"."transaction_tags" (
    "transaction_id" uuid not null,
    "tag_id" uuid not null,
    primary key ("transaction_id", "tag_id")
);

create table "public"."transfers" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "origin_transaction_id" uuid not null,
    "destination_transaction_id" uuid not null,
    "description" text,
    "created_at" timestamptz default now(),
    primary key ("id")
);

create table "public"."subscriptions" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "name" text not null,
    "amount" numeric not null,
    "account_id" uuid,
    "credit_card_id" uuid,
    "category_id" uuid,
    "frequency" text not null,
    "day_of_month" integer,
    "start_date" date default now(),
    "next_due_date" date not null,
    "active" boolean default true,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "sub_source_check" check (
        (account_id is not null and credit_card_id is null)
        or (account_id is null and credit_card_id is not null)
    ),
    constraint "subscriptions_day_of_month_check" check (day_of_month >= 1 and day_of_month <= 31),
    constraint "subscriptions_frequency_check" check (frequency = any (array['monthly', 'yearly', 'weekly']))
);

create table "public"."budgets" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "category_id" uuid,
    "tag_id" uuid,
    "amount_limit" numeric not null,
    "period" text default 'monthly',
    "alert_threshold" integer default 80,
    "icon_slug" text,
    "color" text,
    "percentage_of_income" numeric,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "budget_target_check" check (
        (category_id is not null and tag_id is null)
        or (category_id is null and tag_id is not null)
    ),
    constraint "budgets_period_check" check (period = any (array['monthly', 'yearly'])),
    constraint "budgets_percentage_of_income_check" check (percentage_of_income >= 0 and percentage_of_income <= 100)
);

create table "public"."memories" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "content" text not null,
    "importance" integer default 3,
    "embedding" extensions.vector(1536),
    "created_at" timestamptz default now(),
    "updated_at" timestamptz default now(),
    primary key ("id"),
    constraint "memories_importance_check" check (importance >= 1 and importance <= 5)
);

create table "public"."chat_conversations" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null,
    "title" text,
    "created_at" timestamptz default now(),
    "updated_at" timestamptz default now(),
    primary key ("id")
);

create table "public"."chat_messages" (
    "id" uuid default gen_random_uuid() not null,
    "conversation_id" uuid not null,
    "workspace_id" uuid not null,
    "content" text not null,
    "is_user" boolean default true not null,
    "created_at" timestamptz default now(),
    primary key ("id")
);

-- ============================================================================
-- FOREIGN KEYS
-- ============================================================================

alter table "public"."accounts" add constraint "accounts_created_by_fkey" foreign key ("created_by") references "public"."profiles"("id");
alter table "public"."accounts" add constraint "accounts_institution_id_fkey" foreign key ("institution_id") references "public"."institutions"("id");
alter table "public"."accounts" add constraint "accounts_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."budgets" add constraint "budgets_category_id_fkey" foreign key ("category_id") references "public"."categories"("id");
alter table "public"."budgets" add constraint "budgets_tag_id_fkey" foreign key ("tag_id") references "public"."tags"("id");
alter table "public"."budgets" add constraint "budgets_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."categories" add constraint "categories_parent_id_fkey" foreign key ("parent_id") references "public"."categories"("id");
alter table "public"."categories" add constraint "categories_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."chat_conversations" add constraint "chat_conversations_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id") on delete cascade;
alter table "public"."chat_messages" add constraint "chat_messages_conversation_id_fkey" foreign key ("conversation_id") references "public"."chat_conversations"("id") on delete cascade;
alter table "public"."chat_messages" add constraint "chat_messages_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id") on delete cascade;

alter table "public"."credit_cards" add constraint "credit_cards_default_payment_account_id_fkey" foreign key ("default_payment_account_id") references "public"."accounts"("id") on delete set null;
alter table "public"."credit_cards" add constraint "credit_cards_institution_id_fkey" foreign key ("institution_id") references "public"."institutions"("id");
alter table "public"."credit_cards" add constraint "credit_cards_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."invoices" add constraint "invoices_credit_card_id_fkey" foreign key ("credit_card_id") references "public"."credit_cards"("id") on delete cascade;
alter table "public"."invoices" add constraint "invoices_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."memories" add constraint "memories_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."profiles" add constraint "profiles_id_fkey" foreign key ("id") references "auth"."users"("id") on delete cascade;

alter table "public"."subscriptions" add constraint "subscriptions_account_id_fkey" foreign key ("account_id") references "public"."accounts"("id") on delete set null;
alter table "public"."subscriptions" add constraint "subscriptions_category_id_fkey" foreign key ("category_id") references "public"."categories"("id");
alter table "public"."subscriptions" add constraint "subscriptions_credit_card_id_fkey" foreign key ("credit_card_id") references "public"."credit_cards"("id");
alter table "public"."subscriptions" add constraint "subscriptions_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."tags" add constraint "tags_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."transaction_tags" add constraint "transaction_tags_tag_id_fkey" foreign key ("tag_id") references "public"."tags"("id") on delete cascade;
alter table "public"."transaction_tags" add constraint "transaction_tags_transaction_id_fkey" foreign key ("transaction_id") references "public"."transactions"("id") on delete cascade;

alter table "public"."transactions" add constraint "transactions_account_id_fkey" foreign key ("account_id") references "public"."accounts"("id") on delete cascade;
alter table "public"."transactions" add constraint "transactions_category_id_fkey" foreign key ("category_id") references "public"."categories"("id");
alter table "public"."transactions" add constraint "transactions_credit_card_id_fkey" foreign key ("credit_card_id") references "public"."credit_cards"("id") on delete cascade;
alter table "public"."transactions" add constraint "transactions_invoice_id_fkey" foreign key ("invoice_id") references "public"."invoices"("id") on delete cascade;
alter table "public"."transactions" add constraint "transactions_subscription_id_fkey" foreign key ("subscription_id") references "public"."subscriptions"("id") on delete set null;
alter table "public"."transactions" add constraint "transactions_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."transfers" add constraint "transfers_destination_transaction_id_fkey" foreign key ("destination_transaction_id") references "public"."transactions"("id") on delete cascade;
alter table "public"."transfers" add constraint "transfers_origin_transaction_id_fkey" foreign key ("origin_transaction_id") references "public"."transactions"("id") on delete cascade;
alter table "public"."transfers" add constraint "transfers_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id");

alter table "public"."workspace_members" add constraint "workspace_members_user_id_fkey" foreign key ("user_id") references "public"."profiles"("id") on delete cascade;
alter table "public"."workspace_members" add constraint "workspace_members_workspace_id_fkey" foreign key ("workspace_id") references "public"."workspaces"("id") on delete cascade;

alter table "public"."workspaces" add constraint "workspaces_owner_id_fkey" foreign key ("owner_id") references "public"."profiles"("id");

-- ============================================================================
-- INDEXES
-- ============================================================================

create index "idx_accounts_created_by" on "public"."accounts" using btree ("created_by");
create index "idx_accounts_institution_id" on "public"."accounts" using btree ("institution_id");
create index "idx_accounts_workspace_id" on "public"."accounts" using btree ("workspace_id");
create index "idx_budgets_category_id" on "public"."budgets" using btree ("category_id");
create index "idx_budgets_tag_id" on "public"."budgets" using btree ("tag_id");
create index "idx_categories_parent_id" on "public"."categories" using btree ("parent_id");
create index "idx_categories_workspace_id" on "public"."categories" using btree ("workspace_id");
create index "idx_chat_conversations_updated_at" on "public"."chat_conversations" using btree ("updated_at" desc);
create index "idx_chat_conversations_workspace_id" on "public"."chat_conversations" using btree ("workspace_id");
create index "idx_chat_messages_conversation_id" on "public"."chat_messages" using btree ("conversation_id");
create index "idx_chat_messages_created_at" on "public"."chat_messages" using btree ("created_at" desc);
create index "idx_chat_messages_workspace_id" on "public"."chat_messages" using btree ("workspace_id");
create index "idx_credit_cards_default_payment_account_id" on "public"."credit_cards" using btree ("default_payment_account_id");
create index "idx_credit_cards_institution_id" on "public"."credit_cards" using btree ("institution_id");
create index "idx_credit_cards_workspace_id" on "public"."credit_cards" using btree ("workspace_id");
create index "idx_invoices_workspace_id" on "public"."invoices" using btree ("workspace_id");
create index "idx_memories_workspace_id" on "public"."memories" using btree ("workspace_id");
create index "idx_subscriptions_account_id" on "public"."subscriptions" using btree ("account_id");
create index "idx_subscriptions_category_id" on "public"."subscriptions" using btree ("category_id");
create index "idx_subscriptions_credit_card_id" on "public"."subscriptions" using btree ("credit_card_id");
create index "idx_subscriptions_workspace_id" on "public"."subscriptions" using btree ("workspace_id");
create index "idx_transaction_tags_tag_id" on "public"."transaction_tags" using btree ("tag_id");
create index "idx_transactions_account_id" on "public"."transactions" using btree ("account_id");
create index "idx_transactions_category_id" on "public"."transactions" using btree ("category_id");
create index "idx_transactions_credit_card_id" on "public"."transactions" using btree ("credit_card_id");
create index "idx_transactions_invoice_id" on "public"."transactions" using btree ("invoice_id");
create index "idx_transactions_subscription_id" on "public"."transactions" using btree ("subscription_id");
create index "idx_transactions_workspace_id" on "public"."transactions" using btree ("workspace_id");
create index "idx_transfers_destination" on "public"."transfers" using btree ("destination_transaction_id");
create index "idx_transfers_origin" on "public"."transfers" using btree ("origin_transaction_id");
create index "idx_transfers_workspace_id" on "public"."transfers" using btree ("workspace_id");
create unique index "idx_unique_budget_category" on "public"."budgets" using btree ("workspace_id", "category_id", "period") where ("category_id" is not null);
create unique index "idx_unique_budget_tag" on "public"."budgets" using btree ("workspace_id", "tag_id", "period") where ("tag_id" is not null);
create index "idx_workspace_members_user_id" on "public"."workspace_members" using btree ("user_id");
create index "idx_workspaces_owner_id" on "public"."workspaces" using btree ("owner_id");
create index "memories_embedding_idx" on "public"."memories" using hnsw ("embedding" extensions.vector_cosine_ops);

-- ============================================================================
-- VIEWS
-- ============================================================================

create or replace view "public"."budget_status" with (security_invoker = true) as
 select b.id as budget_id,
    b.workspace_id,
    coalesce(c.name, tg.name) as name,
    coalesce(b.icon_slug, c.icon_slug, tg.name) as icon,
    coalesce(b.color, c.color, tg.color) as color,
        case
            when b.category_id is not null then 'category'
            else 'tag'
        end as type,
    b.amount_limit,
    b.percentage_of_income,
    coalesce(
        case
            when b.category_id is not null then (select sum(t.amount)
               from public.transactions t
              where t.category_id = b.category_id and t.workspace_id = b.workspace_id and t.type = 'expense' and t.date >= date_trunc('month', now()))
            when b.tag_id is not null then (select sum(t.amount)
               from public.transactions t
                 join public.transaction_tags tt on tt.transaction_id = t.id
              where tt.tag_id = b.tag_id and t.workspace_id = b.workspace_id and t.type = 'expense' and t.date >= date_trunc('month', now()))
            else null
        end, 0) as current_spent
   from ((public.budgets b
     left join public.categories c on b.category_id = c.id)
     left join public.tags tg on b.tag_id = tg.id);

create materialized view "public"."monthly_category_spending" as
 with recursive category_tree as (
         select categories.id as root_category_id,
            categories.id as descendant_category_id
           from public.categories
        union all
         select ct_1.root_category_id,
            c_1.id
           from (public.categories c_1
             join category_tree ct_1 on (c_1.parent_id = ct_1.descendant_category_id))
        ), monthly_expenses as (
         select transactions.category_id,
            (date_trunc('month', transactions.date))::date as month,
            sum(transactions.amount) as amount
           from public.transactions
          where transactions.category_id is not null
          group by transactions.category_id, (date_trunc('month', transactions.date))
        )
 select ct.root_category_id as category_id,
    c.workspace_id,
    me.month,
    sum(me.amount) as total_amount
   from ((category_tree ct
     join monthly_expenses me on (ct.descendant_category_id = me.category_id))
     join public.categories c on (c.id = ct.root_category_id))
  group by ct.root_category_id, c.workspace_id, me.month
  with data;

create unique index "monthly_category_spending_category_id_month_idx" on "public"."monthly_category_spending" using btree ("category_id", "month");

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

create or replace function "public"."is_workspace_member"("_workspace_id" uuid) returns boolean
    language sql security definer stable
    set search_path to 'public'
    as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = _workspace_id
    and user_id = auth.uid()
  );
$$;

create or replace function "public"."is_member_of"("workspace_uuid" uuid) returns boolean
    language plpgsql security definer stable
    set search_path to 'public'
    as $$
begin
  return exists (
    select 1 from workspace_members wm
    where wm.workspace_id = workspace_uuid
    and wm.user_id = auth.uid()
  );
end;
$$;

create or replace function "public"."get_my_workspace_ids"() returns setof uuid
    language sql stable security definer
    set search_path to 'public'
    as $$
  select workspace_id
  from public.workspace_members
  where user_id = auth.uid();
$$;

create or replace function "public"."check_workspace_limit"() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
declare
  workspace_count integer;
begin
  select count(*) into workspace_count
  from public.workspaces
  where owner_id = auth.uid();

  if workspace_count >= 3 then
    raise exception 'Limite de workspaces atingido. Você só pode ter 3.';
  end if;

  return new;
end;
$$;

create or replace function "public"."prevent_delete_last_workspace"() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
declare
  workspace_count integer;
begin
  select count(*) into workspace_count
  from public.workspaces
  where owner_id = old.owner_id;

  if workspace_count <= 1 then
    raise exception 'Não é permitido deletar seu único workspace. Crie outro antes.';
  end if;

  return old;
end;
$$;

create or replace function "public"."handle_new_user"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_workspace_id uuid;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name');

  -- Workspace padrão criado no signup, nomeado com o "Nome da Família" do
  -- formulário (ou "Casa de {nome}" se não informado). tr_add_owner_as_member
  -- cuida de adicionar o dono como membro admin.
  insert into public.workspaces (name, owner_id)
  values (
    coalesce(
      nullif(new.raw_user_meta_data->>'family_name', ''),
      case
        when nullif(new.raw_user_meta_data->>'full_name', '') is not null
          then 'Casa de ' || (new.raw_user_meta_data->>'full_name')
        else null
      end,
      'Minha Casa'
    ),
    new.id
  )
  returning id into v_workspace_id;

  return new;
end;
$$;

create or replace function "public"."handle_new_workspace_owner"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.owner_id, 'owner');

  return new;
end;
$$;

create or replace function "public"."handle_default_account"() returns trigger
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
begin
  if new.is_default = true then
    update public.accounts
    set is_default = false
    where workspace_id = new.workspace_id
    and id != new.id;
  end if;
  return new;
end;
$$;

create or replace function "public"."handle_main_credit_card"() returns trigger
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
begin
  if new.is_main = true then
    update public.credit_cards
    set is_main = false
    where workspace_id = new.workspace_id
    and id != new.id;
  end if;
  return new;
end;
$$;

create or replace function "public"."cleanup_old_chat_messages"() returns void
    language plpgsql
    set search_path to 'public'
    as $$
begin
  delete from public.chat_messages
  where created_at < now() - interval '48 hours';
end;
$$;

create or replace function "public"."update_conversation_timestamp"() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
begin
  update public.chat_conversations
  set updated_at = now()
  where id = new.conversation_id;
  return new;
end;
$$;

create or replace function "public"."get_or_create_invoice_for_card"("p_card_id" uuid, "p_date" date) returns uuid
    language plpgsql
    set search_path to 'public'
    as $$
declare
  rec_card record;
  v_target_month integer;
  v_target_year integer;
  v_current_invoice_closing_date date;
  v_due_date_full date;
  v_invoice_id uuid;
  v_calc_year integer;
  v_calc_month integer;
  v_dow integer;
begin
  select * into rec_card from public.credit_cards where id = p_card_id;

  if rec_card.id is null then
    raise exception 'Cartão não encontrado';
  end if;

  if rec_card.is_closing_date_dynamic is true then
    v_calc_year := extract(year from p_date);
    v_calc_month := extract(month from p_date);

    begin
       v_due_date_full := make_date(v_calc_year, v_calc_month, rec_card.due_day);
    exception when others then
       v_due_date_full := (date_trunc('month', p_date) + interval '1 month' - interval '1 day')::date;
    end;

    if rec_card.due_day < extract(day from p_date) then
       v_due_date_full := v_due_date_full + interval '1 month';
    end if;

    v_current_invoice_closing_date := v_due_date_full - (coalesce(rec_card.closing_days_buffer, 10) || ' days')::interval;

    if p_date > v_current_invoice_closing_date then
       v_target_month := extract(month from (v_due_date_full + interval '1 month'));
       v_target_year := extract(year from (v_due_date_full + interval '1 month'));
    else
       v_target_month := extract(month from v_due_date_full);
       v_target_year := extract(year from v_due_date_full);
    end if;

  else
    if extract(day from p_date) >= rec_card.closing_day then
      v_target_month := extract(month from p_date) + 1;
      v_target_year := extract(year from p_date);

      if v_target_month > 12 then
        v_target_month := 1;
        v_target_year := v_target_year + 1;
      end if;
    else
      v_target_month := extract(month from p_date);
      v_target_year := extract(year from p_date);
    end if;
  end if;

  select id into v_invoice_id
  from public.invoices
  where credit_card_id = p_card_id
    and month = v_target_month
    and year = v_target_year;

  if v_invoice_id is not null then
    return v_invoice_id;
  end if;

  begin
    v_due_date_full := make_date(v_target_year, v_target_month, rec_card.due_day);
  exception when others then
    v_due_date_full := (make_date(v_target_year, v_target_month, 1) + interval '1 month' - interval '1 day')::date;
  end;

  if rec_card.adjust_due_date_to_business_day is true then
    v_dow := extract(isodow from v_due_date_full);

    if v_dow = 6 then
      v_due_date_full := v_due_date_full + interval '2 days';
    elsif v_dow = 7 then
      v_due_date_full := v_due_date_full + interval '1 day';
    end if;
  end if;

  insert into public.invoices (
    workspace_id, credit_card_id, month, year, status, due_date, total_amount
  ) values (
    rec_card.workspace_id, p_card_id, v_target_month, v_target_year, 'open', v_due_date_full, 0
  )
  returning id into v_invoice_id;

  return v_invoice_id;
end;
$$;

create or replace function "public"."create_credit_card_complete"(
    "p_name" text,
    "p_workspace_id" uuid,
    "p_institution_id" uuid,
    "p_limit_amount" numeric,
    "p_closing_day" integer,
    "p_due_day" integer,
    "p_default_payment_account_id" uuid,
    "p_color" text,
    "p_brand" text,
    "p_initial_balance" numeric,
    "p_adjust_due_date_to_business_day" boolean,
    "p_is_closing_date_dynamic" boolean,
    "p_closing_days_buffer" integer,
    "p_is_main" boolean,
    "p_last_4_digits" text
) returns json
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_card_id uuid;
  v_invoice_id uuid;
  v_today date := current_date;
begin
  insert into public.credit_cards (
    workspace_id, name, institution_id, limit_amount, closing_day, due_day,
    default_payment_account_id, color, brand,
    adjust_due_date_to_business_day, is_closing_date_dynamic, closing_days_buffer,
    is_main, last_4_digits
  ) values (
    p_workspace_id, p_name, p_institution_id, p_limit_amount, p_closing_day, p_due_day,
    p_default_payment_account_id, p_color, p_brand,
    p_adjust_due_date_to_business_day, p_is_closing_date_dynamic, p_closing_days_buffer,
    p_is_main, p_last_4_digits
  )
  returning id into v_card_id;

  v_invoice_id := public.get_or_create_invoice_for_card(v_card_id, v_today);

  if p_initial_balance > 0 then
    insert into public.transactions (
      workspace_id, merchant_name, amount, date, type, invoice_id, credit_card_id, category_id
    ) values (
      p_workspace_id, 'Saldo Inicial da Fatura', p_initial_balance, v_today, 'expense', v_invoice_id, v_card_id, null
    );

    update public.invoices
    set total_amount = total_amount + p_initial_balance
    where id = v_invoice_id;
  end if;

  return json_build_object('id', v_card_id, 'invoice_id', v_invoice_id);
end;
$$;

create or replace function "public"."create_installment_transaction"(
    "p_workspace_id" uuid,
    "p_account_id" uuid,
    "p_category_id" uuid,
    "p_merchant_name" text,
    "p_amount_total" numeric,
    "p_installments_count" integer,
    "p_first_due_date" date,
    "p_description" text
) returns uuid
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
declare
  v_group_id uuid := gen_random_uuid();
  v_installment_amount numeric;
  v_remainder numeric;
  v_current_date date;
  v_final_amount numeric;
  i integer;
begin
  v_installment_amount := trunc(p_amount_total / p_installments_count, 2);
  v_remainder := p_amount_total - (v_installment_amount * p_installments_count);
  v_current_date := p_first_due_date;

  for i in 1..p_installments_count loop
    if i = 1 then
      v_final_amount := v_installment_amount + v_remainder;
    else
      v_final_amount := v_installment_amount;
    end if;

    insert into public.transactions (
      workspace_id, account_id, category_id,
      merchant_name, amount, type, date,
      installment_group_id, installment_number, installment_total,
      search_text
    ) values (
      p_workspace_id, p_account_id, p_category_id,
      p_merchant_name, v_final_amount, 'expense', v_current_date,
      v_group_id, i, p_installments_count,
      p_merchant_name || ' (Parcela ' || i || '/' || p_installments_count || ')'
    );

    v_current_date := v_current_date + interval '1 month';
  end loop;

  return v_group_id;
end;
$$;

create or replace function "public"."create_transfer"(
    "p_workspace_id" uuid,
    "p_origin_account_id" uuid,
    "p_destination_account_id" uuid,
    "p_amount" numeric,
    "p_date" date,
    "p_description" text
) returns uuid
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
declare
  v_origin_tx_id uuid;
  v_dest_tx_id uuid;
  v_transfer_id uuid;
begin
  insert into public.transactions (
    workspace_id, account_id, amount, type, date, merchant_name, search_text
  ) values (
    p_workspace_id, p_origin_account_id, (p_amount * -1), 'transfer', p_date, p_description,
    'Transferência para ' || p_description
  ) returning id into v_origin_tx_id;

  insert into public.transactions (
    workspace_id, account_id, amount, type, date, merchant_name, search_text
  ) values (
    p_workspace_id, p_destination_account_id, p_amount, 'transfer', p_date, p_description,
    'Recebido de ' || p_description
  ) returning id into v_dest_tx_id;

  insert into public.transfers (workspace_id, origin_transaction_id, destination_transaction_id, description)
  values (p_workspace_id, v_origin_tx_id, v_dest_tx_id, p_description)
  returning id into v_transfer_id;

  return v_transfer_id;
end;
$$;

create or replace function "public"."get_balance_before_date"("p_workspace_id" uuid, "p_date" timestamptz, "p_account_id" uuid default null) returns numeric
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_balance numeric;
begin
  select coalesce(sum(
    case
      when type = 'expense' then -abs(amount)
      else amount
    end
  ), 0)
  into v_balance
  from transactions
  where workspace_id = p_workspace_id
    and date < p_date
    and (p_account_id is null or account_id = p_account_id);

  return v_balance;
end;
$$;

create or replace function "public"."get_balances_for_month"("p_month" timestamptz, "p_workspace_id" uuid) returns table(
    "account_id" uuid, "month" timestamptz, "income" numeric, "transfers_in" numeric,
    "expenses" numeric, "transfers_out" numeric, "monthly_net" numeric, "saldo_mensal" numeric,
    "saldo_atual" numeric, "initial_balance" numeric, "data_criacao_conta" timestamptz
)
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
  return query
  with classified_tx as (
    select
        t.account_id,
        date_trunc('month', t.date) as month,
        t.amount,
        t.type,
        case
            when t.type = 'expense' then -abs(t.amount)
            when t.type = 'transfer' and t.amount < 0 then -abs(t.amount)
            when t.type = 'transfer' and t.amount >= 0 then abs(t.amount)
            else abs(t.amount)
        end as signed_amount,
        abs(t.amount) as magnitude_amount,
        case
            when t.type = 'transfer' and t.amount >= 0 then 'transfer_in'
            when t.type = 'transfer' and t.amount < 0 then 'transfer_out'
            when t.type = 'income' and exists (select 1 from transfers tr where tr.destination_transaction_id = t.id) then 'transfer_in'
            when t.type = 'income' then 'income'
            when t.type = 'expense' and exists (select 1 from transfers tr where tr.origin_transaction_id = t.id) then 'transfer_out'
            when t.type = 'expense' then 'expense'
            else 'expense'
        end as category_type
    from transactions t
    where t.workspace_id = p_workspace_id
      and t.credit_card_id is null
      and t.date <= (date_trunc('month', p_month) + interval '1 month' - interval '1 second')
  ),
  monthly_agg as (
    select
        c.account_id,
        c.month,
        coalesce(sum(c.magnitude_amount) filter (where c.category_type = 'income'), 0) as income,
        coalesce(sum(c.magnitude_amount) filter (where c.category_type = 'transfer_in'), 0) as transfers_in,
        coalesce(sum(c.magnitude_amount) filter (where c.category_type = 'expense'), 0) as expenses,
        coalesce(sum(c.magnitude_amount) filter (where c.category_type = 'transfer_out'), 0) as transfers_out,
        sum(c.signed_amount) as monthly_net
    from classified_tx c
    group by c.account_id, c.month
  ),
  cumulative as (
    select
        ma.account_id,
        ma.month,
        ma.income,
        ma.transfers_in,
        ma.expenses,
        ma.transfers_out,
        ma.monthly_net,
        (ma.income + ma.transfers_in - ma.expenses - ma.transfers_out) as saldo_mensal,
        sum(ma.monthly_net) over (partition by ma.account_id order by ma.month) as saldo_atual,
        coalesce(abs(tx_init.amount), 0) as initial_balance,
        a.created_at as data_criacao_conta
    from monthly_agg ma
    join accounts a on ma.account_id = a.id
    left join transactions tx_init on a.initial_balance_transaction_id = tx_init.id
  )
  select distinct on (c.account_id)
    c.account_id, c.month, c.income, c.transfers_in, c.expenses, c.transfers_out,
    c.monthly_net, c.saldo_mensal, c.saldo_atual, c.initial_balance, c.data_criacao_conta
  from cumulative c
  where c.month <= p_month
  order by c.account_id, c.month desc;
end;
$$;

create or replace function "public"."upsert_account"(
    "p_id" uuid,
    "p_name" text,
    "p_type" text,
    "p_initial_balance" numeric,
    "p_overdraft_limit" numeric,
    "p_is_default" boolean,
    "p_exclude_from_totals" boolean,
    "p_institution_id" uuid,
    "p_additional_info" text,
    "p_workspace_id" uuid
) returns uuid
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
    v_account_id uuid;
    v_tx_id uuid;
    v_tx_type text;
    v_current_tx_id uuid;
begin
    if p_id is null then
        insert into accounts (
            workspace_id, name, type, overdraft_limit, is_default, exclude_from_totals, institution_id, additional_info, created_by
        ) values (
            p_workspace_id, p_name, p_type, p_overdraft_limit, p_is_default, p_exclude_from_totals, p_institution_id, p_additional_info, auth.uid()
        ) returning id into v_account_id;
    else
        update accounts set
            name = p_name,
            type = p_type,
            overdraft_limit = p_overdraft_limit,
            is_default = p_is_default,
            exclude_from_totals = p_exclude_from_totals,
            institution_id = p_institution_id,
            additional_info = p_additional_info
        where id = p_id
        returning id into v_account_id;
    end if;

    if p_initial_balance >= 0 then
        v_tx_type := 'income';
    else
        v_tx_type := 'expense';
    end if;

    select initial_balance_transaction_id into v_current_tx_id from accounts where id = v_account_id;

    if v_current_tx_id is not null then
        update transactions set
            amount = abs(p_initial_balance),
            type = v_tx_type,
            merchant_name = 'Saldo Inicial'
        where id = v_current_tx_id;
    else
        insert into transactions (
            workspace_id, account_id, amount, type, date, merchant_name, category_id
        ) values (
            p_workspace_id, v_account_id, abs(p_initial_balance), v_tx_type,
            (select created_at from accounts where id = v_account_id),
            'Saldo Inicial', null
        ) returning id into v_tx_id;

        update accounts set initial_balance_transaction_id = v_tx_id where id = v_account_id;
    end if;

    return v_account_id;
end;
$$;

create or replace function "public"."get_monthly_category_spending"("p_workspace_id" uuid, "p_month" date) returns table("category_id" uuid, "total_amount" numeric)
    language plpgsql security definer
    set search_path to 'public'
    as $$
begin
    if not public.is_member_of(p_workspace_id) then
        raise exception 'Access denied';
    end if;

    return query
    select
        mcs.category_id,
        mcs.total_amount
    from
        public.monthly_category_spending mcs
    where
        mcs.workspace_id = p_workspace_id
        and mcs.month = p_month;
end;
$$;

create or replace function "public"."get_budget_status"("filter_workspace_id" uuid) returns table(
    "budget_id" uuid, "workspace_id" uuid, "name" text, "icon" text, "color" text,
    "type" text, "amount_limit" numeric, "percentage_of_income" numeric, "current_spent" numeric
)
    language sql stable security definer
    set search_path to 'public'
    as $$
  select
    bs.budget_id, bs.workspace_id, bs.name, bs.icon, bs.color,
    bs.type, bs.amount_limit, bs.percentage_of_income, bs.current_spent
  from public.budget_status bs
  where bs.workspace_id = filter_workspace_id;
$$;

create or replace function "public"."search_memories"("query_embedding" extensions.vector, "match_threshold" double precision, "match_count" integer, "filter_workspace_id" uuid) returns table("id" uuid, "content" text, "importance" integer, "similarity" double precision)
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
begin
  return query
  select
    m.id,
    m.content,
    m.importance,
    1 - (m.embedding <=> query_embedding) as similarity
  from memories m
  where 1 - (m.embedding <=> query_embedding) > match_threshold
  and m.workspace_id = filter_workspace_id
  order by (1 - (m.embedding <=> query_embedding)) * (1 + (m.importance * 0.1)) desc
  limit match_count;
end;
$$;

-- Reescrita: o original consultava "transactions_view", uma view que nunca foi criada
-- (bug do schema antigo — quebraria em runtime). Aqui consulta "transactions" direto,
-- mesma assinatura de entrada/saída.
create or replace function "public"."search_transactions"("query_embedding" extensions.vector, "match_threshold" double precision, "match_count" integer, "filter_workspace_id" uuid) returns table("id" uuid, "search_text" text, "amount" numeric, "date" timestamptz, "similarity" double precision)
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
begin
  return query
  select
    t.id,
    t.search_text,
    t.amount,
    t.date,
    1 - (t.embedding <=> query_embedding) as similarity
  from transactions t
  where t.embedding is not null
  and 1 - (t.embedding <=> query_embedding) > match_threshold
  and t.workspace_id = filter_workspace_id
  order by t.embedding <=> query_embedding
  limit match_count;
end;
$$;

create or replace function "public"."process_subscriptions"() returns void
    language plpgsql
    set search_path to 'public', 'extensions'
    as $$
declare
  sub record;
  new_date date;
begin
  for sub in select * from public.subscriptions where active = true and next_due_date <= now()::date loop

    insert into public.transactions (
      workspace_id, account_id, credit_card_id, category_id,
      merchant_name, amount, type, date, search_text
    ) values (
      sub.workspace_id, sub.account_id, sub.credit_card_id, sub.category_id,
      sub.name, sub.amount, 'expense', sub.next_due_date,
      'Assinatura Recorrente: ' || sub.name
    );

    if sub.frequency = 'monthly' then
      new_date := sub.next_due_date + interval '1 month';
    elsif sub.frequency = 'yearly' then
      new_date := sub.next_due_date + interval '1 year';
    elsif sub.frequency = 'weekly' then
      new_date := sub.next_due_date + interval '1 week';
    end if;

    update public.subscriptions set next_due_date = new_date where id = sub.id;

  end loop;
end;
$$;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

create or replace trigger "on_auth_user_created" after insert on "auth"."users" for each row execute function "public"."handle_new_user"();
create or replace trigger "enforce_single_default_account" before insert or update on "public"."accounts" for each row execute function "public"."handle_default_account"();
create or replace trigger "enforce_single_main_card" before insert or update on "public"."credit_cards" for each row execute function "public"."handle_main_credit_card"();
create or replace trigger "tr_add_owner_as_member" after insert on "public"."workspaces" for each row execute function "public"."handle_new_workspace_owner"();
create or replace trigger "tr_check_workspace_limit" before insert on "public"."workspaces" for each row execute function "public"."check_workspace_limit"();
create or replace trigger "tr_prevent_delete_last_workspace" before delete on "public"."workspaces" for each row execute function "public"."prevent_delete_last_workspace"();
create or replace trigger "trigger_update_conversation_timestamp" after insert on "public"."chat_messages" for each row execute function "public"."update_conversation_timestamp"();

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================

alter table "public"."accounts" enable row level security;
alter table "public"."budgets" enable row level security;
alter table "public"."categories" enable row level security;
alter table "public"."chat_conversations" enable row level security;
alter table "public"."chat_messages" enable row level security;
alter table "public"."credit_cards" enable row level security;
alter table "public"."institutions" enable row level security;
alter table "public"."invoices" enable row level security;
alter table "public"."memories" enable row level security;
alter table "public"."profiles" enable row level security;
alter table "public"."subscriptions" enable row level security;
alter table "public"."tags" enable row level security;
alter table "public"."transaction_tags" enable row level security;
alter table "public"."transactions" enable row level security;
alter table "public"."transfers" enable row level security;
alter table "public"."workspace_members" enable row level security;
alter table "public"."workspaces" enable row level security;

create policy "Editar workspaces (Admin)" on "public"."workspaces" for update using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = workspaces.id and workspace_members.user_id = (select auth.uid()) and workspace_members.role in ('owner', 'admin')
));

create policy "Perfis são públicos para leitura" on "public"."profiles" for select using (true);

create policy "Usuários podem editar seu próprio perfil" on "public"."profiles" for update using (id = (select auth.uid()));

create policy "Users can view accounts in their workspace" on "public"."accounts" for select using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = accounts.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users can insert accounts in their workspace" on "public"."accounts" for insert with check (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = accounts.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users can update accounts in their workspace" on "public"."accounts" for update using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = accounts.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users can delete accounts in their workspace" on "public"."accounts" for delete using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = accounts.workspace_id and workspace_members.user_id = (select auth.uid())
));

create policy "Users can view categories" on "public"."categories" for select using (
  categories.workspace_id is null or exists (
    select 1 from public.workspace_members
    where workspace_members.workspace_id = categories.workspace_id and workspace_members.user_id = (select auth.uid())
  )
);
create policy "Users can insert categories" on "public"."categories" for insert with check (
  categories.workspace_id is not null and exists (
    select 1 from public.workspace_members
    where workspace_members.workspace_id = categories.workspace_id and workspace_members.user_id = (select auth.uid())
  )
);
create policy "Users can update categories" on "public"."categories" for update using (
  categories.workspace_id is not null and exists (
    select 1 from public.workspace_members
    where workspace_members.workspace_id = categories.workspace_id and workspace_members.user_id = (select auth.uid())
  )
);
create policy "Users can delete categories" on "public"."categories" for delete using (
  categories.workspace_id is not null and exists (
    select 1 from public.workspace_members
    where workspace_members.workspace_id = categories.workspace_id and workspace_members.user_id = (select auth.uid())
  )
);

create policy "Users can view transactions in their workspaces" on "public"."transactions" for select using (
  workspace_id in (select workspace_members.workspace_id from public.workspace_members where workspace_members.user_id = (select auth.uid()))
);
create policy "Users can insert transactions in their workspaces" on "public"."transactions" for insert with check (
  workspace_id in (select workspace_members.workspace_id from public.workspace_members where workspace_members.user_id = (select auth.uid()))
);
create policy "Users can update transactions in their workspaces" on "public"."transactions" for update using (
  workspace_id in (select workspace_members.workspace_id from public.workspace_members where workspace_members.user_id = (select auth.uid()))
) with check (
  workspace_id in (select workspace_members.workspace_id from public.workspace_members where workspace_members.user_id = (select auth.uid()))
);
create policy "Users can delete transactions in their workspaces" on "public"."transactions" for delete using (
  workspace_id in (select workspace_members.workspace_id from public.workspace_members where workspace_members.user_id = (select auth.uid()))
);

create policy "Users can manage their workspace conversations" on "public"."chat_conversations" using (
  workspace_id in (select workspace_members.workspace_id from public.workspace_members where workspace_members.user_id = (select auth.uid()))
);
create policy "Users can manage their workspace messages" on "public"."chat_messages" using (
  workspace_id in (select workspace_members.workspace_id from public.workspace_members where workspace_members.user_id = (select auth.uid()))
);

create policy "Users manage budgets in their workspace" on "public"."budgets" using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = budgets.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users manage cards in their workspace" on "public"."credit_cards" using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = credit_cards.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users manage memories in their workspace" on "public"."memories" using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = memories.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users manage subs in their workspace" on "public"."subscriptions" using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = subscriptions.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users manage tags in their workspace" on "public"."tags" using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = tags.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users manage transaction tags" on "public"."transaction_tags" using (exists (
   select 1 from public.transactions
     join public.workspace_members on transactions.workspace_id = workspace_members.workspace_id
   where transactions.id = transaction_tags.transaction_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users manage transfers in their workspace" on "public"."transfers" using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = transfers.workspace_id and workspace_members.user_id = (select auth.uid())
));

create policy "Users view invoices of their workspace" on "public"."invoices" for select using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = invoices.workspace_id and workspace_members.user_id = (select auth.uid())
));
create policy "Users update invoices of their workspace" on "public"."invoices" for update using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = invoices.workspace_id and workspace_members.user_id = (select auth.uid())
));

create policy "policy_institutions_select" on "public"."institutions" for select using ((select auth.role()) = 'authenticated');
create policy "policy_institutions_insert" on "public"."institutions" for insert with check ((select auth.role()) = 'authenticated');
create policy "policy_institutions_update" on "public"."institutions" for update using ((select auth.role()) = 'authenticated');
create policy "policy_institutions_delete" on "public"."institutions" for delete using ((select auth.role()) = 'authenticated');

create policy "View workspaces I belong to" on "public"."workspaces" for select using (exists (
   select 1 from public.workspace_members
   where workspace_members.workspace_id = workspaces.id and workspace_members.user_id = (select auth.uid())
));
create policy "policy_workspaces_insert" on "public"."workspaces" for insert with check ((select auth.role()) = 'authenticated' and owner_id = (select auth.uid()));
create policy "policy_workspaces_delete" on "public"."workspaces" for delete using (owner_id = (select auth.uid()));

create policy "workspace_members_select" on "public"."workspace_members" for select using (user_id = (select auth.uid()) or (select auth.role()) = 'service_role');
create policy "workspace_members_insert" on "public"."workspace_members" for insert with check ((select auth.role()) = 'service_role');
create policy "workspace_members_update" on "public"."workspace_members" for update using ((select auth.role()) = 'service_role');
create policy "workspace_members_delete" on "public"."workspace_members" for delete using ((select auth.role()) = 'service_role');

-- ============================================================================
-- GRANTS
-- ============================================================================

grant usage on schema "public" to "postgres", "anon", "authenticated", "service_role";

grant all on all tables in schema "public" to "postgres", "anon", "authenticated", "service_role";
grant all on all functions in schema "public" to "postgres", "anon", "authenticated", "service_role";
grant all on all sequences in schema "public" to "postgres", "anon", "authenticated", "service_role";

alter default privileges for role "postgres" in schema "public" grant all on sequences to "postgres", "anon", "authenticated", "service_role";
alter default privileges for role "postgres" in schema "public" grant all on functions to "postgres", "anon", "authenticated", "service_role";
alter default privileges for role "postgres" in schema "public" grant all on tables to "postgres", "anon", "authenticated", "service_role";

-- ============================================================================
-- STORAGE (bucket "receipts" para fotos de comprovante — usado pelo OCR do Cato)
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

create policy "Authenticated users can upload receipts"
on storage.objects for insert
with check (bucket_id = 'receipts' and auth.role() = 'authenticated');

create policy "Users can view own receipts"
on storage.objects for select
using (bucket_id = 'receipts' and auth.uid() = owner);

-- ============================================================================
-- CRON (limpeza de mensagens de chat com mais de 48h, a cada 6 horas)
-- ============================================================================

select
  cron.schedule(
    'cleanup-chat',
    '0 */6 * * *',
    'select public.cleanup_old_chat_messages();'
  );
