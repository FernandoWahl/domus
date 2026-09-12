-- Guarda o nome/username do Telegram de quem vinculou (message.from do
-- update, capturado no momento do "/start <código>") — a tela de
-- Configurações > Telegram mostrava só o chat_id, sem jeito de saber quem é
-- quem quando mais de 1 membro do workspace vincula.
alter table "public"."channel_links" add column "display_name" text;
