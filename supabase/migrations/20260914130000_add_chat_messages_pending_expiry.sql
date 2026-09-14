-- F-01 (auditoria de segurança 14/09/2026): execute_action do chat/index.ts
-- aceitava actionType/payload crus do body, sem comparar contra a proposta
-- real gerada pela IA. Corrigido pra ler chat_messages.pending_action de
-- volta (mesmo padrão que channel_links.pending_action já usa no
-- telegram-webhook) — falta o TTL companheiro, que channel_links já tem.
alter table "public"."chat_messages"
  add column "pending_action_expires_at" timestamptz;
