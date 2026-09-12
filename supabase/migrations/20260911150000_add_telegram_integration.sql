-- Integração Cato via Telegram — 2 tabelas novas, ambas RLS deny-all (só
-- service_role toca, mesmo padrão de openrouter_credentials/pluggy_credentials
-- em 20260909020000_add_openrouter_credentials.sql / 20260908020000_add_pluggy_credentials.sql):
-- nenhum client acessa direto, tudo passa por edge function (channel-pairing,
-- telegram-webhook).
--
-- channel_pairing_codes: código de 6 dígitos, curto e de uso único, gerado
-- por usuário já logado no app pra provar de quem é o chat_id do Telegram.
-- channel_links: o vínculo em si (chat_id -> workspace_id), criado quando o
-- webhook recebe "/start <código>" válido. Guarda também a conversa fixa
-- (chat_conversations) usada pro histórico desse canal, e o pendingAction em
-- espera de confirmação (Telegram não tem estado de UI como o browser tem).

create table "public"."channel_pairing_codes" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
    "user_id" uuid not null references "public"."profiles"("id"),
    "channel" text not null default 'telegram' check (channel = any (array['telegram'])),
    "code" text not null,
    "expires_at" timestamptz not null,
    "used_at" timestamptz,
    "created_at" timestamptz default now(),
    primary key ("id"),
    constraint "channel_pairing_codes_code_unique" unique ("code")
);
create index "idx_channel_pairing_codes_workspace_id" on "public"."channel_pairing_codes" using btree ("workspace_id");

create table "public"."channel_links" (
    "id" uuid default gen_random_uuid() not null,
    "workspace_id" uuid not null references "public"."workspaces"("id") on delete cascade,
    "user_id" uuid not null references "public"."profiles"("id"),
    "channel" text not null default 'telegram' check (channel = any (array['telegram'])),
    "external_id" text not null,
    "conversation_id" uuid references "public"."chat_conversations"("id") on delete set null,
    "pending_action" jsonb,
    "pending_action_expires_at" timestamptz,
    "linked_at" timestamptz default now(),
    primary key ("id"),
    constraint "channel_links_channel_external_id_unique" unique ("channel", "external_id")
);
create index "idx_channel_links_workspace_id" on "public"."channel_links" using btree ("workspace_id");

alter table "public"."channel_pairing_codes" enable row level security;
alter table "public"."channel_links" enable row level security;
-- Deliberadamente sem nenhuma policy (deny-all pra anon/authenticated) —
-- só service_role (edge functions channel-pairing/telegram-webhook) acessa.
