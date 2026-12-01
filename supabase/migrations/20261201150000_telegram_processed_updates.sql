-- Updates do Telegram já recebidos pelo telegram-webhook. O Telegram reenvia
-- o mesmo update (mesmo update_id) quando a resposta do webhook demora ou
-- falha; sem isso a mesma mensagem era processada de novo (respostas
-- duplicadas e chamadas de IA repetidas). Só a Edge Function (service role)
-- lê/grava; as linhas antigas são apagadas pela própria função.
create table if not exists public.telegram_processed_updates (
  update_id bigint primary key,
  received_at timestamptz not null default now()
);

create index if not exists telegram_processed_updates_received_at_idx
  on public.telegram_processed_updates (received_at);

alter table public.telegram_processed_updates enable row level security;

comment on table public.telegram_processed_updates is
  'update_id do Telegram já processados pelo telegram-webhook (dedupe de reenvio). Limpeza automática após 3 dias.';
