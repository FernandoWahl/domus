-- Encaminha toda notificação nova (mesma tabela public.notifications que já
-- alimenta o sino do app e o fan-out do Telegram) como Web Push pro(s)
-- device(s) inscrito(s) pelos membros do workspace, via trigger + edge
-- function nova (web-push-notify). Trigger separado do
-- notify_telegram_on_notification (20260912010000) — canais independentes,
-- um sem secret configurado não afeta o outro. Mesmo padrão de segurança:
-- secret e URL da function ficam no Supabase Vault, configurados à parte,
-- fora de migration:
--   select vault.create_secret('<valor-do-WEB_PUSH_NOTIFY_WEBHOOK_SECRET>', 'web_push_notify_webhook_secret');
--   select vault.create_secret('<url-da-function-web-push-notify>', 'web_push_notify_url');

create or replace function public.trigger_notify_web_push() returns trigger
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_secret text;
  v_url text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'web_push_notify_webhook_secret';
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'web_push_notify_url';

  -- Sem secret/URL configurados (ambiente local, ou antes do setup manual em
  -- produção), não derruba o insert da notificação — só não encaminha.
  if v_secret is null or v_url is null then
    return new;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Content-Type', 'application/json'
    ),
    body := jsonb_build_object('type', tg_op, 'table', tg_table_name, 'record', row_to_json(new))
  );

  return new;
end;
$$;

drop trigger if exists notify_web_push_on_notification on public.notifications;
create trigger notify_web_push_on_notification
  after insert on public.notifications
  for each row execute function public.trigger_notify_web_push();
