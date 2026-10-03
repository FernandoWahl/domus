-- Janela de continuidade do Telegram no grupo: depois de atender alguém, o Cato
-- continua atendendo as mensagens DESSA pessoa por alguns minutos sem precisar do
-- @ (ver _shared/telegram-context.ts). O webhook é sem estado, então guarda no
-- vínculo quem foi atendido por último e quando.
alter table "public"."channel_links" add column "last_turn_telegram_user_id" bigint;
alter table "public"."channel_links" add column "last_turn_at" timestamptz;
