-- cleanup_old_chat_messages() apagava chat_messages com mais de 48h, a cada
-- 6h — fazia sentido quando o chat não tinha histórico navegável. Agora que
-- Chat.vue tem sidebar de conversas passadas, isso apaga o conteúdo de
-- qualquer conversa com mais de 2 dias, deixando só o título na lista.
-- Decisão: guardar histórico de chat pra sempre — remove o cron e a função.
select cron.unschedule('cleanup-chat');
drop function if exists "public"."cleanup_old_chat_messages"();
