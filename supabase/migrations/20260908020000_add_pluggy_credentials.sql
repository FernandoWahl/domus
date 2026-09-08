-- Credenciais Pluggy (Open Finance) por usuário — cada pessoa usa sua própria
-- conta grátis (Meu Pluggy + Dashboard, uso pessoal) em vez de uma chave única
-- do Domus, já que conectar múltiplos CPFs numa única aplicação Pluggy só é
-- permitido no plano comercial pago. Ver docs/01-visao-geral.md (fase "Open
-- Finance") e o plano de implementação da tela de configuração.
--
-- client_secret é gravado em texto puro DE PROPÓSITO: RLS habilitada sem
-- NENHUMA policy pra anon/authenticated = deny by default. Só service_role
-- (via edge function supabase/functions/pluggy-credentials) lê/grava — o
-- client nunca faz SELECT/INSERT/UPDATE direto nessa tabela. Projeto não tem
-- pgsodium/Vault configurado; esse é o mesmo nível de proteção que qualquer
-- outra tabela sensível teria sem RLS nenhuma pro client.
create table "public"."pluggy_credentials" (
    "user_id" uuid not null references auth.users(id) on delete cascade,
    "client_id" text not null,
    "client_secret" text not null,
    "created_at" timestamptz not null default now(),
    "updated_at" timestamptz not null default now(),
    primary key ("user_id")
);

alter table "public"."pluggy_credentials" enable row level security;
